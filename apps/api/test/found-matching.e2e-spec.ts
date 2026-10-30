import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  alertSchema,
  createFoundReportResponseSchema,
  foundReportPageSchema,
  foundReportSchema,
  matchPageSchema,
  reportSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { haversineM, type LatLng } from '../src/common/geo.js';
import { MatchingGeoRepository } from '../src/matching/matching.geo.repository.js';
import { MatchingService } from '../src/matching/matching.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestConversation,
  createTestFoundReport,
  makeAdmin,
  minutesAgo,
  registerUser,
  sendTestMessage,
  type TestUser,
} from './helpers.js';

/** A point `metres` north of `p` (1° of latitude ≈ 111.32 km). */
const north = (p: LatLng, metres: number): LatLng => ({
  lat: p.lat + metres / 111_320,
  lng: p.lng,
});

/** Porto → Lisboa is ~275 km: far outside the 30 km matching radius. */
const LISBOA_KM = 275;

let spotIndex = 0;
/**
 * A fresh spot per call: 3° of latitude (~333 km) from every other spot of this run, a
 * random longitude so runs sharing a database (E2E_KEEP_DB) do not collide, and far from
 * the Portuguese fixtures of the other suites so no cross-suite match can happen.
 */
function freshSpot(): LatLng {
  spotIndex += 1;
  const lat = -55 + spotIndex * 3;
  // beforeAll only cleans stale fixtures south of 30°N.
  if (lat >= 30) throw new Error('freshSpot: out of latitude bands');
  return { lat, lng: -170 + Math.random() * 340 };
}

