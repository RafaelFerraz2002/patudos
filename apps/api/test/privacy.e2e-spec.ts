import { type INestApplication } from '@nestjs/common';
import {
  addDaysIso,
  type Alert,
  type FoundReport,
  type LatLng,
  lisbonTodayIso,
  mapResponseSchema,
  publicAlertSchema,
  publicQrPageSchema,
  sightingPageSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { haversineM } from '../src/common/geo.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  bboxAround,
  createPublicSighting,
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestConversation,
  createTestFoundReport,
  createTestOrganization,
  createTestPost,
  createTestQrScan,
  createTestSighting,
  makeAdmin,
  minutesAgo,
  offsetSpot,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  sendTestMessage,
  type TestUser,
} from './helpers.js';

const randomSuffix = () => Math.random().toString(36).slice(2, 8);

/** Fuzzed points are 100–300 m away (≥ 150 m for found reports); allow some slack. */
const MIN_FUZZ_M = 95;

/** Fails when the serialized body contains any of `forbidden`. */
function assertNoLeak(label: string, body: unknown, forbidden: string[]) {
  const json = JSON.stringify(body);
  for (const needle of forbidden) {
    expect(json.includes(needle), `${label} leaks ${needle}`).toBe(false);
  }
}

/**
 * Privacy sweep (PLAN §2): builds one world with every kind of private data, then fetches
 * every public / other-user endpoint and checks none of it leaks.
 */
