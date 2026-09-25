import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Env } from '../config/env.js';

export type Bucket = 'incoming' | 'public';

/** Thin S3 wrapper. Everything that touches object storage goes through here. */
@Injectable()
export class StorageService {
  private readonly client: S3Client;
  /** Signs with the endpoint clients can reach (phones cannot resolve `minio` inside Docker). */
  private readonly presignClient: S3Client;
  private readonly publicEndpoint: string;
  private readonly forcePathStyle: boolean;
  private readonly buckets: Record<Bucket, string>;

  constructor(config: ConfigService<Env, true>) {
    const endpoint = config.get('S3_ENDPOINT', { infer: true });
    this.publicEndpoint = (
      config.get('S3_PUBLIC_ENDPOINT', { infer: true }) ?? endpoint
    ).replace(/\/$/, '');
    this.forcePathStyle = config.get('S3_FORCE_PATH_STYLE', { infer: true });
    this.buckets = {
      incoming: config.get('S3_BUCKET_INCOMING', { infer: true }),
      public: config.get('S3_BUCKET_PUBLIC', { infer: true }),
    };
    const common = {
      region: config.get('S3_REGION', { infer: true }),
      credentials: {
        accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
        secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
      },
      forcePathStyle: this.forcePathStyle,
    };
    this.client = new S3Client({ ...common, endpoint });
    this.presignClient = new S3Client({
      ...common,
      endpoint: this.publicEndpoint,
    });
  }

  bucketName(bucket: Bucket): string {
    return this.buckets[bucket];
  }

  /** URL a client can PUT a raw file to. Content-type is not part of the signature on purpose. */
  presignPut(
    bucket: Bucket,
    key: string,
    expiresInSeconds: number,
  ): Promise<string> {
    return getSignedUrl(
      this.presignClient,
      new PutObjectCommand({ Bucket: this.buckets[bucket], Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  /** Public (anonymous read) URL of an object in the public bucket. */
  publicUrl(key: string): string {
    const bucket = this.buckets.public;
    if (this.forcePathStyle) return `${this.publicEndpoint}/${bucket}/${key}`;
    const url = new URL(this.publicEndpoint);
    return `${url.protocol}//${bucket}.${url.host}/${key}`;
  }

  async getObject(bucket: Bucket, key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.buckets[bucket], Key: key }),
    );
    if (!res.Body) throw new Error(`Empty body for ${bucket}/${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async putObject(
    bucket: Bucket,
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.buckets[bucket],
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl:
          bucket === 'public'
            ? 'public, max-age=31536000, immutable'
            : undefined,
      }),
    );
  }

  /** Returns the object size, or null when it does not exist. */
  async objectSize(bucket: Bucket, key: string): Promise<number | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({ Bucket: this.buckets[bucket], Key: key }),
      );
      return res.ContentLength ?? 0;
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async deleteObjects(bucket: Bucket, keys: string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.buckets[bucket],
          Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
  }
}

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    e?.name === 'NotFound' ||
    e?.name === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  );
}
