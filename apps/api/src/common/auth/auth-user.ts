import { type UserRole } from '../../generated/prisma/enums.js';

/** What the guard attaches to the request after verifying the access token. */
export interface AuthUser {
  id: string;
  role: UserRole;
  /** The account is a VERIFIED organization (higher found-report limit, decision 72). */
  verifiedOrg: boolean;
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
}
