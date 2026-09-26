/**
 * The Expo push token this device registered with the API in this session, if any. Kept in
 * a dependency-free module so the session store can send it with the logout (the API then
 * drops the device even when the access token has already expired).
 */
let registeredToken: string | null = null;

export function getRegisteredPushToken(): string | null {
  return registeredToken;
}

export function setRegisteredPushToken(token: string | null): void {
  registeredToken = token;
}
