import { type Prisma } from '../generated/prisma/client.js';

/** Suspended accounts disappear from social reads: posts, comments, animals and follower entries (decision 13, #53). */
export const activeAccount = {
  status: 'ACTIVE',
} as const satisfies Prisma.UserWhereInput;