describe('found reports & matching (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    // With E2E_KEEP_DB, earlier runs leave ACTIVE alerts / OPEN reports on the same
    // latitude bands (freshSpot); resolve them so they cannot match this run's fixtures.
    // Only this suite creates points south of 30°N (other suites stay in Portugal).
    await prisma.$executeRaw`
      UPDATE "LostAlert" SET status = 'CANCELLED', "resolvedAt" = now()
      WHERE status = 'ACTIVE' AND ST_Y("lastSeenLocation"::geometry) < 30`;
    await prisma.$executeRaw`
      UPDATE "FoundReport" SET status = 'CLOSED', "resolvedAt" = now()
      WHERE status = 'OPEN' AND ST_Y(location::geometry) < 30`;
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  /** Owner of an ACTIVE alert (DOG, MEDIUM, BLACK+WHITE, MALE) last seen at `spot`. */
  async function lostDog(
    spot: LatLng,
    overrides: Record<string, unknown> = {},
    animal: Record<string, unknown> = {},
  ) {
    const owner = await registerUser(app, { displayName: 'Dona' });
    const created = await createTestAnimal(app, owner.auth, {
      name: 'Bolinhas',
      ...animal,
    });
    const alert = await createTestAlert(app, owner.auth, created.id, {
      lastSeenLocation: spot,
      lastSeenAt: minutesAgo(120),
      ...overrides,
    });
    // Matching for the new alert runs after the response; let it settle.
    await flushBackgroundJobs();
    return { owner, alert };
  }

  const matchNotes = (userId: string) =>
    prisma.notification.findMany({ where: { userId, type: 'MATCH' } });

  const getReport = (id: string, auth?: TestUser['auth']) => {
    const req = http().get(`/v1/found-reports/${id}`);
    return auth ? req.set(auth) : req;
  };

  // ---------- create ----------

  describe('POST /found-reports', () => {
    it('creates a report with exact location for the reporter, photos in order and no matches', async () => {
      const finder = await registerUser(app, { displayName: 'Finder' });
      const p1 = await createReadyPhotoRow(app, finder.user.id);
      const p2 = await createReadyPhotoRow(app, finder.user.id);
      const spot = freshSpot();

      const res = await http()
        .post('/v1/found-reports')
        .set(finder.auth)
        .send({
          species: 'DOG',
          size: 'SMALL',
          colors: ['BROWN'],
          sex: 'FEMALE',
          custody: 'SEEN_ON_STREET',
          note: '  Coleira vermelha  ',
          location: spot,
          foundAt: minutesAgo(30),
          photoIds: [p2, p1, p2],
        })
        .expect(201);
      const body = createFoundReportResponseSchema.parse(res.body);
      expect(body.matches).toEqual([]);
      expect(body.report).toMatchObject({
        status: 'OPEN',
        species: 'DOG',
        size: 'SMALL',
        colors: ['BROWN'],
        sex: 'FEMALE',
        custody: 'SEEN_ON_STREET',
        note: 'Coleira vermelha',
        location: spot,
        approximate: false,
        isMine: true,
        matchesCount: 0,
        resolvedAt: null,
      });
      expect(body.report.reporter.id).toBe(finder.user.id);
      expect(body.report.photos.map((p) => p.id)).toEqual([p2, p1]);
      expect(JSON.stringify(res.body)).not.toMatch(/email|phone|microchip/);

      // The public point is stored fuzzed 100–300 m away.
      const other = await registerUser(app);
      const seen = foundReportSchema.parse(
        (await getReport(body.report.id, other.auth).expect(200)).body,
      );
      expect(seen).toMatchObject({ approximate: true, isMine: false });
      const moved = haversineM(seen.location, spot);
      expect(moved).toBeGreaterThanOrEqual(95);
      expect(moved).toBeLessThanOrEqual(305);
    });

    it('rejects invalid bodies, future dates and foreign photos', async () => {
      const finder = await registerUser(app);
      const other = await registerUser(app);
      const valid = {
        species: 'DOG',
        size: 'MEDIUM',
        colors: ['BLACK'],
        sex: 'MALE',
        custody: 'WITH_ME',
        location: freshSpot(),
        foundAt: minutesAgo(5),
      };
      const post = (body: Record<string, unknown>) =>
        http().post('/v1/found-reports').set(finder.auth).send(body);

      const invalid = await post({
        ...valid,
        species: 'DRAGON',
        colors: [],
        note: 'x'.repeat(1001),
        location: { lat: 91, lng: 0 },
      }).expect(422);
      expect(invalid.body.code).toBe('VALIDATION_ERROR');
      const fields = (invalid.body.details as { field: string }[]).map(
        (d) => d.field,
      );
      expect(fields).toEqual(
        expect.arrayContaining(['species', 'colors', 'note']),
      );
      expect(fields.some((f) => f.startsWith('location'))).toBe(true);

      await post({ ...valid, foundAt: 'yesterday' }).expect(422);
      await post({
        ...valid,
        photoIds: Array.from({ length: 6 }, () => randomUUID()),
      }).expect(422);

      const future = await post({
        ...valid,
        foundAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      }).expect(422);
      expect(future.body.code).toBe('FOUND_AT_IN_FUTURE');

      const foreign = await createReadyPhotoRow(app, other.user.id);
      const photo = await post({ ...valid, photoIds: [foreign] }).expect(404);
      expect(photo.body).toMatchObject({
        code: 'PHOTO_NOT_FOUND',
        details: { photoIds: [foreign] },
      });

      await http().post('/v1/found-reports').send(valid).expect(401);
      expect(
        await prisma.foundReport.count({
          where: { reporterId: finder.user.id },
        }),
      ).toBe(0);
    });

    it('replays with the same Idempotency-Key: 200 with the original report and matches', async () => {
      const spot = freshSpot();
      const { alert } = await lostDog(spot);
      const finder = await registerUser(app);
      const key = randomUUID();
      const body = {
        species: 'DOG',
        size: 'MEDIUM',
        colors: ['BLACK', 'WHITE'],
        sex: 'MALE',
        custody: 'WITH_ME',
        location: north(spot, 500),
        foundAt: minutesAgo(10),
      };
      const first = createFoundReportResponseSchema.parse(
        (
          await http()
            .post('/v1/found-reports')
            .set(finder.auth)
            .set('Idempotency-Key', key)
            .send(body)
            .expect(201)
        ).body,
      );
      expect(first.matches.map((m) => m.alertId)).toEqual([alert.id]);

      const replay = createFoundReportResponseSchema.parse(
        (
          await http()
            .post('/v1/found-reports')
            .set(finder.auth)
            .set('Idempotency-Key', key)
            .send(body)
            .expect(200)
        ).body,
      );
      expect(replay.report.id).toBe(first.report.id);
      expect(replay.matches.map((m) => m.id)).toEqual(
        first.matches.map((m) => m.id),
      );
      expect(replay.matches[0]!.alert?.id).toBe(alert.id);
      expect(
        await prisma.foundReport.count({
          where: { reporterId: finder.user.id },
        }),
      ).toBe(1);

      await http()
        .post('/v1/found-reports')
        .set(finder.auth)
        .set('Idempotency-Key', 'not-a-uuid')
        .send(body)
        .expect(422);
    });

    it('notifies alert zones around the found point after the response', async () => {
      const spot = freshSpot();
      const neighbour = await registerUser(app);
      await http()
        .put('/v1/me/alert-zone')
        .set(neighbour.auth)
        .send({ location: north(spot, 1000), radiusM: 5000, enabled: true })
        .expect(200);
      const finder = await registerUser(app);
      const { report } = await createTestFoundReport(app, finder.auth, {
        location: spot,
        species: 'CAT',
      });
      await flushBackgroundJobs();

      const notes = await prisma.notification.findMany({
        where: { userId: neighbour.user.id, type: 'FOUND_NEARBY' },
      });
      expect(notes).toHaveLength(1);
      expect(notes[0]!.payload).toMatchObject({
        foundReportId: report.id,
        species: 'CAT',
      });
      expect(
        await prisma.notification.count({
          where: { userId: finder.user.id, type: 'FOUND_NEARBY' },
        }),
      ).toBe(0);
    });
  });

  // ---------- matching ----------

  describe('matching (rules-v1)', () => {
    it('matches a found report against an ACTIVE alert synchronously and shows it to both sides', async () => {
      const spot = freshSpot();
      const { owner, alert } = await lostDog(spot);
      const finder = await registerUser(app, { displayName: 'Finder' });
      const foundAt = north(spot, 1000);

      const created = createFoundReportResponseSchema.parse(
        (
          await http()
            .post('/v1/found-reports')
            .set(finder.auth)
            .send({
              species: 'DOG',
              size: 'MEDIUM',
              colors: ['BLACK', 'WHITE'],
              sex: 'MALE',
              custody: 'WITH_ME',
              location: foundAt,
              foundAt: new Date().toISOString(),
            })
            .expect(201)
        ).body,
      );
      const { report } = created;
      expect(created.matches).toHaveLength(1);
      const match = created.matches[0]!;
      expect(match).toMatchObject({
        alertId: alert.id,
        foundReportId: report.id,
        strategy: 'rules-v1',
        dismissedAt: null,
      });
      expect(match.score).toBeGreaterThanOrEqual(90);
      const codes = match.reasons.map((r) => r.code);
      expect(codes).toEqual(
        expect.arrayContaining(['SAME_SPECIES', 'DISTANCE']),
      );
      expect(alertSchema.parse(match.alert).id).toBe(alert.id);
      expect(match.foundReport).toBeUndefined();
      expect(report.matchesCount).toBe(1);
      expect(
        await prisma.match.count({
          where: { alertId: alert.id, foundReportId: report.id },
        }),
      ).toBe(1);

      // The match alone does not reveal the exact point to the owner, nor does the owner
      // writing first: only once the finder has replied in their chat (PLAN §2).
      const ownerSeesExact = async () =>
        foundReportSchema.parse(
          (await getReport(report.id, owner.auth).expect(200)).body,
        ).approximate === false;
      expect(await ownerSeesExact()).toBe(false);
      const conv = await createTestConversation(
        app,
        owner.auth,
        'FOUND_REPORT',
        report.id,
      );
      await sendTestMessage(app, owner.auth, conv.id, 'É o meu cão?');
      expect(await ownerSeesExact()).toBe(false);
      await sendTestMessage(
        app,
        finder.auth,
        conv.id,
        'Pode ser, está comigo.',
      );

      // Now the alert owner sees the match with the exact found point.
      const ownerPage = matchPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/matches`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(ownerPage.items).toHaveLength(1);
      expect(ownerPage.items[0]!.alert).toBeUndefined();
      expect(ownerPage.items[0]!.foundReport).toMatchObject({
        id: report.id,
        approximate: false,
        location: foundAt,
        isMine: false,
      });
      const ownerView = foundReportSchema.parse(
        (await getReport(report.id, owner.auth).expect(200)).body,
      );
      expect(ownerView).toMatchObject({
        approximate: false,
        location: foundAt,
        matchesCount: 0,
      });
      const ownerAlert = alertSchema.parse(
        (await http().get(`/v1/alerts/${alert.id}`).set(owner.auth)).body,
      );
      expect(ownerAlert.matchesCount).toBe(1);

      // Everyone else gets the fuzzed point.
      const stranger = await registerUser(app);
      for (const res of [
        await getReport(report.id, stranger.auth).expect(200),
        await getReport(report.id).expect(200),
      ]) {
        const dto = foundReportSchema.parse(res.body);
        expect(dto.approximate).toBe(true);
        const moved = haversineM(dto.location, foundAt);
        expect(moved).toBeGreaterThanOrEqual(95);
        expect(moved).toBeLessThanOrEqual(305);
        expect(dto.matchesCount).toBe(0);
      }

      // The reporter sees the match with the alert embedded.
      const finderPage = matchPageSchema.parse(
        (
          await http()
            .get(`/v1/found-reports/${report.id}/matches`)
            .set(finder.auth)
            .expect(200)
        ).body,
      );
      expect(finderPage.items.map((m) => m.id)).toEqual([match.id]);
      expect(finderPage.items[0]!.alert?.id).toBe(alert.id);
      expect(finderPage.items[0]!.foundReport).toBeUndefined();

      // Match lists are private to each side.
      await http()
        .get(`/v1/alerts/${alert.id}/matches`)
        .set(finder.auth)
        .expect(404);
      await http()
        .get(`/v1/alerts/${alert.id}/matches`)
        .set(stranger.auth)
        .expect(404);
      await http()
        .get(`/v1/found-reports/${report.id}/matches`)
        .set(owner.auth)
        .expect(404);
      const foreign = await http()
        .get(`/v1/found-reports/${report.id}/matches`)
        .set(stranger.auth)
        .expect(404);
      expect(foreign.body.code).toBe('FOUND_REPORT_NOT_FOUND');
      await http().get(`/v1/alerts/${alert.id}/matches`).expect(401);

      // Both sides get one MATCH notification (after the response).
      await flushBackgroundJobs();
      const expected = {
        matchId: match.id,
        alertId: alert.id,
        foundReportId: report.id,
        score: match.score,
        animalName: 'Bolinhas',
      };
      for (const [userId, side] of [
        [owner.user.id, 'ALERT'],
        [finder.user.id, 'FOUND'],
      ] as const) {
        const notes = await matchNotes(userId);
        expect(notes).toHaveLength(1);
        expect(notes[0]!.payload).toEqual({ ...expected, side });
      }

      // Running the matching again neither duplicates the row nor notifies again.
      await app.get(MatchingService).runForFound(report.id);
      await flushBackgroundJobs();
      expect(
        await prisma.match.count({ where: { foundReportId: report.id } }),
      ).toBe(1);
      expect(await matchNotes(owner.user.id)).toHaveLength(1);
      expect(await matchNotes(finder.user.id)).toHaveLength(1);
    });

    it("re-runs the matching when the owner moves the alert's last-seen place", async () => {
      const spot = freshSpot();
      const finder = await registerUser(app);
      const { report } = await createTestFoundReport(app, finder.auth, {
        location: north(spot, 500),
      });
      // Created ~300 km away (same latitude band): no match.
      const far = {
        lat: spot.lat,
        lng: spot.lng > 0 ? spot.lng - 3 : spot.lng + 3,
      };
      const { owner, alert } = await lostDog(far);
      expect(await prisma.match.count({ where: { alertId: alert.id } })).toBe(
        0,
      );

      // Editing only the description does not re-run anything.
      await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(owner.auth)
        .send({ description: 'Tem uma coleira azul' })
        .expect(200);
      await flushBackgroundJobs();
      expect(await prisma.match.count({ where: { alertId: alert.id } })).toBe(
        0,
      );

      await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(owner.auth)
        .send({ lastSeenLocation: spot })
        .expect(200);
      await flushBackgroundJobs();
      const rows = await prisma.match.findMany({
        where: { alertId: alert.id },
      });
      expect(rows.map((m) => m.foundReportId)).toEqual([report.id]);
      expect(await matchNotes(owner.user.id)).toHaveLength(1);
      expect(await matchNotes(finder.user.id)).toHaveLength(1);
    });

    it('does not match another species, a far point, a late find or a blocked user', async () => {
      const finder = await registerUser(app);

      const catSpot = freshSpot();
      await lostDog(catSpot);
      const cat = await createTestFoundReport(app, finder.auth, {
        location: north(catSpot, 500),
        species: 'CAT',
      });
      expect(cat.matches).toEqual([]);

      const farSpot = freshSpot();
      await lostDog(farSpot);
      const far = await createTestFoundReport(app, finder.auth, {
        location: north(farSpot, LISBOA_KM * 1000),
      });
      expect(far.matches).toEqual([]);

      // Found 71 days after the animal was last seen: outside the 60-day window.
      const lateSpot = freshSpot();
      await lostDog(lateSpot, { lastSeenAt: minutesAgo(71 * 24 * 60) });
      const late = await createTestFoundReport(app, finder.auth, {
        location: north(lateSpot, 500),
        foundAt: minutesAgo(5),
      });
      expect(late.matches).toEqual([]);

      // Blocked either way: never matched.
      const blockedSpot = freshSpot();
      const { owner, alert } = await lostDog(blockedSpot);
      await http()
        .post(`/v1/users/${finder.user.id}/block`)
        .set(owner.auth)
        .expect(204);
      const blocked = await createTestFoundReport(app, finder.auth, {
        location: north(blockedSpot, 500),
      });
      expect(blocked.matches).toEqual([]);
      expect(await prisma.match.count({ where: { alertId: alert.id } })).toBe(
        0,
      );
      // And the blocker cannot open the blocked user's report.
      await getReport(blocked.report.id, owner.auth).expect(404);
      await flushBackgroundJobs();
      expect(await matchNotes(finder.user.id)).toHaveLength(0);
    });

    it('matches an alert created after the found report, after the response', async () => {
      const spot = freshSpot();
      const finder = await registerUser(app);
      const { report, matches } = await createTestFoundReport(
        app,
        finder.auth,
        { location: north(spot, 2000), foundAt: minutesAgo(30) },
      );
      expect(matches).toEqual([]);

      const { owner, alert } = await lostDog(spot); // flushes background jobs
      const rows = await prisma.match.findMany({
        where: { alertId: alert.id },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        foundReportId: report.id,
        strategy: 'rules-v1',
        dismissedAt: null,
      });
      expect(rows[0]!.score).toBeGreaterThanOrEqual(80);

      for (const userId of [owner.user.id, finder.user.id]) {
        const notes = await matchNotes(userId);
        expect(notes).toHaveLength(1);
        expect(notes[0]!.payload).toMatchObject({
          matchId: rows[0]!.id,
          alertId: alert.id,
          foundReportId: report.id,
          animalName: 'Bolinhas',
        });
      }
    });

    it('dismisses and restores a match for either side; strangers get 404', async () => {
      const spot = freshSpot();
      const { owner, alert } = await lostDog(spot);
      const finder = await registerUser(app);
      const { report, matches } = await createTestFoundReport(
        app,
        finder.auth,
        { location: north(spot, 800) },
      );
      const matchId = matches[0]!.id;
      const alertMatchesCount = async () =>
        alertSchema.parse(
          (
            await http()
              .get(`/v1/alerts/${alert.id}`)
              .set(owner.auth)
              .expect(200)
          ).body,
        ).matchesCount;
      const listFor = async (url: string, auth: TestUser['auth']) =>
        matchPageSchema.parse(
          (await http().get(url).set(auth).expect(200)).body,
        ).items;

      expect(await alertMatchesCount()).toBe(1);

      // The finder has replied in the chat, so the owner sees the exact point for now.
      const conv = await createTestConversation(
        app,
        finder.auth,
        'ALERT',
        alert.id,
      );
      await sendTestMessage(app, finder.auth, conv.id, 'Encontrei-o!');
      expect(
        foundReportSchema.parse(
          (await getReport(report.id, owner.auth).expect(200)).body,
        ).approximate,
      ).toBe(false);

      const stranger = await registerUser(app);
      const foreign = await http()
        .post(`/v1/matches/${matchId}/dismiss`)
        .set(stranger.auth)
        .expect(404);
      expect(foreign.body.code).toBe('MATCH_NOT_FOUND');
      await http()
        .post(`/v1/matches/${randomUUID()}/dismiss`)
        .set(owner.auth)
        .expect(404);
      await http()
        .post('/v1/matches/not-a-uuid/restore')
        .set(owner.auth)
        .expect(404);

      await http()
        .post(`/v1/matches/${matchId}/dismiss`)
        .set(owner.auth)
        .expect(204);
      expect(await alertMatchesCount()).toBe(0);
      expect(
        await listFor(`/v1/alerts/${alert.id}/matches`, owner.auth),
      ).toEqual([]);
      expect(
        await listFor(`/v1/found-reports/${report.id}/matches`, finder.auth),
      ).toEqual([]);
      const withDismissed = await listFor(
        `/v1/alerts/${alert.id}/matches?includeDismissed=true`,
        owner.auth,
      );
      expect(withDismissed).toHaveLength(1);
      expect(withDismissed[0]!.dismissedAt).not.toBeNull();
      expect(
        await listFor(
          `/v1/alerts/${alert.id}/matches?includeDismissed=false`,
          owner.auth,
        ),
      ).toEqual([]);
      // Without a live match the owner is back to the fuzzed point.
      expect(
        foundReportSchema.parse(
          (await getReport(report.id, owner.auth).expect(200)).body,
        ).approximate,
      ).toBe(true);
      expect(
        foundReportSchema.parse(
          (await getReport(report.id, finder.auth).expect(200)).body,
        ).matchesCount,
      ).toBe(0);

      // Re-scoring keeps the dismissal.
      await app.get(MatchingService).runForFound(report.id);
      expect(
        (await prisma.match.findUniqueOrThrow({ where: { id: matchId } }))
          .dismissedAt,
      ).not.toBeNull();

      // The reporter can restore it (and dismiss it too).
      await http()
        .post(`/v1/matches/${matchId}/restore`)
        .set(stranger.auth)
        .expect(404);
      await http()
        .post(`/v1/matches/${matchId}/restore`)
        .set(finder.auth)
        .expect(204);
      expect(await alertMatchesCount()).toBe(1);
      expect(
        (await listFor(`/v1/alerts/${alert.id}/matches`, owner.auth)).map(
          (m) => m.id,
        ),
      ).toEqual([matchId]);
      await http()
        .post(`/v1/matches/${matchId}/dismiss`)
        .set(finder.auth)
        .expect(204);
      expect(await alertMatchesCount()).toBe(0);
    });

    it('hides a match from both lists and counts once its counterpart is resolved', async () => {
      const listFor = async (url: string, auth: TestUser['auth']) =>
        matchPageSchema.parse(
          (await http().get(url).set(auth).expect(200)).body,
        ).items;
      const alertCount = async (id: string, auth: TestUser['auth']) =>
        alertSchema.parse(
          (await http().get(`/v1/alerts/${id}`).set(auth).expect(200)).body,
        ).matchesCount;
      const reportCount = async (id: string, auth: TestUser['auth']) =>
        foundReportSchema.parse((await getReport(id, auth).expect(200)).body)
          .matchesCount;

      // The reporter closes the report: the owner no longer sees it through the match.
      const spotA = freshSpot();
      const a = await lostDog(spotA);
      const finderA = await registerUser(app);
      const reportA = await createTestFoundReport(app, finderA.auth, {
        location: north(spotA, 700),
      });
      expect(reportA.matches).toHaveLength(1);
      expect(
        await listFor(`/v1/alerts/${a.alert.id}/matches`, a.owner.auth),
      ).toHaveLength(1);
      expect(await alertCount(a.alert.id, a.owner.auth)).toBe(1);
      await http()
        .patch(`/v1/found-reports/${reportA.report.id}`)
        .set(finderA.auth)
        .send({ status: 'CLOSED' })
        .expect(200);
      for (const q of ['', '?includeDismissed=true']) {
        expect(
          await listFor(`/v1/alerts/${a.alert.id}/matches${q}`, a.owner.auth),
        ).toEqual([]);
      }
      expect(await alertCount(a.alert.id, a.owner.auth)).toBe(0);
      await getReport(reportA.report.id, a.owner.auth).expect(404);
      // The row itself is kept.
      expect(
        await prisma.match.count({
          where: { alertId: a.alert.id, dismissedAt: null },
        }),
      ).toBe(1);

      // The owner cancels the alert: the reporter no longer sees it through the match.
      const spotB = freshSpot();
      const b = await lostDog(spotB);
      const finderB = await registerUser(app);
      const reportB = await createTestFoundReport(app, finderB.auth, {
        location: north(spotB, 700),
      });
      const matchesUrl = `/v1/found-reports/${reportB.report.id}/matches`;
      expect(await listFor(matchesUrl, finderB.auth)).toHaveLength(1);
      expect(await reportCount(reportB.report.id, finderB.auth)).toBe(1);
      await http()
        .post(`/v1/alerts/${b.alert.id}/cancel`)
        .set(b.owner.auth)
        .expect(200);
      for (const q of ['', '?includeDismissed=true']) {
        expect(await listFor(`${matchesUrl}${q}`, finderB.auth)).toEqual([]);
      }
      expect(await reportCount(reportB.report.id, finderB.auth)).toBe(0);
    });
  });

  // ---------- read / update ----------

  describe('match lists order', () => {
    it('lists the most likely match first: score DESC, then newest, with a matching cursor', async () => {
      // Far from every other fixture: only the matches inserted below exist.
      const { owner, alert } = await lostDog({
        lat: -20 - Math.random() * 5,
        lng: 60 + Math.random() * 5,
      });
      const scores = [55, 99, 64, 99, 80];
      const ids: { id: string; score: number }[] = [];
      for (const score of scores) {
        const finder = await registerUser(app);
        const { report } = await createTestFoundReport(app, finder.auth);
        const match = await prisma.match.create({
          data: {
            alertId: alert.id,
            foundReportId: report.id,
            strategy: 'rules-v1',
            score,
            reasons: [],
          },
        });
        ids.push({ id: match.id, score });
      }
      // Same score: the newer one first.
      const expected = [...ids]
        .reverse()
        .sort((a, b) => b.score - a.score)
        .map((m) => m.id);

      const walked: string[] = [];
      let cursor: string | null = null;
      do {
        const q: string = cursor ? `&cursor=${cursor}` : '';
        const page = matchPageSchema.parse(
          (
            await http()
              .get(`/v1/alerts/${alert.id}/matches?limit=2${q}`)
              .set(owner.auth)
              .expect(200)
          ).body,
        );
        walked.push(...page.items.map((m) => m.id));
        cursor = page.nextCursor;
      } while (cursor);
      expect(walked).toEqual(expected);
      expect(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/matches?cursor=bm9wZQ`)
            .set(owner.auth)
            .expect(400)
        ).body.code,
      ).toBe('INVALID_CURSOR');
    });
  });

  describe('PATCH /found-reports/:id', () => {
    it('lets the reporter edit the note and resolve the report; others get 404', async () => {
      const spot = freshSpot();
      const finder = await registerUser(app);
      const stranger = await registerUser(app);
      const { report } = await createTestFoundReport(app, finder.auth, {
        location: spot,
      });

      const foreign = await http()
        .patch(`/v1/found-reports/${report.id}`)
        .set(stranger.auth)
        .send({ status: 'REUNITED' })
        .expect(404);
      expect(foreign.body.code).toBe('FOUND_REPORT_NOT_FOUND');
      await http()
        .patch('/v1/found-reports/not-a-uuid')
        .set(finder.auth)
        .send({ note: 'x' })
        .expect(404);
      await http()
        .patch(`/v1/found-reports/${report.id}`)
        .set(finder.auth)
        .send({ status: 'OPEN' })
        .expect(422);

      const edited = foundReportSchema.parse(
        (
          await http()
            .patch(`/v1/found-reports/${report.id}`)
            .set(finder.auth)
            .send({ note: 'Já está no veterinário' })
            .expect(200)
        ).body,
      );
      expect(edited).toMatchObject({
        note: 'Já está no veterinário',
        status: 'OPEN',
      });

      const resolved = foundReportSchema.parse(
        (
          await http()
            .patch(`/v1/found-reports/${report.id}`)
            .set(finder.auth)
            .send({ status: 'REUNITED' })
            .expect(200)
        ).body,
      );
      expect(resolved.status).toBe('REUNITED');
      expect(resolved.resolvedAt).not.toBeNull();

      const again = await http()
        .patch(`/v1/found-reports/${report.id}`)
        .set(finder.auth)
        .send({ note: 'outra' })
        .expect(422);
      expect(again.body.code).toBe('FOUND_REPORT_NOT_OPEN');

      // Resolved reports: only the reporter still sees them, and they no longer match.
      await getReport(report.id, stranger.auth).expect(404);
      await getReport(report.id).expect(404);
      await getReport(report.id, finder.auth).expect(200);
      const { alert } = await lostDog(spot);
      expect(await prisma.match.count({ where: { alertId: alert.id } })).toBe(
        0,
      );
      await getReport(randomUUID(), finder.auth).expect(404);
    });
  });

  describe('lists', () => {
    it('nearby lists OPEN reports around a point with fuzzed points and a cursor', async () => {
      const spot = freshSpot();
      const finder = await registerUser(app);
      const ids: string[] = [];
      for (const metres of [100, 600, 1200]) {
        const { report } = await createTestFoundReport(app, finder.auth, {
          location: north(spot, metres),
          species: 'OTHER',
        });
        ids.push(report.id);
      }
      const { report: farAway } = await createTestFoundReport(
        app,
        finder.auth,
        { location: north(spot, 40_000), species: 'OTHER' },
      );
      const { report: closed } = await createTestFoundReport(app, finder.auth, {
        location: spot,
        species: 'OTHER',
      });
      await http()
        .patch(`/v1/found-reports/${closed.id}`)
        .set(finder.auth)
        .send({ status: 'CLOSED' })
        .expect(200);

      const url = `/v1/found-reports/nearby?lat=${spot.lat}&lng=${spot.lng}&radiusKm=5&limit=2`;
      const first = foundReportPageSchema.parse(
        (await http().get(url).expect(200)).body,
      );
      expect(first.items.map((r) => r.id)).toEqual([ids[2], ids[1]]);
      expect(first.nextCursor).not.toBeNull();
      for (const item of first.items) {
        expect(item.approximate).toBe(true);
        expect(item.distanceKm).toBeGreaterThanOrEqual(0);
      }
      const second = foundReportPageSchema.parse(
        (
          await http()
            .get(`${url}&cursor=${first.nextCursor ?? ''}`)
            .expect(200)
        ).body,
      );
      expect(second.items.map((r) => r.id)).toEqual([ids[0]]);
      expect(second.nextCursor).toBeNull();
      const all = [...first.items, ...second.items].map((r) => r.id);
      expect(all).not.toContain(farAway.id);
      expect(all).not.toContain(closed.id);

      // The reporter sees their own points exactly.
      const mine = foundReportPageSchema.parse(
        (await http().get(url).set(finder.auth).expect(200)).body,
      );
      expect(mine.items[0]).toMatchObject({
        approximate: false,
        location: north(spot, 1200),
        isMine: true,
      });

      // Blocked either way: hidden.
      const blocker = await registerUser(app);
      await http()
        .post(`/v1/users/${finder.user.id}/block`)
        .set(blocker.auth)
        .expect(204);
      const hidden = foundReportPageSchema.parse(
        (await http().get(url).set(blocker.auth).expect(200)).body,
      );
      expect(hidden.items).toEqual([]);

      await http().get('/v1/found-reports/nearby?lat=100&lng=0').expect(422);
    });

    it('GET /me/found-reports lists only the caller’s reports, every status, with a cursor', async () => {
      const finder = await registerUser(app);
      const other = await registerUser(app);
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const { report } = await createTestFoundReport(app, finder.auth, {
          location: freshSpot(),
        });
        ids.push(report.id);
      }
      await createTestFoundReport(app, other.auth, { location: freshSpot() });
      await http()
        .patch(`/v1/found-reports/${ids[0]}`)
        .set(finder.auth)
        .send({ status: 'CLOSED' })
        .expect(200);

      const first = foundReportPageSchema.parse(
        (
          await http()
            .get('/v1/me/found-reports?limit=2')
            .set(finder.auth)
            .expect(200)
        ).body,
      );
      expect(first.items.map((r) => r.id)).toEqual([ids[2], ids[1]]);
      expect(first.items.every((r) => r.isMine && !r.approximate)).toBe(true);
      const second = foundReportPageSchema.parse(
        (
          await http()
            .get(`/v1/me/found-reports?limit=2&cursor=${first.nextCursor}`)
            .set(finder.auth)
            .expect(200)
        ).body,
      );
      expect(second.items.map((r) => [r.id, r.status])).toEqual([
        [ids[0], 'CLOSED'],
      ]);
      await http().get('/v1/me/found-reports').expect(401);
    });
  });

  // ---------- moderation ----------

  describe('reports (moderation)', () => {
    it('reports a found report: the reporter of the find is the responsible user', async () => {
      const finder = await registerUser(app);
      const reporter = await registerUser(app);
      const admin = await registerUser(app);
      await makeAdmin(app, admin.user.id);
      const { report } = await createTestFoundReport(app, finder.auth, {
        location: freshSpot(),
        note: 'Cão preto sem coleira',
      });

      const created = await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({
          targetType: 'FOUND_REPORT',
          targetId: report.id,
          reason: 'SCAM',
        })
        .expect(201);
      const dto = reportSchema.parse(
        (
          await http()
            .get(`/v1/admin/reports/${created.body.id}`)
            .set(admin.auth)
            .expect(200)
        ).body,
      );
      expect(dto.target?.excerpt).toBe('DOG — Cão preto sem coleira');
      expect(dto.target?.user?.id).toBe(finder.user.id);

      await http()
        .post('/v1/reports')
        .set(finder.auth)
        .send({
          targetType: 'FOUND_REPORT',
          targetId: report.id,
          reason: 'SPAM',
        })
        .expect(422);
      await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({
          targetType: 'FOUND_REPORT',
          targetId: randomUUID(),
          reason: 'SPAM',
        })
        .expect(404);
    });
  });

  // ---------- geo repository ----------

  describe('MatchingGeoRepository', () => {
    it('candidatesForFound: ACTIVE, same species, within 30 km and the date window', async () => {
      const geo = app.get(MatchingGeoRepository);
      const spot = freshSpot();
      const { alert: dogAlert } = await lostDog(
        north(spot, 10_000),
        { lastSeenAt: minutesAgo(60 * 24 * 3) },
        { name: 'Cão perto' },
      );
      const { alert: catAlert } = await lostDog(spot, {}, { species: 'CAT' });
      const { alert: farAlert } = await lostDog(north(spot, 40_000));

      const rows = await geo.candidatesForFound({
        species: 'DOG',
        point: spot,
        foundAt: new Date(),
      });
      const ids = rows.map((r) => r.alertId);
      expect(ids).toContain(dogAlert.id);
      expect(ids).not.toContain(catAlert.id);
      expect(ids).not.toContain(farAlert.id);
      const hit = rows.find((r) => r.alertId === dogAlert.id)!;
      expect(hit).toMatchObject({
        ownerId: dogAlert.owner.id,
        animalName: 'Cão perto',
        species: 'DOG',
        size: 'MEDIUM',
        colors: ['BLACK', 'WHITE'],
        sex: 'MALE',
      });
      expect(
        Math.abs(hit.lastSeenLocation.lat - north(spot, 10_000).lat),
      ).toBeLessThan(1e-6);
      expect(hit.lastSeenAt).toBeInstanceOf(Date);

      // Found 70 days after the last sighting → outside the window.
      const late = await geo.candidatesForFound({
        species: 'DOG',
        point: spot,
        foundAt: new Date(Date.now() + 70 * 86_400_000),
      });
      expect(late.map((r) => r.alertId)).not.toContain(dogAlert.id);
    });

    it('candidatesForAlert: OPEN, same species, within 30 km and the date window', async () => {
      const geo = app.get(MatchingGeoRepository);
      const spot = freshSpot();
      const finder = await registerUser(app);
      const near = await createTestFoundReport(app, finder.auth, {
        location: north(spot, 5000),
        foundAt: minutesAgo(60),
        colors: ['GREY'],
      });
      const cat = await createTestFoundReport(app, finder.auth, {
        location: spot,
        species: 'CAT',
      });
      const far = await createTestFoundReport(app, finder.auth, {
        location: north(spot, 40_000),
      });
      const closed = await createTestFoundReport(app, finder.auth, {
        location: spot,
      });
      await http()
        .patch(`/v1/found-reports/${closed.report.id}`)
        .set(finder.auth)
        .send({ status: 'CLOSED' })
        .expect(200);

      const rows = await geo.candidatesForAlert({
        species: 'DOG',
        point: spot,
        lastSeenAt: new Date(Date.now() - 2 * 3_600_000),
      });
      const ids = rows.map((r) => r.foundReportId);
      expect(ids).toContain(near.report.id);
      for (const excluded of [cat, far, closed])
        expect(ids).not.toContain(excluded.report.id);
      expect(
        rows.find((r) => r.foundReportId === near.report.id),
      ).toMatchObject({
        reporterId: finder.user.id,
        species: 'DOG',
        size: 'MEDIUM',
        colors: ['GREY'],
        sex: 'MALE',
        location: north(spot, 5000),
      });

      // Last seen 61 days before the find → outside the window.
      const old = await geo.candidatesForAlert({
        species: 'DOG',
        point: spot,
        lastSeenAt: new Date(Date.now() - 61 * 86_400_000),
      });
      expect(old.map((r) => r.foundReportId)).not.toContain(near.report.id);
    });
  });
});
