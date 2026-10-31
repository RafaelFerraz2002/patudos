-- Session epoch (decision 269): revoking every session also ends the access tokens already
-- issued. Existing users and refresh tokens start at 0, the version a token without the claim
-- counts as.
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "RefreshToken" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
