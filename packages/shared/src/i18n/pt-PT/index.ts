import { animals } from './animals.js';
import { auth } from './auth.js';
import { common } from './common.js';
import { moderation } from './moderation.js';
import { social } from './social.js';

/** Source-of-truth dictionary. Every other locale must have exactly these keys. */
export const ptPT = { ...common, auth, animals, moderation, social } as const;
