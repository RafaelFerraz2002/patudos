import { type Photo } from '@patudos/shared';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';
import { uploadPhoto } from '@/api/uploads';
import { type PhotoTile } from '@/components/ui/PhotoGrid';

export interface UploadEntry {
  key: string;
  localUri: string;
  width?: number;
  height?: number;
  status: PhotoTile['status'];
  progress?: number;
  photo?: Photo;
}

/** Why the in-screen permission explanation is showing. */
export type PermissionPrompt = 'ask' | 'blocked' | null;

let nextKey = 0;

export function entriesToTiles(entries: UploadEntry[]): PhotoTile[] {
  return entries.map((e) => ({
    key: e.key,
    uri: e.photo?.medium.url ?? e.localUri,
    status: e.status,
    progress: e.progress,
  }));
}

/** Uploaded photos in display order (entries still uploading or failed are skipped). */
export function readyPhotos(entries: UploadEntry[]): Photo[] {
  return entries.flatMap((e) => (e.photo ? [e.photo] : []));
}

/**
 * Owns the photo tiles of the animal form: picking from the library (asking for permission
 * only on tap, with an in-screen explanation when it was denied before), uploading each one
 * with progress, retrying failures and removing tiles.
 */
export function usePhotoUploads(initial: Photo[], max: number) {
  const [entries, setEntries] = useState<UploadEntry[]>(() =>
    initial.map((photo) => ({
      key: `photo-${photo.id}`,
      localUri: photo.medium.url,
      status: 'ready',
      photo,
    })),
  );
  const [permissionPrompt, setPermissionPrompt] = useState<PermissionPrompt>(null);
  const patch = useCallback((key: string, changes: Partial<UploadEntry>) => {
    setEntries((current) => current.map((e) => (e.key === key ? { ...e, ...changes } : e)));
  }, []);

  const startUpload = useCallback(
    async (entry: UploadEntry) => {
      patch(entry.key, { status: 'uploading', progress: 0 });
      try {
        const photo = await uploadPhoto(entry.localUri, {
          width: entry.width,
          height: entry.height,
          onProgress: (progress) => patch(entry.key, { progress }),
        });
        // patch() is a no-op if the tile was removed while uploading.
        patch(entry.key, { status: 'ready', progress: 1, photo });
      } catch {
        patch(entry.key, { status: 'error', progress: undefined });
      }
    },
    [patch],
  );

  const launchPicker = useCallback(async () => {
    const remaining = max - entries.length;
    if (remaining <= 0) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      orderedSelection: true,
      quality: 1,
      exif: false,
    });
    if (result.canceled) return;
    const fresh: UploadEntry[] = result.assets.slice(0, remaining).map((asset) => ({
      key: `local-${nextKey++}`,
      localUri: asset.uri,
      width: asset.width,
      height: asset.height,
      status: 'uploading',
      progress: 0,
    }));
    setEntries((current) => [...current, ...fresh]);
    fresh.forEach((entry) => void startUpload(entry));
  }, [entries.length, max, startUpload]);

  /** Tap on the "add" tile: check permission first, explain before re-asking if it was denied. */
  const add = useCallback(async () => {
    const current = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (current.granted) {
      await launchPicker();
      return;
    }
    if (current.status === ImagePicker.PermissionStatus.UNDETERMINED) {
      const asked = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (asked.granted) await launchPicker();
      else setPermissionPrompt(asked.canAskAgain ? 'ask' : 'blocked');
      return;
    }
    setPermissionPrompt(current.canAskAgain ? 'ask' : 'blocked');
  }, [launchPicker]);

  /** "Continuar" on the explanation card → system prompt (or settings when blocked). */
  const confirmPermission = useCallback(async () => {
    if (permissionPrompt === 'blocked') {
      setPermissionPrompt(null);
      await Linking.openSettings();
      return;
    }
    setPermissionPrompt(null);
    const asked = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (asked.granted) await launchPicker();
    else if (!asked.canAskAgain) setPermissionPrompt('blocked');
  }, [launchPicker, permissionPrompt]);

  const dismissPermission = useCallback(() => setPermissionPrompt(null), []);

  const remove = useCallback((key: string) => {
    setEntries((current) => current.filter((e) => e.key !== key));
  }, []);

  const retry = useCallback(
    (key: string) => {
      const entry = entries.find((e) => e.key === key);
      if (entry && entry.status === 'error') void startUpload(entry);
    },
    [entries, startUpload],
  );

  const uploading = entries.some((e) => e.status === 'uploading');

  return {
    entries,
    tiles: entriesToTiles(entries),
    photos: readyPhotos(entries),
    uploading,
    add,
    remove,
    retry,
    permissionPrompt,
    confirmPermission,
    dismissPermission,
  };
}
