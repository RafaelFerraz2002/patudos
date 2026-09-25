import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { type AuthTokens, type PrivateUser } from '@patudos/shared';
import request from 'supertest';

export const TEST_PASSWORD = 'correct-horse-battery';

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@e2e.patudos.test`;
}

export interface TestUser {
  user: PrivateUser;
  tokens: AuthTokens;
  email: string;
  password: string;
  /** Header object to spread into `.set(...)`. */
  auth: { Authorization: string };
}

/** Registers a fresh user through the real endpoint and returns everything needed to act as them. */
export async function registerUser(
  app: INestApplication,
  overrides: { email?: string; password?: string; displayName?: string } = {},
): Promise<TestUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? TEST_PASSWORD;
  const res = await request(app.getHttpServer())
    .post('/v1/auth/register')
    .send({ email, password, displayName: overrides.displayName ?? 'E2E User' })
    .expect(201);
  return {
    user: res.body.user,
    tokens: res.body.tokens,
    email,
    password,
    auth: { Authorization: `Bearer ${res.body.tokens.accessToken}` },
  };
}

const MAILPIT_API = 'http://localhost:8125/api/v1';

/** Reads the latest email sent to `to` from the test Mailpit and returns its text body. */
export async function latestMailText(to: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(
      `${MAILPIT_API}/search?query=${encodeURIComponent(`to:${to}`)}`,
    );
    const list = (await search.json()) as { messages: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await fetch(`${MAILPIT_API}/message/${id}`);
      const body = (await msg.json()) as { Text: string };
      return body.Text;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no email for ${to} in Mailpit`);
}
