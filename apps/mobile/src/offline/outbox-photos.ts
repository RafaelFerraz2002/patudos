import { Directory, File, Paths } from 'expo-file-system';

function outboxDir(id: string): Directory {
  return new Directory(Paths.document, 'outbox', id);
}

/**
 * Copies picked photos (which may live in a cache the OS can purge) into
 * documentDirectory/outbox/<id>/ and returns the copies' URIs, in the same order.
 */
export async function stashPhotos(id: string, uris: string[]): Promise<string[]> {
  if (uris.length === 0) return [];
  const dir = outboxDir(id);
  dir.create({ intermediates: true, idempotent: true });
  const stashed: string[] = [];
  for (const [index, uri] of uris.entries()) {
    const source = new File(uri);
    // Prefix with the index: two picks can share a file name.
    const target = new File(dir, `${index}-${source.name}`);
    await source.copy(target);
    stashed.push(target.uri);
  }
  return stashed;
}

/** Deletes the item's local copies; never throws (nothing to clean up is fine). */
export function dropPhotos(id: string): void {
  try {
    const dir = outboxDir(id);
    if (dir.exists) dir.delete();
  } catch (err) {
    console.warn('[outbox] could not delete local photos', err);
  }
}
