import { type DeepStringify } from '../types.js';
import { type ptPT } from '../pt-PT/index.js';
import { animals } from './animals.js';
import { auth } from './auth.js';
import { common } from './common.js';
import { moderation } from './moderation.js';
import { social } from './social.js';

export const en: DeepStringify<typeof ptPT> = { ...common, auth, animals, moderation, social };
