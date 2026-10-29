import { type INestApplication } from '@nestjs/common';
import { type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';
import request from 'supertest';
import { type NotificationsService } from '../src/notifications/notifications.service.js';
import { type ExpoClient } from '../src/notifications/push.service.js';
import { type PrismaService } from '../src/prisma/prisma.service.js';
import { registerUser, type TestUser } from './helpers.js';

/**
 * Push delivery through NotificationsService with the real PushService (PUSH_ENABLED=true)
 * and only the Expo HTTP client stubbed. The env must be set before AppModule is imported,
 * because ConfigModule validates the environment at import time.
 */
describe('push delivery (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let sent: ExpoPushMessage[];
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.PUSH_ENABLED = 'true';
    const { createTestApp } = await import('./create-app.js');
    const { NotificationsService } =
      await import('../src/notifications/notifications.service.js');
    const { PushService } =
      await import('../src/notifications/push.service.js');
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    app = await createTestApp();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);

    let n = 0;
    const client: ExpoClient = {
      chunkPushNotifications: (m) => [m],
      sendPushNotificationsAsync: async (m): Promise<ExpoPushTicket[]> => {
        sent.push(...m);
        return m.map(() => ({ status: 'ok', id: `ticket-${n++}` }));
      },
      chunkPushNotificationReceiptIds: (ids) => [ids],
      getPushNotificationReceiptsAsync: async () => ({}),
    };
    const push = app.get(PushService);
    expect(push.enabled).toBe(true);
    push.setClient(client);
  });
  beforeEach(() => {
    sent = [];
  });
  afterAll(async () => {
    await app.close();
    process.env.PUSH_ENABLED = 'false';
  });

  const addDevice = (user: TestUser, expoPushToken: string) =>
    http()
      .post('/v1/me/devices')
      .set(user.auth)
      .send({ expoPushToken, platform: 'android' })
      .expect(201);
  const lastNotification = (userId: string) =>
    prisma.notification.findFirstOrThrow({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  const payload = {
    conversationId: '00000000-0000-4000-8000-000000000001',
    fromName: 'Rui',
    preview: 'Olá',
  };

  it('pushes to every device in the recipient language and stamps pushedAt', async () => {
    const english = await registerUser(app);
    await http()
      .patch('/v1/me')
      .set(english.auth)
      .send({ locale: 'en' })
      .expect(200);
    const tag = english.user.id.slice(0, 8);
    const enTokens = [
      `ExponentPushToken[en-1-${tag}]`,
      `ExponentPushToken[en-2-${tag}]`,
    ];
    for (const t of enTokens) await addDevice(english, t);
    const portuguese = await registerUser(app);
    const ptToken = `ExponentPushToken[pt-${portuguese.user.id.slice(0, 8)}]`;
    await addDevice(portuguese, ptToken);

    await notifications.notifyUser(english.user.id, 'MESSAGE', payload);
    const enRow = await lastNotification(english.user.id);
    expect(sent.map((m) => m.to).sort()).toEqual([...enTokens].sort());
    for (const m of sent) {
      expect(m).toMatchObject({
        title: 'New message',
        body: 'Rui: Olá',
        data: { ...payload, notificationId: enRow.id, type: 'MESSAGE' },
      });
    }
    expect(enRow.pushedAt).toBeInstanceOf(Date);

    sent = [];
    await notifications.notifyUser(portuguese.user.id, 'MESSAGE', payload);
    const ptRow = await lastNotification(portuguese.user.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: ptToken,
      title: 'Nova mensagem',
      body: 'Rui: Olá',
      data: { ...payload, notificationId: ptRow.id, type: 'MESSAGE' },
    });
    expect(ptRow.pushedAt).toBeInstanceOf(Date);
  });

  it('stores the notification without pushing when the user has no devices', async () => {
    const user = await registerUser(app);
    await notifications.notifyUser(user.user.id, 'MESSAGE', payload);
    expect(sent).toEqual([]);
    expect((await lastNotification(user.user.id)).pushedAt).toBeNull();
  });

  it('does not stamp pushedAt when every device token is rejected', async () => {
    const user = await registerUser(app);
    await addDevice(user, `not-an-expo-token-${user.user.id.slice(0, 8)}`);
    await notifications.notifyUser(user.user.id, 'MESSAGE', payload);
    expect(sent).toEqual([]);
    expect((await lastNotification(user.user.id)).pushedAt).toBeNull();
  });

  it('pushes proximity notifications with the distance', async () => {
    const author = await registerUser(app);
    const near = await registerUser(app);
    // A spot no other suite uses, so the fan-out only reaches this user.
    const point = { lat: 37.0194, lng: -7.9322 };
    await http()
      .put('/v1/me/alert-zone')
      .set(near.auth)
      .send({ location: point, radiusM: 2000 })
      .expect(200);
    const token = `ExponentPushToken[near-${near.user.id.slice(0, 8)}]`;
    await addDevice(near, token);

    await notifications.notifyNearby({
      type: 'FOUND_NEARBY',
      point,
      excludeUserId: author.user.id,
      payload: (distanceKm) => ({
        foundReportId: 'f-1',
        species: 'gato',
        distanceKm,
      }),
    });
    const row = await lastNotification(near.user.id);
    const mine = sent.filter((m) => m.to === token);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      title: 'Animal encontrado perto de ti',
      data: { type: 'FOUND_NEARBY', notificationId: row.id, species: 'gato' },
    });
    expect(mine[0]!.body).toMatch(
      /^Um gato foi encontrado a \d+(\.\d)? km de ti$/,
    );
    expect(row.pushedAt).toBeInstanceOf(Date);
  });

  it('over the daily proximity cap: still in the inbox, without a push (only pushes count)', async () => {
    const author = await registerUser(app);
    const near = await registerUser(app);
    // A random mid-ocean spot: only this user's zone covers it, even with leftovers.
    const point = { lat: 20 + Math.random() * 5, lng: -50 + Math.random() * 5 };
    await http()
      .put('/v1/me/alert-zone')
      .set(near.auth)
      .send({ location: point, radiusM: 2000 })
      .expect(200);
    const token = `ExponentPushToken[cap-${near.user.id.slice(0, 8)}]`;
    await addDevice(near, token);
    const max = Number(process.env.PROXIMITY_PUSH_DAILY_MAX);

    for (let i = 0; i < max + 2; i++) {
      const { notified } = await notifications.notifyNearby({
        type: i % 2 ? 'ALERT_NEARBY' : 'FOUND_NEARBY',
        point,
        excludeUserId: author.user.id,
        payload: (distanceKm) => ({ animalName: `A${i}`, distanceKm }),
      });
      expect(notified).toBe(1);
    }

    const rows = await prisma.notification.findMany({
      where: { userId: near.user.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(max + 2);
    expect(rows.filter((r) => r.pushedAt !== null)).toHaveLength(max);
    expect(rows.slice(max).every((r) => r.pushedAt === null)).toBe(true);
    expect(sent.filter((m) => m.to === token)).toHaveLength(max);
  });
});
