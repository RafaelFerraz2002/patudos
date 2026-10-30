import { type INestApplication } from '@nestjs/common';
import {
  addDaysIso,
  adminStatsSchema,
  apiErrorSchema,
  lisbonTodayIso,
  type AdminStats,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createTestAlert,
  createTestAnimal,
  createTestFoundReport,
  createTestOrganization,
  createTestQrScan,
  createTestSighting,
  makeAdmin,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  TEST_PASSWORD,
  type TestUser,
} from './helpers.js';

/**
 * GET /admin/stats (decisions 192–198). The test database is shared by every e2e file, so the
 * cohort metrics use July 2024, where nobody else writes (fixtures are created through the real
 * endpoints and then moved back in time with Prisma); the "now" metrics are checked by deltas.
 * July is UTC+1 in Lisbon, which exercises the day bounds.
 */
describe('admin stats (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());

  const JULY = 'from=2024-07-01&to=2024-07-31';
  const at = (iso: string) => new Date(iso);
  const hoursAfter = (iso: string, h: number) =>
    new Date(Date.parse(iso) + h * 3_600_000);

  async function stats(qs = '', auth = admin.auth): Promise<AdminStats> {
    const res = await http()
      .get(`/v1/admin/stats${qs ? `?${qs}` : ''}`)
      .set(auth)
      .expect(200);
    return adminStatsSchema.parse(res.body);
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    // Leftovers of an earlier E2E_KEEP_DB run of this file (no other suite writes in 2024).
    const y2024 = {
      gte: at('2024-01-01T00:00:00Z'),
      lt: at('2025-01-01T00:00:00Z'),
    };
    await prisma.lostAlert.deleteMany({ where: { createdAt: y2024 } });
    await prisma.sighting.deleteMany({ where: { createdAt: y2024 } });
    await prisma.foundReport.deleteMany({ where: { createdAt: y2024 } });
    await prisma.qrScan.deleteMany({ where: { createdAt: y2024 } });
    await prisma.user.deleteMany({ where: { createdAt: y2024 } });

    admin = await registerUser(app, { displayName: 'Stats Admin' });
    await makeAdmin(app, admin.user.id);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  describe('access', () => {
    it('401 anonymous, 403 FORBIDDEN for a USER and for a verified organization', async () => {
      const anon = await http().get('/v1/admin/stats').expect(401);
      expect(apiErrorSchema.parse(anon.body).code).toBe('UNAUTHORIZED');

      const user = await registerUser(app);
      const res = await http()
        .get('/v1/admin/stats')
        .set(user.auth)
        .expect(403);
      expect(apiErrorSchema.parse(res.body).code).toBe('FORBIDDEN');

      const orgUser = await registerUser(app, { displayName: 'Abrigo' });
      const org = await createTestOrganization(app, orgUser.auth);
      const verified = await reviewTestOrganization(app, admin.auth, org.id);
      expect(verified.verificationStatus).toBe('VERIFIED');
      const orgRes = await http()
        .get('/v1/admin/stats')
        .set(orgUser.auth)
        .expect(403);
      expect(apiErrorSchema.parse(orgRes.body).code).toBe('FORBIDDEN');
    });
  });

  describe('range', () => {
    it('defaults to the last 30 Lisbon days, today included', async () => {
      const body = await stats();
      const today = lisbonTodayIso(new Date());
      expect(body.range).toEqual({
        from: addDaysIso(today, -29),
        to: today,
        days: 30,
        timeZone: 'Europe/Lisbon',
      });
    });

    it.each([
      ['from=ontem', 'from', 'format'],
      ['from=2024-07-01&from=2024-07-02', 'from', 'format'],
      ['to=2024-07-01&to=2024-07-02', 'to', 'format'],
      ['from=2024-02-30&to=2024-03-01', 'from', 'format'],
      ['to=2024-13-01', 'to', 'format'],
      ['from=2019-12-31&to=2020-01-05', 'from', 'min'],
      ['to=2019-12-31', 'to', 'min'],
      [`to=${addDaysIso(lisbonTodayIso(new Date()), 2)}`, 'to', 'max'],
      ['from=2024-07-02&to=2024-07-01', 'from', 'order'],
      ['from=2023-01-01&to=2024-01-02', 'from', 'maxRange'],
    ])('%s → 422 %s %s', async (qs, field, constraint) => {
      const res = await http()
        .get(`/v1/admin/stats?${qs}`)
        .set(admin.auth)
        .expect(422);
      const body = apiErrorSchema.parse(res.body);
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details).toEqual([{ field, constraints: [constraint] }]);
    });

    it('accepts 366 days', async () => {
      const body = await stats('from=2023-01-01&to=2024-01-01');
      expect(body.range.days).toBe(366);
    });
  });

  describe('July 2024 cohort', () => {
    let ownerA: TestUser;

    beforeAll(async () => {
      ownerA = await registerUser(app, { displayName: 'Dona do A' });
      const owner = await registerUser(app, { displayName: 'Dono do resto' });
      const witness = await registerUser(app, { displayName: 'Testemunha' });

      const newAlert = async (who: TestUser, name: string) => {
        const animal = await createTestAnimal(app, who.auth, { name });
        const alert = await createTestAlert(app, who.auth, animal.id, {
          lastSeenLocation: remoteSpot(),
        });
        return { animal, alert };
      };
      const A = await newAlert(ownerA, 'Alfa');
      // One active alert per animal: one animal each.
      const rest: Record<string, Awaited<ReturnType<typeof newAlert>>> = {};
      for (const name of ['B', 'C', 'D', 'E', 'F', 'G', 'H']) {
        rest[name] = await newAlert(owner, `Animal ${name}`);
      }

      // Sightings while the alerts are still ACTIVE; dated below.
      const sight = (alertId: string) =>
        createTestSighting(app, witness.auth, alertId, {
          location: remoteSpot(),
        });
      const sA = [
        await sight(A.alert.id),
        await sight(A.alert.id),
        await sight(A.alert.id),
      ];
      const sC = await sight(rest.C!.alert.id);
      const sD = [await sight(rest.D!.alert.id), await sight(rest.D!.alert.id)];
      const sG = await sight(rest.G!.alert.id);
      const sH = await sight(rest.H!.alert.id);

      // An animal without an alert: a collar find on a lost animal also adds a HAVE_IT sighting.
      const collar = await createTestAnimal(app, owner.auth, {
        name: 'Coleira',
      });
      const scanId = await createTestQrScan(app, collar.qrToken);
      const scanOut = await createTestQrScan(app, collar.qrToken);
      const { report: frIn } = await createTestFoundReport(app, witness.auth);
      const { report: frOut } = await createTestFoundReport(app, witness.auth);
      const julyUsers = [
        await registerUser(app, { displayName: 'Julho 1' }),
        await registerUser(app, { displayName: 'Julho 2' }),
        await registerUser(app, { displayName: 'Agosto' }),
      ];

      // The push and the matching run after the response and write notifiedCount: let them
      // finish before rewriting the rows.
      await flushBackgroundJobs();

      const alert = (
        id: string,
        createdAt: string,
        status: 'ACTIVE' | 'FOUND' | 'CANCELLED',
        resolvedHours: number | null,
        notifiedCount: number | null,
      ) =>
        prisma.lostAlert.update({
          where: { id },
          data: {
            createdAt: at(createdAt),
            status,
            resolvedAt:
              resolvedHours === null
                ? null
                : hoursAfter(createdAt, resolvedHours),
            notifiedCount,
          },
        });
      // In the cohort (Lisbon days 1–31 July).
      await alert(A.alert.id, '2024-07-10T10:00:00Z', 'FOUND', 12, 4);
      await alert(rest.B!.alert.id, '2024-07-20T08:00:00Z', 'FOUND', 36, 10);
      await alert(
        rest.C!.alert.id,
        '2024-07-05T09:00:00Z',
        'CANCELLED',
        48,
        null,
      );
      await alert(rest.D!.alert.id, '2024-07-25T12:00:00Z', 'ACTIVE', null, 2);
      // 30 June 23:30 UTC = 1 July 00:30 in Lisbon: in.
      await alert(rest.E!.alert.id, '2024-06-30T23:30:00Z', 'FOUND', 6, 7);
      // 31 July 23:30 UTC = 1 August in Lisbon: out (and resolved in August).
      await alert(rest.F!.alert.id, '2024-07-31T23:30:00Z', 'FOUND', 2, 50);
      // 30 June 22:30 UTC = 30 June 23:30 in Lisbon: out.
      await alert(rest.G!.alert.id, '2024-06-30T22:30:00Z', 'CANCELLED', 1, 50);
      // March: out of the cohort, but resolved on 15 July (foundInRange).
      await prisma.lostAlert.update({
        where: { id: rest.H!.alert.id },
        data: {
          createdAt: at('2024-03-05T10:00:00Z'),
          status: 'FOUND',
          resolvedAt: at('2024-07-15T10:00:00Z'),
          notifiedCount: 50,
        },
      });

      const dated = (id: string, createdAt: string) =>
        prisma.sighting.update({
          where: { id },
          data: { createdAt: at(createdAt) },
        });
      await dated(sA[0]!.id, '2024-07-11T10:00:00Z');
      await dated(sA[1]!.id, '2024-07-12T10:00:00Z');
      // 31 July 22:59 UTC = 23:59 in Lisbon: in. A "have it" counts like a sighting.
      await dated(sA[2]!.id, '2024-07-31T22:59:00Z');
      await prisma.sighting.update({
        where: { id: sA[2]!.id },
        data: { kind: 'HAVE_IT' },
      });
      await dated(sC.id, '2024-07-06T10:00:00Z');
      await dated(sD[0]!.id, '2024-07-26T10:00:00Z');
      // 1 August 00:30 UTC = 01:30 in Lisbon: out of sightings.created, still D's sighting.
      await dated(sD[1]!.id, '2024-08-01T00:30:00Z');
      await dated(sG.id, '2024-06-15T10:00:00Z');
      await dated(sH.id, '2024-07-16T10:00:00Z');

      await prisma.qrScan.update({
        where: { id: scanId },
        data: { createdAt: at('2024-07-03T10:00:00Z') },
      });
      await prisma.qrScan.update({
        where: { id: scanOut },
        data: { createdAt: at('2024-06-30T22:59:00Z') },
      });
      await prisma.foundReport.update({
        where: { id: frIn.id },
        data: { createdAt: at('2024-07-15T10:00:00Z') },
      });
      await prisma.foundReport.update({
        where: { id: frOut.id },
        data: { createdAt: at('2024-06-30T22:59:00Z') },
      });
      await prisma.user.update({
        where: { id: julyUsers[0]!.user.id },
        data: { createdAt: at('2024-07-05T10:00:00Z') },
      });
      await prisma.user.update({
        where: { id: julyUsers[1]!.user.id },
        data: { createdAt: at('2024-06-30T23:00:00Z') },
      });
      await prisma.user.update({
        where: { id: julyUsers[2]!.user.id },
        data: { createdAt: at('2024-07-31T23:00:00Z') },
      });
    });

    it('reports every number of the cohort and of the range', async () => {
      const body = await stats(JULY);
      expect(body.range).toEqual({
        from: '2024-07-01',
        to: '2024-07-31',
        days: 31,
        timeZone: 'Europe/Lisbon',
      });
      expect(body.alerts).toEqual({
        created: 5,
        found: 3,
        cancelled: 1,
        stillActive: 1,
        foundRate: 0.6,
        medianHoursToFound: 12,
        foundInRange: 4,
        notifiedMedian: 5.5,
      });
      // A 3 (one HAVE_IT) + C 1 + D 1 (the other is in August) + H 1 (alert from March).
      expect(body.sightings).toEqual({
        created: 6,
        perAlertMean: 1.2,
        perAlertMedian: 1,
      });
      expect(body.users).toEqual({ created: 2 });
      expect(body.foundReports).toEqual({ created: 1 });
      expect(body.qrScans).toEqual({ created: 1 });
    });

    it('answers only counts: the exact key set and no id anywhere', async () => {
      const res = await http()
        .get(`/v1/admin/stats?${JULY}`)
        .set(admin.auth)
        .expect(200);
      const keys = (o: Record<string, unknown>, prefix = ''): string[] =>
        Object.entries(o).flatMap(([k, v]) =>
          v !== null && typeof v === 'object'
            ? keys(v as Record<string, unknown>, `${prefix}${k}.`)
            : [`${prefix}${k}`],
        );
      expect(keys(res.body).sort()).toEqual(
        [
          'range.from',
          'range.to',
          'range.days',
          'range.timeZone',
          'generatedAt',
          'alerts.created',
          'alerts.found',
          'alerts.cancelled',
          'alerts.stillActive',
          'alerts.foundRate',
          'alerts.medianHoursToFound',
          'alerts.foundInRange',
          'alerts.notifiedMedian',
          'sightings.created',
          'sightings.perAlertMean',
          'sightings.perAlertMedian',
          'now.activeAlerts',
          'now.activeAlertZones',
          'users.created',
          'foundReports.created',
          'qrScans.created',
        ].sort(),
      );
      expect(JSON.stringify(res.body)).not.toMatch(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      );
    });

    it('counts only what exists now: a deleted account leaves the statistics (decision 196)', async () => {
      await http()
        .delete('/v1/me')
        .set(ownerA.auth)
        .send({ password: TEST_PASSWORD })
        .expect(204);
      const body = await stats(JULY);
      expect(body.alerts).toMatchObject({
        created: 4,
        found: 2,
        foundRate: 0.5,
        foundInRange: 3,
      });
      // A's three sightings went with it.
      expect(body.sightings.created).toBe(3);
    });

    it('an empty range gives zeros and null derived numbers, never 0 for "no data"', async () => {
      const body = await stats('from=2021-01-01&to=2021-01-31');
      expect(body.alerts).toEqual({
        created: 0,
        found: 0,
        cancelled: 0,
        stillActive: 0,
        foundRate: null,
        medianHoursToFound: null,
        foundInRange: 0,
        notifiedMedian: null,
      });
      expect(body.sightings).toEqual({
        created: 0,
        perAlertMean: null,
        perAlertMedian: null,
      });
    });
  });

  describe('now', () => {
    it('counts ACTIVE alerts and enabled zones with a location; suspension takes both away', async () => {
      const before = await stats();
      const bad = await registerUser(app, { displayName: 'Suspenso' });
      const animal = await createTestAnimal(app, bad.auth, { name: 'Agora' });
      await createTestAlert(app, bad.auth, animal.id, {
        lastSeenLocation: remoteSpot(),
      });
      await http()
        .put('/v1/me/alert-zone')
        .set(bad.auth)
        .send({ location: remoteSpot(), radiusM: 5000 })
        .expect(200);
      const off = await registerUser(app, { displayName: 'Zona desligada' });
      await http()
        .put('/v1/me/alert-zone')
        .set(off.auth)
        .send({ location: remoteSpot(), radiusM: 5000, enabled: false })
        .expect(200);
      const nowhere = await registerUser(app, { displayName: 'Sem local' });
      await prisma.alertZone.create({
        data: { userId: nowhere.user.id, enabled: true },
      });
      await flushBackgroundJobs();

      const after = await stats();
      expect(after.now).toEqual({
        activeAlerts: before.now.activeAlerts + 1,
        activeAlertZones: before.now.activeAlertZones + 1,
      });

      const reporter = await registerUser(app);
      const filed = await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({ targetType: 'USER', targetId: bad.user.id, reason: 'SCAM' })
        .expect(201);
      await http()
        .patch(`/v1/admin/reports/${(filed.body as { id: string }).id}`)
        .set(admin.auth)
        .send({ action: 'SUSPEND_USER' })
        .expect(200);
      await flushBackgroundJobs();

      const suspended = await stats();
      expect(suspended.now).toEqual(before.now);

      // A suspended account's zone switched back on (script, future unsuspend) still notifies
      // nobody, so it is not counted either (same predicate as the push fan-out).
      await prisma.alertZone.update({
        where: { userId: bad.user.id },
        data: { enabled: true },
      });
      expect((await stats()).now).toEqual(before.now);
    });
  });
});
