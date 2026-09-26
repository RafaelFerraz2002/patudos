import { randomBase36, slugify } from '../animals/animal-ids.js';

const ALERT_SLUG_SUFFIX_LENGTH = 6;

/** Public slug of an alert (`/a/:slug`): slugified animal name + "-" + 6 random base36 chars. */
export function makeAlertSlug(animalName: string): string {
  return `${slugify(animalName)}-${randomBase36(ALERT_SLUG_SUFFIX_LENGTH)}`;
}
