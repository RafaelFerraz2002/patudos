import { type INestApplication } from '@nestjs/common';
import {
  alertZoneResponseSchema,
  notificationPageSchema,
  unreadCountSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { haversineM, type LatLng } from '../src/common/geo.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import { registerUser, remoteSpot, type TestUser } from './helpers.js';
import { E2E_ENV } from './e2e-env.js';

const PORTO: LatLng = { lat: 41.1579, lng: -8.6291 };
const LISBOA: LatLng = { lat: 38.7223, lng: -9.1393 };
// Far from every proximity fixture, so zone tests never receive proximity notifications.
const BRAGANCA: LatLng = { lat: 41.8061, lng: -6.7567 };

describe('notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  const storedZonePoint = async (userId: string) => {
    const rows = await prisma.$queryRaw<{ lat: number; lng: number }[]>`
      SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM "AlertZone" WHERE "userId" = ${userId}::uuid`;
    return rows[0];
  };

  const putZone = (
    user: TestUser,
    location: LatLng,
    radiusM = 5000,
    enabled = true,
  ) =>
    http()
      .put('/v1/me/alert-zone')
      .set(user.auth)
      .send({ location, radiusM, enabled });

  describe('devices', () => {
    it('registers a device, moves a re-registered token to the new user and deletes it', async () => {
      const a = await registerUser(app);
      const b = await registerUser(app);
      const token = `ExponentPushToken[e2e-${a.user.id.slice(0, 8)}]`;

      await http()
        .post('/v1/me/devices')
        .set(a.auth)
        .send({ expoPushToken: token, platform: 'android' })
        .expect(201);
      expect(
        await prisma.device.findUnique({ where: { expoPushToken: token } }),
      ).toMatchObject({ userId: a.user.id, platform: 'android' });

      await http()
        .post('/v1/me/devices')
        .set(b.auth)
        .send({ expoPushToken: token, platform: 'ios' })
        .expect(201);
      const moved = await prisma.device.findMany({
        where: { expoPushToken: token },
      });
      expect(moved).toHaveLength(1);
      expect(moved[0]).toMatchObject({ userId: b.user.id, platform: 'ios' });

      // A can't delete B's device: 204 but the row stays.
      await http()
        .delete(`/v1/me/devices/${encodeURIComponent(token)}`)
        .set(a.auth)
        .expect(204);
      expect(
        await prisma.device.count({ where: { expoPushToken: token } }),
      ).toBe(1);

      await http()
        .delete(`/v1/me/devices/${encodeURIComponent(token)}`)
        .set(b.auth)
        .expect(204);
      expect(
        await prisma.device.count({ where: { expoPushToken: token } }),
      ).toBe(0);
    });

    it('validates the body and requires auth', async () => {
      const a = await registerUser(app);
      const res = await http()
        .post('/v1/me/devices')
        .set(a.auth)
        .send({ expoPushToken: 'short', platform: 'windows' })
        .expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      await http()
        .post('/v1/me/devices')
        .send({ expoPushToken: 'ExponentPushToken[x]', platform: 'ios' })
        .expect(401);
    });
  });

  describe('alert zone', () => {
    it('starts empty, rejects an out-of-range radius and requires auth', async () => {
      const a = await registerUser(app);
      const empty = alertZoneResponseSchema.parse(
        (await http().get('/v1/me/alert-zone').set(a.auth).expect(200)).body,
      );
      expect(empty.zone).toBeNull();

      const bad = await putZone(a, BRAGANCA, 500).expect(422);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
      await http()
        .put('/v1/me/alert-zone')
        .set(a.auth)
        .send({ location: BRAGANCA, radiusM: 5000, enabled: null })
        .expect(422);
      await http().get('/v1/me/alert-zone').expect(401);
    });

    it('stores a shifted point 100–350 m away, deterministically', async () => {
      const a = await registerUser(app);
      const res = alertZoneResponseSchema.parse(
        (await putZone(a, BRAGANCA, 3000).expect(200)).body,
      );
      expect(res.zone).toMatchObject({ radiusM: 3000, enabled: true });
      const zone = res.zone!;
      expect(zone.location).not.toEqual(BRAGANCA);
      const shift = haversineM(zone.location, BRAGANCA);
      expect(shift).toBeGreaterThanOrEqual(100);
      expect(shift).toBeLessThanOrEqual(350);

      const read = alertZoneResponseSchema.parse(
        (await http().get('/v1/me/alert-zone').set(a.auth).expect(200)).body,
      );
      expect(read.zone?.location.lat).toBeCloseTo(zone.location.lat, 9);
      expect(read.zone?.location.lng).toBeCloseTo(zone.location.lng, 9);

      const points = [];
      for (let i = 0; i < 5; i++) {
        await putZone(a, BRAGANCA, 3000).expect(200);
        points.push(await storedZonePoint(a.user.id));
      }
      expect(new Set(points.map((p) => `${p!.lat},${p!.lng}`)).size).toBe(1);
    });

    it('keeps the stored point when location is omitted (radius/switch-only saves do not drift)', async () => {
      const a = await registerUser(app);
      // No zone yet: a location is required.
      const missing = await http()
        .put('/v1/me/alert-zone')
        .set(a.auth)
        .send({ radiusM: 3000 })
        .expect(422);
      expect(missing.body.code).toBe('VALIDATION_ERROR');
      expect(missing.body.details).toEqual([
        expect.objectContaining({ field: 'location' }),
      ]);

      await putZone(a, BRAGANCA, 3000).expect(200);
      const before = await storedZonePoint(a.user.id);
      for (const body of [
        { radiusM: 10000 },
        { radiusM: 2000, enabled: false },
        { radiusM: 2000, enabled: true },
      ]) {
        const res = alertZoneResponseSchema.parse(
          (
            await http()
              .put('/v1/me/alert-zone')
              .set(a.auth)
              .send(body)
              .expect(200)
          ).body,
        );
        expect(res.zone).toMatchObject({
          radiusM: body.radiusM,
          enabled: body.enabled ?? true,
        });
        expect(await storedZonePoint(a.user.id)).toEqual(before);
      }
    });

    it('can be disabled', async () => {
      const a = await registerUser(app);
      const res = alertZoneResponseSchema.parse(
        (await putZone(a, BRAGANCA, 5000, false).expect(200)).body,
      );
      expect(res.zone?.enabled).toBe(false);
      const read = alertZoneResponseSchema.parse(
        (await http().get('/v1/me/alert-zone').set(a.auth).expect(200)).body,
      );
      expect(read.zone?.enabled).toBe(false);
    });
  });

  describe('inbox', () => {
    it('lists, counts, paginates and marks notifications read; others never see them', async () => {
      const a = await registerUser(app);
      const other = await registerUser(app);

      const empty = notificationPageSchema.parse(
        (await http().get('/v1/me/notifications').set(a.auth).expect(200)).body,
      );
      expect(empty).toEqual({ items: [], nextCursor: null, unreadCount: 0 });

      await notifications.notifyUser(a.user.id, 'SIGHTING', {
        alertId: '00000000-0000-4000-8000-000000000001',
        sightingId: '00000000-0000-4000-8000-000000000002',
        animalName: 'Bolinhas',
      });
      await notifications.notifyUser(a.user.id, 'MESSAGE', {
        conversationId: '00000000-0000-4000-8000-000000000003',
        fromName: 'Rui',
        preview: 'Olá!',
      });
      await notifications.notifyUser(a.user.id, 'HAVE_IT', {
        alertId: '00000000-0000-4000-8000-000000000001',
        sightingId: '00000000-0000-4000-8000-000000000004',
        animalName: 'Bolinhas',
      });

      const page = notificationPageSchema.parse(
        (await http().get('/v1/me/notifications').set(a.auth).expect(200)).body,
      );
      expect(page.items).toHaveLength(3);
      expect(page.unreadCount).toBe(3);
      expect(page.items.map((n) => n.type).sort()).toEqual([
        'HAVE_IT',
        'MESSAGE',
        'SIGHTING',
      ]);
      // Newest first; rows inserted in the same millisecond fall back to id DESC.
      const keys = page.items.map((n) => `${n.createdAt}|${n.id}`);
      expect(keys).toEqual([...keys].sort().reverse());
      expect(page.items.find((n) => n.type === 'MESSAGE')!.payload).toEqual({
        conversationId: '00000000-0000-4000-8000-000000000003',
        fromName: 'Rui',
        preview: 'Olá!',
      });
      expect(page.items.every((n) => n.readAt === null)).toBe(true);

      const count = unreadCountSchema.parse(
        (
          await http()
            .get('/v1/me/notifications/unread-count')
            .set(a.auth)
            .expect(200)
        ).body,
      );
      expect(count.unreadCount).toBe(3);

      // Cursor walk.
      const first = notificationPageSchema.parse(
        (
          await http()
            .get('/v1/me/notifications?limit=2')
            .set(a.auth)
            .expect(200)
        ).body,
      );
      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).not.toBeNull();
      const second = notificationPageSchema.parse(
        (
          await http()
            .get(
              `/v1/me/notifications?limit=2&cursor=${first.nextCursor ?? ''}`,
            )
            .set(a.auth)
            .expect(200)
        ).body,
      );
      expect(second.items).toHaveLength(1);
      expect(second.nextCursor).toBeNull();
      expect([...first.items, ...second.items].map((n) => n.id)).toEqual(
        page.items.map((n) => n.id),
      );

      // Foreign user: sees nothing and cannot mark A's notifications read.
      const foreign = notificationPageSchema.parse(
        (await http().get('/v1/me/notifications').set(other.auth).expect(200))
          .body,
      );
      expect(foreign).toEqual({ items: [], nextCursor: null, unreadCount: 0 });
      const foreignRead = unreadCountSchema.parse(
        (
          await http()
            .post('/v1/me/notifications/read')
            .set(other.auth)
            .send({ ids: page.items.map((n) => n.id) })
            .expect(200)
        ).body,
      );
      expect(foreignRead.unreadCount).toBe(0);

      const two = unreadCountSchema.parse(
        (
          await http()
            .post('/v1/me/notifications/read')
            .set(a.auth)
            .send({ ids: page.items.slice(0, 2).map((n) => n.id) })
            .expect(200)
        ).body,
      );
      expect(two.unreadCount).toBe(1);
      const afterTwo = notificationPageSchema.parse(
        (await http().get('/v1/me/notifications').set(a.auth).expect(200)).body,
      );
      expect(afterTwo.items.map((n) => n.readAt !== null)).toEqual([
        true,
        true,
        false,
      ]);

      const all = unreadCountSchema.parse(
        (
          await http()
            .post('/v1/me/notifications/read')
            .set(a.auth)
            .send({})
            .expect(200)
        ).body,
      );
      expect(all.unreadCount).toBe(0);
    });

    it('validates ids and requires auth', async () => {
      const a = await registerUser(app);
      const res = await http()
        .post('/v1/me/notifications/read')
        .set(a.auth)
        .send({ ids: ['not-a-uuid'] })
        .expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      await http().get('/v1/me/notifications').expect(401);
      await http().get('/v1/me/notifications/unread-count').expect(401);
    });
  });

  describe('proximity fan-out', () => {
    it('notifies zone owners in range, except the author, blocked users and disabled zones, up to the daily cap', async () => {
      const a = await registerUser(app, { displayName: 'A Porto' });
      const b = await registerUser(app, { displayName: 'B Lisboa' });
      const c = await registerUser(app, { displayName: 'C Blocked' });
      const d = await registerUser(app, { displayName: 'D Disabled' });
      const e = await registerUser(app, { displayName: 'E Author' });

      await putZone(a, PORTO, 5000).expect(200);
      await putZone(b, LISBOA, 5000).expect(200);
      await putZone(c, PORTO, 5000).expect(200);
      await putZone(d, PORTO, 5000, false).expect(200);
      await putZone(e, PORTO, 5000).expect(200);
      await http().post(`/v1/users/${e.user.id}/block`).set(c.auth).expect(204);

      const ids = [a, b, c, d, e].map((u) => u.user.id);
      const rowsFor = async (userId: string) =>
        prisma.notification.findMany({ where: { userId } });

      const first = await notifications.notifyNearby({
        type: 'ALERT_NEARBY',
        point: PORTO,
        excludeUserId: e.user.id,
        payload: (distanceKm) => ({
          alertId: '00000000-0000-4000-8000-00000000000a',
          animalName: 'Tareco',
          species: 'CAT',
          distanceKm,
        }),
      });
      expect(first.notified).toBeGreaterThanOrEqual(1);

      const rows = await prisma.notification.findMany({
        where: { userId: { in: ids } },
      });
      expect(rows.map((r) => r.userId)).toEqual([a.user.id]);
      expect(rows[0]).toMatchObject({ type: 'ALERT_NEARBY', readAt: null });
      const payload = rows[0]!.payload as Record<string, unknown>;
      expect(payload).toMatchObject({ animalName: 'Tareco', species: 'CAT' });
      expect(typeof payload.distanceKm).toBe('number');
      expect(payload.distanceKm as number).toBeLessThan(1);

      for (let i = 0; i < 6; i++) {
        await notifications.notifyNearby({
          type: i % 2 ? 'ALERT_NEARBY' : 'FOUND_NEARBY',
          point: PORTO,
          excludeUserId: e.user.id,
          payload: (distanceKm) => ({ distanceKm }),
        });
      }
      // The daily cap only limits pushes: every one of them reaches the inbox (push is off
      // here, so nothing counts towards the cap; push-delivery.e2e-spec covers the cap).
      expect(await rowsFor(a.user.id)).toHaveLength(7);
      for (const u of [b, c, d, e]) {
        expect(await rowsFor(u.user.id)).toHaveLength(0);
      }
      expect(Number(E2E_ENV.PROXIMITY_PUSH_DAILY_MAX)).toBeLessThan(7);
    });

    it('never reaches a suspended user, even with a zone left enabled (suspended before decision 54)', async () => {
      const spot = remoteSpot();
      const author = await registerUser(app);
      const ok = await registerUser(app, { displayName: 'Vizinho' });
      const suspended = await registerUser(app, { displayName: 'Burlão' });
      await putZone(ok, spot, 5000).expect(200);
      await putZone(suspended, spot, 5000).expect(200);
      await prisma.user.update({
        where: { id: suspended.user.id },
        data: { status: 'SUSPENDED' },
      });

      const { notified } = await notifications.notifyNearby({
        type: 'ALERT_NEARBY',
        point: spot,
        excludeUserId: author.user.id,
        payload: (distanceKm) => ({ distanceKm }),
      });
      expect(notified).toBe(1);
      expect(
        await prisma.notification.count({
          where: { userId: suspended.user.id },
        }),
      ).toBe(0);
      expect(
        await prisma.notification.count({ where: { userId: ok.user.id } }),
      ).toBe(1);
    });

    it('stops writing to an inbox that already got PROXIMITY_INBOX_DAILY_MAX proximity notifications in 24 h', async () => {
      const spot = remoteSpot();
      const author = await registerUser(app);
      const flooded = await registerUser(app, { displayName: 'Inundado' });
      const fresh = await registerUser(app, { displayName: 'Fresco' });
      await putZone(flooded, spot, 5000).expect(200);
      await putZone(fresh, spot, 5000).expect(200);

      const max = Number(E2E_ENV.PROXIMITY_INBOX_DAILY_MAX);
      const now = Date.now();
      // At the cap within the last 24 h; one older row and a non-proximity row do not count.
      await prisma.notification.createMany({
        data: [
          ...Array.from({ length: max }, (_, i) => ({
            userId: flooded.user.id,
            type: i % 2 ? ('ALERT_NEARBY' as const) : ('FOUND_NEARBY' as const),
            payload: {},
            createdAt: new Date(now - (i + 1) * 60_000),
          })),
          {
            userId: fresh.user.id,
            type: 'ALERT_NEARBY' as const,
            payload: {},
            createdAt: new Date(now - 25 * 3_600_000),
          },
          {
            userId: fresh.user.id,
            type: 'MATCH' as const,
            payload: {},
          },
        ],
      });

      const { notified } = await notifications.notifyNearby({
        type: 'ALERT_NEARBY',
        point: spot,
        excludeUserId: author.user.id,
        payload: (distanceKm) => ({ distanceKm }),
      });
      // `notified` (the owner's "reached N people") only counts inboxes actually written.
      expect(notified).toBe(1);
      expect(
        await prisma.notification.count({ where: { userId: flooded.user.id } }),
      ).toBe(max);
      expect(
        await prisma.notification.count({
          where: { userId: fresh.user.id, type: 'ALERT_NEARBY' },
        }),
      ).toBe(2);

      // Once the oldest row of the window is over 24 h old, the inbox takes one more.
      await prisma.notification.updateMany({
        where: { userId: flooded.user.id },
        data: { createdAt: new Date(now - 25 * 3_600_000) },
      });
      await notifications.notifyNearby({
        type: 'FOUND_NEARBY',
        point: spot,
        excludeUserId: author.user.id,
        payload: (distanceKm) => ({ distanceKm }),
      });
      expect(
        await prisma.notification.count({ where: { userId: flooded.user.id } }),
      ).toBe(max + 1);
    });
  });
});