describe('privacy sweep (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  const MICROCHIP = String(
    900_000_000_000_000 + Math.floor(Math.random() * 1e9),
  );
  const OWNER_PHONE = '+351 911 222 333';
  const HAVE_IT_PHONE = '+351 933 444 555';
  /** "Have it" sightings are private to the owner: finders type addresses here. */
  const HAVE_IT_NOTE = 'Está comigo na Rua Secreta 7';

  let spot: LatLng;
  let owner: TestUser;
  let other: TestUser;
  let finder: TestUser;
  let animalId: string;
  /** The collar QR token: a credential for the QR page, owner-only in every body. */
  let qrToken: string;
  let alert: Alert;
  let report: FoundReport;
  let conversationId: string;
  let sightingIds: { signedIn: string; anonymous: string; haveIt: string };
  let forbidden: string[];
  /** The owner's linked Google `sub`: only ever in the owner's own export (decision 245). */
  const GOOGLE_SUB = `google-sub-${Math.random().toString(36).slice(2, 12)}`;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    spot = remoteSpot();

    owner = await registerUser(app, { displayName: 'Dona Privada' });
    await prisma.authIdentity.create({
      data: { userId: owner.user.id, provider: 'GOOGLE', subject: GOOGLE_SUB },
    });
    await http()
      .patch('/v1/me')
      .set(owner.auth)
      .send({ phone: OWNER_PHONE })
      .expect(200);
    const photoId = await createReadyPhotoRow(app, owner.user.id);
    const animal = await createTestAnimal(app, owner.auth, {
      name: 'Segredo',
      microchip: MICROCHIP,
      photoIds: [photoId],
    });
    expect(animal.microchip).toBe(MICROCHIP);
    animalId = animal.id;
    qrToken = animal.qrToken;
    alert = await createTestAlert(app, owner.auth, animalId, {
      lastSeenLocation: spot,
      lastSeenAt: minutesAgo(120),
    });
    await flushBackgroundJobs();

    other = await registerUser(app, { displayName: 'Outro' });
    sightingIds = {
      signedIn: (
        await createTestSighting(app, other.auth, alert.id, {
          location: offsetSpot(spot, 400),
          seenAt: minutesAgo(60),
        })
      ).id,
      anonymous: await createPublicSighting(app, alert.publicSlug, {
        location: offsetSpot(spot, -600),
        seenAt: minutesAgo(40),
      }),
      haveIt: (
        await http()
          .post(`/v1/public/alerts/${alert.publicSlug}/have-it`)
          .send({
            note: HAVE_IT_NOTE,
            contactPhone: HAVE_IT_PHONE,
            location: offsetSpot(spot, 0, 700),
          })
          .expect(201)
      ).body.id,
    };

    // A found report that matches the alert (same traits, 300 m away).
    finder = await registerUser(app, { displayName: 'Achador' });
    ({ report } = await createTestFoundReport(app, finder.auth, {
      location: offsetSpot(spot, 300),
      foundAt: minutesAgo(30),
    }));
    await flushBackgroundJobs();
    expect(
      await prisma.match.count({
        where: { alertId: alert.id, foundReportId: report.id },
      }),
    ).toBe(1);

    conversationId = (
      await createTestConversation(app, other.auth, 'ALERT', alert.id)
    ).id;
    await sendTestMessage(app, other.auth, conversationId, 'Acho que o vi');
    await sendTestMessage(app, owner.auth, conversationId, 'Obrigada!');

    const digits = (phone: string) => phone.replace(/\D/g, '').slice(3);
    forbidden = [
      MICROCHIP,
      owner.email,
      digits(OWNER_PHONE),
      digits(HAVE_IT_PHONE),
      'Rua Secreta',
      // The whole HAVE_IT sighting is owner-only: its id never reaches anyone else.
      sightingIds.haveIt,
      qrToken,
      '"qrToken"',
      '"ipHash"',
      '"clientRequestId"',
      '"snapshot"',
      '"passwordHash"',
      GOOGLE_SUB,
      '"subject"',
    ];
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  const get = async (url: string, viewer?: TestUser) => {
    const req = http().get(url);
    if (viewer) req.set(viewer.auth);
    return (await req.expect(200)).body as unknown;
  };

  /** Exact points, as their entitled viewers see them. */
  async function exactPoints() {
    const own = sightingPageSchema.parse(
      await get(`/v1/alerts/${alert.id}/sightings`, owner),
    );
    const sightings = new Map(own.items.map((s) => [s.id, s.location]));
    const mine = (await get(`/v1/found-reports/${report.id}`, finder)) as {
      location: LatLng;
      approximate: boolean;
    };
    expect(mine.approximate).toBe(false);
    return { sightings, found: mine.location };
  }

  function expectFuzzed(label: string, seen: LatLng, exact: LatLng) {
    const metres = haversineM(seen, exact);
    expect(metres, `${label}: ${metres.toFixed(0)} m`).toBeGreaterThanOrEqual(
      MIN_FUZZ_M,
    );
  }

  it('the owner sees the anonymous sightings with reporter null, and the contact phone', async () => {
    const own = sightingPageSchema.parse(
      await get(`/v1/alerts/${alert.id}/sightings`, owner),
    );
    const byId = new Map(own.items.map((s) => [s.id, s]));
    expect(byId.get(sightingIds.anonymous)).toMatchObject({
      kind: 'SEEN',
      reporter: null,
    });
    expect(byId.get(sightingIds.haveIt)).toMatchObject({
      kind: 'HAVE_IT',
      reporter: null,
      contactPhone: HAVE_IT_PHONE.replace(/\s+/g, ''),
      note: HAVE_IT_NOTE,
    });
    // The owner counts every sighting, HAVE_IT included; everyone else only the SEEN ones.
    const ownAlert = (await get(`/v1/alerts/${alert.id}`, owner)) as Alert;
    expect(ownAlert.sightingsCount).toBe(3);
    const theirAlert = (await get(`/v1/alerts/${alert.id}`, other)) as Alert;
    expect(theirAlert.sightingsCount).toBe(2);
    expect(byId.get(sightingIds.signedIn)?.reporter?.id).toBe(other.user.id);
  });

  it('no public or other-user response leaks private data, and non-owner points are fuzzed', async () => {
    const exact = await exactPoints();
    const near = `lat=${spot.lat}&lng=${spot.lng}&radiusKm=5`;
    const bbox = encodeURIComponent(bboxAround(spot));

    const bodies: [string, unknown][] = [
      ['public alert', await get(`/v1/public/alerts/${alert.publicSlug}`)],
      ['alert as other', await get(`/v1/alerts/${alert.id}`, other)],
      ['alert as anon', await get(`/v1/alerts/${alert.id}`)],
      ['nearby alerts', await get(`/v1/alerts/nearby?${near}`, other)],
      ['nearby alerts anon', await get(`/v1/alerts/nearby?${near}`)],
      [
        'sightings as other',
        await get(`/v1/alerts/${alert.id}/sightings`, other),
      ],
      ['sightings anon', await get(`/v1/alerts/${alert.id}/sightings`)],
      ['found as other', await get(`/v1/found-reports/${report.id}`, other)],
      ['found anon', await get(`/v1/found-reports/${report.id}`)],
      ['nearby found', await get(`/v1/found-reports/nearby?${near}`, other)],
      ['map as other', await get(`/v1/map?bbox=${bbox}`, other)],
      ['map anon', await get(`/v1/map?bbox=${bbox}`)],
      ['animal as other', await get(`/v1/animals/${animalId}`, other)],
      ['animal anon', await get(`/v1/animals/${animalId}`)],
      [
        'matches as finder',
        await get(`/v1/found-reports/${report.id}/matches`, finder),
      ],
      [
        'conversation as other',
        await get(`/v1/conversations/${conversationId}`, other),
      ],
      ['conversations as other', await get('/v1/conversations', other)],
      [
        'messages as other',
        await get(`/v1/conversations/${conversationId}/messages`, other),
      ],
    ];
    for (const [label, body] of bodies) assertNoLeak(label, body, forbidden);
    // The Google `sub` is not even in the owner's own profile (only in the export).
    assertNoLeak('own profile', await get('/v1/me', owner), [
      GOOGLE_SUB,
      '"subject"',
      '"passwordHash"',
    ]);

    // ---- locations of sightings and found reports seen by non-owners ----
    const checkSightings = (
      label: string,
      items: { id: string; location: LatLng }[],
    ) => {
      expect(items.length, label).toBeGreaterThan(0);
      for (const s of items) {
        expectFuzzed(
          `${label} ${s.id}`,
          s.location,
          exact.sightings.get(s.id)!,
        );
      }
    };
    const publicAlert = publicAlertSchema.parse(bodies[0]![1]);
    // HAVE_IT sightings are owner-only: the two SEEN ones, and they are all that is counted.
    expect(publicAlert.sightings.map((s) => s.id).sort()).toEqual(
      [sightingIds.signedIn, sightingIds.anonymous].sort(),
    );
    expect(publicAlert.sightingsCount).toBe(2);
    checkSightings('public alert', publicAlert.sightings);
    checkSightings(
      'sightings as other',
      sightingPageSchema.parse(bodies[5]![1]).items,
    );
    checkSightings(
      'sightings anon',
      sightingPageSchema.parse(bodies[6]![1]).items,
    );

    for (const [label, body] of [bodies[7]!, bodies[8]!]) {
      expectFuzzed(label, (body as { location: LatLng }).location, exact.found);
    }
    const nearbyFound = (
      bodies[9]![1] as { items: { id: string; location: LatLng }[] }
    ).items;
    expect(nearbyFound.map((f) => f.id)).toContain(report.id);
    for (const f of nearbyFound.filter((x) => x.id === report.id)) {
      expectFuzzed('nearby found', f.location, exact.found);
    }

    for (const [label, body] of [bodies[10]!, bodies[11]!]) {
      const map = mapResponseSchema.parse(body);
      expect(map.items.map((i) => i.type).sort(), label).toEqual([
        'ALERT',
        'FOUND',
        'SIGHTING',
        'SIGHTING',
      ]);
      for (const item of map.items) {
        const point = { lat: item.lat, lng: item.lng };
        if (item.type === 'FOUND')
          expectFuzzed(`${label} found`, point, exact.found);
        if (item.type === 'SIGHTING') {
          expectFuzzed(
            `${label} ${item.id}`,
            point,
            exact.sightings.get(item.id)!,
          );
        }
      }
    }
  });

  it('after the reunion, the post and the FOUND public page leak nothing either', async () => {
    const found = await http()
      .post(`/v1/alerts/${alert.id}/found`)
      .set(owner.auth)
      .send({ createPost: true, caption: 'Voltou a casa!' })
      .expect(200);
    const postId = found.body.reunionPostId as string;
    expect(postId).toBeTruthy();

    const bodies: [string, unknown][] = [
      ['reunion post as other', await get(`/v1/posts/${postId}`, other)],
      ['reunion post anon', await get(`/v1/posts/${postId}`)],
      [
        'found public alert',
        await get(`/v1/public/alerts/${alert.publicSlug}`),
      ],
    ];
    for (const [label, body] of bodies) assertNoLeak(label, body, forbidden);
    expect(publicAlertSchema.parse(bodies[2]![1]).status).toBe('FOUND');
  });
  it('a fake alert owner with a match only gets the exact found point after the finder replies, and loses it on cancel', async () => {
    const where = remoteSpot();
    const finder2 = await registerUser(app, { displayName: 'Achadora' });
    const { report: found } = await createTestFoundReport(app, finder2.auth, {
      location: offsetSpot(where, 300),
      foundAt: minutesAgo(30),
    });
    const mine = (await get(`/v1/found-reports/${found.id}`, finder2)) as {
      location: LatLng;
      approximate: boolean;
    };
    expect(mine.approximate).toBe(false);

    // Anyone can create an alert with the same traits next to the report: it matches.
    const faker = await registerUser(app, { displayName: 'Falso Dono' });
    const fakeAnimal = await createTestAnimal(app, faker.auth, {
      name: 'Isco',
    });
    const fakeAlert = await createTestAlert(app, faker.auth, fakeAnimal.id, {
      lastSeenLocation: where,
      lastSeenAt: minutesAgo(120),
    });
    await flushBackgroundJobs();
    expect(
      await prisma.match.count({
        where: { alertId: fakeAlert.id, foundReportId: found.id },
      }),
    ).toBe(1);

    const fakerView = async () => {
      const dto = (await get(`/v1/found-reports/${found.id}`, faker)) as {
        location: LatLng;
        approximate: boolean;
      };
      const matches = (await get(
        `/v1/alerts/${fakeAlert.id}/matches`,
        faker,
      )) as {
        items: { foundReport: { location: LatLng; approximate: boolean } }[];
      };
      expect(matches.items).toHaveLength(1);
      expect(matches.items[0]!.foundReport.approximate).toBe(dto.approximate);
      return dto;
    };

    // The match alone reveals nothing.
    let seen = await fakerView();
    expect(seen.approximate).toBe(true);
    expectFuzzed('fake owner, no chat', seen.location, mine.location);

    // Writing to the finder is not enough either.
    const conv = await createTestConversation(
      app,
      faker.auth,
      'FOUND_REPORT',
      found.id,
    );
    await sendTestMessage(app, faker.auth, conv.id, 'É o meu!');
    seen = await fakerView();
    expect(seen.approximate).toBe(true);
    expectFuzzed('fake owner, only his message', seen.location, mine.location);

    // The finder chose to reply: now the exact point is shared.
    await sendTestMessage(app, finder2.auth, conv.id, 'Tem alguma foto?');
    seen = await fakerView();
    expect(seen).toMatchObject({ approximate: false, location: mine.location });

    // Cancelling the alert takes it away again.
    await http()
      .post(`/v1/alerts/${fakeAlert.id}/cancel`)
      .set(faker.auth)
      .expect(200);
    seen = (await get(`/v1/found-reports/${found.id}`, faker)) as {
      location: LatLng;
      approximate: boolean;
    };
    expect(seen.approximate).toBe(true);
    expectFuzzed('fake owner, alert cancelled', seen.location, mine.location);
  });
  it('the public QR page shows no token, microchip, phone, finds or IP hashes', async () => {
    const QR_PHONE = '+351 966 777 888';
    await createTestQrScan(app, qrToken, {
      message: 'Está no Largo Secreto 3',
      contactPhone: QR_PHONE,
      location: offsetSpot(spot, 250),
    });
    await createTestQrScan(app, qrToken, { message: 'Outra vez' }, other.auth);
    await flushBackgroundJobs();

    const qrForbidden = [
      ...forbidden.filter((f) => f !== qrToken),
      '966777888',
      'Largo Secreto',
      '"contactPhone"',
      '"scans"',
    ];
    for (const [label, viewer] of [
      ['qr page anon', undefined],
      ['qr page as other', other],
      ['qr page as finder', finder],
    ] as const) {
      const body = publicQrPageSchema.parse(
        await get(`/v1/public/qr/${qrToken}`, viewer),
      );
      // The token only travels in the URL the visitor already has (and its app deep link).
      expect(body.appUrl).toBe(`patudos://q/${qrToken}`);
      const { appUrl: _appUrl, ...rest } = body;
      assertNoLeak(label, rest, [...qrForbidden, qrToken]);
      assertNoLeak(label, body, qrForbidden);
    }

    // The token never shows up where other people read the animal or its alerts.
    const bodies: [string, unknown][] = [
      ['animal as other', await get(`/v1/animals/${animalId}`, other)],
      ['animal anon', await get(`/v1/animals/${animalId}`)],
      ['public alert', await get(`/v1/public/alerts/${alert.publicSlug}`)],
      ['conversations as other', await get('/v1/conversations', other)],
    ];
    for (const [label, body] of bodies)
      assertNoLeak(label, body, [...qrForbidden, qrToken]);
  });

  it('the health booklet never leaves its owner (animal, feeds, map, QR page, public alert, /me)', async () => {
    const HEALTH_TITLE = `Vacina Secreta ${randomSuffix()}`;
    const today = lisbonTodayIso(new Date());
    const NEXT_DUE = addDaysIso(today, 77);
    await http()
      .post(`/v1/animals/${animalId}/health`)
      .set(owner.auth)
      .send({
        type: 'VACCINE',
        date: addDaysIso(today, -3),
        title: HEALTH_TITLE,
        notes: 'Nota de saúde privada',
        nextDueAt: NEXT_DUE,
      })
      .expect(201);
    await http()
      .post(`/v1/animals/${animalId}/health`)
      .set(owner.auth)
      .send({ type: 'WEIGHT', date: today, weightKg: 37.77 })
      .expect(201);
    // A post about the animal, so the feeds have something to show.
    await createTestPost(app, owner.auth, {
      animalIds: [animalId],
      photoIds: [await createReadyPhotoRow(app, owner.user.id)],
      caption: 'Passeio',
      location: spot,
    });
    await http()
      .post(`/v1/animals/${animalId}/follow`)
      .set(other.auth)
      .expect((r) => expect([200, 201, 204]).toContain(r.status));

    const healthForbidden = [
      HEALTH_TITLE,
      'Nota de saúde privada',
      '37.77',
      NEXT_DUE,
      '"healthEntries"',
      '"weightKg"',
      '"nextDueAt"',
      '"seriesKey"',
    ];
    const near = `lat=${spot.lat}&lng=${spot.lng}&radiusKm=5`;
    const bodies: [string, unknown][] = [
      ['animal as owner', await get(`/v1/animals/${animalId}`, owner)],
      ['my animals', await get('/v1/me/animals', owner)],
      ['animal as other', await get(`/v1/animals/${animalId}`, other)],
      ['animal anon', await get(`/v1/animals/${animalId}`)],
      ['animal posts', await get(`/v1/animals/${animalId}/posts`, other)],
      ['following feed', await get('/v1/feed/following', other)],
      ['nearby feed', await get(`/v1/feed/nearby?${near}`, other)],
      [
        'map',
        await get(
          `/v1/map?bbox=${encodeURIComponent(bboxAround(spot))}`,
          other,
        ),
      ],
      ['qr page', await get(`/v1/public/qr/${qrToken}`)],
      ['qr page as other', await get(`/v1/public/qr/${qrToken}`, other)],
      ['public alert', await get(`/v1/public/alerts/${alert.publicSlug}`)],
      ['alert as other', await get(`/v1/alerts/${alert.id}`, other)],
      ['me as other', await get('/v1/me', other)],
      ['notifications as other', await get('/v1/me/notifications', other)],
    ];
    for (const [label, body] of bodies) {
      assertNoLeak(label, body, healthForbidden);
    }
    // Other people's booklet routes are 404, not 403.
    await http()
      .get(`/v1/animals/${animalId}/health`)
      .set(other.auth)
      .expect(404);
  });

  it("an organization's NIF, account email and user id stay out of its public views", async () => {
    const NIF = '501964843';
    const orgSpot = remoteSpot();
    const reviewer = await registerUser(app);
    await makeAdmin(app, reviewer.user.id);
    const orgUser = await registerUser(app, { displayName: 'Pessoa Privada' });
    const org = await createTestOrganization(app, orgUser.auth, {
      nif: NIF,
      location: orgSpot,
      contactEmail: 'publico@example.org',
    });
    await reviewTestOrganization(app, reviewer.auth, org.id);

    const orgAnimal = await createTestAnimal(app, orgUser.auth);
    const orgPhoto = await createReadyPhotoRow(app, orgUser.user.id);
    const post = await createTestPost(app, orgUser.auth, {
      animalIds: [orgAnimal.id],
      photoIds: [orgPhoto],
    });
    const { report: orgFound } = await createTestFoundReport(
      app,
      orgUser.auth,
      { location: offsetSpot(orgSpot, 400) },
    );
    const alertOwner = await registerUser(app);
    const lostAnimal = await createTestAnimal(app, alertOwner.auth);
    const lost = await createTestAlert(app, alertOwner.auth, lostAnimal.id, {
      lastSeenLocation: offsetSpot(orgSpot, 800),
    });
    const conv = await createTestConversation(
      app,
      orgUser.auth,
      'ALERT',
      lost.id,
    );
    await sendTestMessage(app, orgUser.auth, conv.id, 'Podemos ajudar.');

    const always = [NIF, orgUser.email, 'Pessoa Privada', reviewer.user.id];
    const orgOnly = [...always, orgUser.user.id, '"nif"', '"userId"'];
    const near = `lat=${orgSpot.lat}&lng=${orgSpot.lng}&radiusKm=5`;
    const bbox = encodeURIComponent(bboxAround(orgSpot));
    const orgViews: [string, unknown][] = [
      ['org web page', await get(`/v1/public/organizations/${org.publicSlug}`)],
      ['org profile anon', await get(`/v1/organizations/${org.publicSlug}`)],
      [
        'org profile as other',
        await get(`/v1/organizations/${org.publicSlug}`, other),
      ],
      ['org nearby', await get(`/v1/organizations/nearby?${near}`, other)],
      ['map anon', await get(`/v1/map?bbox=${bbox}`)],
      ['map as other', await get(`/v1/map?bbox=${bbox}`, other)],
    ];
    for (const [label, body] of orgViews) assertNoLeak(label, body, orgOnly);

    // Found-animal guidance: the organization as a place, anonymous (web) and signed in (app).
    const placeViews: [string, unknown][] = [
      ['places nearby anon', await get(`/v1/places/nearby?${near}`)],
      ['places nearby as other', await get(`/v1/places/nearby?${near}`, other)],
    ];
    for (const [label, body] of placeViews) {
      expect(JSON.stringify(body), label).toContain(org.id);
      assertNoLeak(label, body, [
        ...orgOnly,
        '"verificationStatus"',
        '"email"',
      ]);
    }

    // Where the organization appears as a person (PublicUser.id is its user id by design).
    const asAuthor: [string, unknown][] = [
      [
        'org found reports',
        await get(`/v1/organizations/${org.publicSlug}/found-reports`, other),
      ],
      ['post', await get(`/v1/posts/${post.id}`, other)],
      ['found report', await get(`/v1/found-reports/${orgFound.id}`, other)],
      ['conversations as owner', await get('/v1/conversations', alertOwner)],
      [
        'conversation as owner',
        await get(`/v1/conversations/${conv.id}`, alertOwner),
      ],
    ];
    for (const [label, body] of asAuthor) assertNoLeak(label, body, always);
  });
});
