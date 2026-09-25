import {
  COMMON_ERROR_CODES,
  createUploadResponseSchema,
  type Photo,
  photoSchema,
  UPLOAD_MAX_BYTES,
} from '@patudos/shared';
import { File, UploadType } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { authedFetch } from './authed-fetch';
import { ApiClientError } from './client';

/** Longest side, in pixels, of what we send to the API (it makes its own variants). */
export const UPLOAD_MAX_SIDE = 1600;
export const UPLOAD_JPEG_QUALITY = 0.8;
const UPLOAD_CONTENT_TYPE = 'image/jpeg';

export const UPLOAD_ERROR_CODES = {
  UPLOAD_FAILED: 'UPLOAD_FAILED',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
} as const;

export interface UploadPhotoOptions {
  /** Known dimensions (from the picker asset) let us skip a decode when no resize is needed. */
  width?: number;
  height?: number;
  /** Called with 0–1 while the bytes are being sent. */
  onProgress?: (fraction: number) => void;
}

export interface PreparedImage {
  uri: string;
  width: number;
  height: number;
}

/**
 * Re-encodes the picked image as JPEG (quality 0.8) and downsizes it when its longest side
 * exceeds UPLOAD_MAX_SIDE. Always re-encoding keeps the payload predictable and drops HEIC.
 */
export async function prepareImage(
  localUri: string,
  known?: { width?: number; height?: number },
): Promise<PreparedImage> {
  const context = ImageManipulator.manipulate(localUri);
  try {
    let width = known?.width;
    let height = known?.height;
    if (!width || !height) {
      const probe = await context.renderAsync();
      width = probe.width;
      height = probe.height;
    }
    const longest = Math.max(width, height);
    if (longest > UPLOAD_MAX_SIDE) {
      context.resize(width >= height ? { width: UPLOAD_MAX_SIDE } : { height: UPLOAD_MAX_SIDE });
    }
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: UPLOAD_JPEG_QUALITY,
      format: SaveFormat.JPEG,
    });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    context.release();
  }
}

/** PUTs the raw file bytes to the pre-signed URL; resolves with the HTTP status. */
export async function putFile(
  uploadUrl: string,
  fileUri: string,
  headers: Record<string, string>,
  onProgress?: (fraction: number) => void,
): Promise<number> {
  const file = new File(fileUri);
  const result = await file.upload(uploadUrl, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers,
    mimeType: UPLOAD_CONTENT_TYPE,
    onProgress: onProgress
      ? ({ bytesSent, totalBytes }) => {
          if (totalBytes > 0) onProgress(Math.min(1, bytesSent / totalBytes));
        }
      : undefined,
  });
  return result.status;
}

/**
 * Full upload flow: compress → POST /v1/uploads → PUT bytes to the pre-signed URL →
 * POST /v1/uploads/:id/complete. Resolves with the processed photo (variants ready).
 */
export async function uploadPhoto(
  localUri: string,
  options: UploadPhotoOptions = {},
): Promise<Photo> {
  const prepared = await prepareImage(localUri, options);
  const sizeBytes = new File(prepared.uri).size;
  if (!sizeBytes || sizeBytes > UPLOAD_MAX_BYTES) {
    throw new ApiClientError({
      statusCode: 0,
      code: UPLOAD_ERROR_CODES.FILE_TOO_LARGE,
      message: `Image is ${sizeBytes} bytes (max ${UPLOAD_MAX_BYTES})`,
    });
  }

  const ticket = await authedFetch('/v1/uploads', {
    method: 'POST',
    body: { contentType: UPLOAD_CONTENT_TYPE, sizeBytes },
    schema: createUploadResponseSchema,
  });

  let status: number;
  try {
    status = await putFile(ticket.uploadUrl, prepared.uri, ticket.headers, options.onProgress);
  } catch (err) {
    throw new ApiClientError({
      statusCode: 0,
      code: COMMON_ERROR_CODES.NETWORK_ERROR,
      message: err instanceof Error ? err.message : 'Upload failed',
    });
  }
  if (status < 200 || status >= 300) {
    throw new ApiClientError({
      statusCode: status,
      code: UPLOAD_ERROR_CODES.UPLOAD_FAILED,
      message: `Storage responded with ${status}`,
    });
  }
  options.onProgress?.(1);

  return authedFetch(`/v1/uploads/${ticket.photoId}/complete`, {
    method: 'POST',
    schema: photoSchema,
  });
}
