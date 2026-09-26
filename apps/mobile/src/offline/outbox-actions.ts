import { dropPhotos } from './outbox-photos';
import { useOutbox } from './outbox-store';

/** Deletes one queued item (e.g. a failed one the user gives up on) and its local photos. */
export function discardOutboxItem(id: string): void {
  dropPhotos(id);
  useOutbox.getState().remove(id);
}

/** Empties the whole queue (session end), deleting every item's local photo copies first. */
export function clearOutbox(): void {
  for (const { id } of useOutbox.getState().items) dropPhotos(id);
  useOutbox.getState().clear();
}
