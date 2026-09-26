import { randomUUID } from 'expo-crypto';

/** RFC 4122 v4 UUID; used as the outbox item id and the `Idempotency-Key`. */
export function uuid(): string {
  return randomUUID();
}
