import { animals, qr } from './animals.js';
import { auth } from './auth.js';
import { chat } from './chat.js';
import { health } from './health.js';
import { common } from './common.js';
import { lostFoundDicts } from './lost-found.js';
import { moderation } from './moderation.js';
import { notifications, zone } from './notifications.js';
import { org } from './organizations.js';
import { places } from './places.js';
import { social } from './social.js';

/** Source-of-truth dictionary. Every other locale must have exactly these keys. */
export const ptPT = {
  ...common,
  auth,
  animals,
  moderation,
  social,
  ...lostFoundDicts,
  chat,
  notifications,
  zone,
  qr,
  org,
  places,
  health,
} as const;
