import { type UserRole } from '../../generated/prisma/enums.js';

/** What the guard attaches to the request after verifying the access token. */
export interface AuthUser {
  id: string;
  role: UserRole;
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
}
