import { type INestApplication } from '@nestjs/common';
import {
  type Conversation,
  foundReportSchema,
  type MapItem,
  mapResponseSchema,
  type OwnOrganization,
  type PublicUser,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  bboxAround,
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestConversation,
  createTestFoundReport,
  createTestOrganization,
  createTestPost,
  createTestSighting,
  makeAdmin,
  offsetSpot,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  sendTestMessage,
  type TestUser,
} from './helpers.js';

// POST /reports is throttled per IP; the limit is read when the controller class is defined.
process.env.THROTTLE_REPORT_LIMIT = '100000';

/**
 * How a verified organization shows up across the app: the badge on every PublicUser
 * (decision 69), "Está em" on found reports, the ORG map layer, and how suspension, blocks,
 * the data export and account deletion treat it.
 */
describe('organizations across the app (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await registerUser(app, { displayName: 'Admin Integração' });
    await makeAdmin(app, admin.user.id);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  /** A user with a VERIFIED organization at `location` (remote by default). */
  async function verifiedOrg(
    overrides: Record<string, unknown> = {},
  ): Promise<{ user: TestUser; org: OwnOrganization }> {
    const user = await registerUser(app, { displayName: 'Pessoa da Org' });
    const org = await createTestOrganization(app, user.auth, overrides);
    await reviewTestOrganization(app, admin.auth, org.id);
    return { user, org };
  }

  const map = (
    point: { lat: number; lng: number },
    query: Record<string, string> = {},
    auth?: TestUser['auth'],
  ) => {
    const req = http()
      .get('/v1/map')
      .query({ bbox: bboxAround(point, 0.05), ...query });
    return (auth ? req.set(auth) : req).expect(200);
  };
  const orgPins = (body: unknown): MapItem[] =>
    mapResponseSchema.parse(body).items.filter((i) => i.type === 'ORG');

  const badge = (org: OwnOrganization) => ({
    publicSlug: org.publicSlug,
    kind: org.kind,
    name: org.name,
  });

  it('the badge: personal until VERIFIED, then the organization name and ref everywhere a PublicUser appears', async () => {
    const orgUser = await registerUser(app, { displayName: 'Maria Pessoa' });
    const org = await createTestOrganization(app, orgUser.auth, {
      name: 'Associação Teste Selo',
    });
    const animal = await createTestAnimal(app, orgUser.auth);
    const photo = await createReadyPhotoRow(app, orgUser.user.id);
    const post = await createTestPost(app, orgUser.auth, {
      animalIds: [animal.id],
      photoIds: [photo],
      caption: 'Olá',
    });
    const author = async (): Promise<PublicUser> =>
      (await http().get(`/v1/posts/${post.id}`).expect(200)).body.author;

    // PENDING: exactly like a personal account.
    expect(await author()).toMatchObject({
      displayName: 'Maria Pessoa',
      org: null,
    });

    await reviewTestOrganization(app, admin.auth, org.id);
    expect(await author()).toMatchObject({
      id: orgUser.user.id,
      displayName: 'Associação Teste Selo',
      org: badge(org),
    });
    // GET /me keeps the personal name.
    const me = await http().get('/v1/me').set(orgUser.auth).expect(200);
    expect(me.body).toMatchObject({
      displayName: 'Maria Pessoa',
      org: badge(org),
      accountType: 'ORGANIZATION',
    });

    // Comment.
    const comment = await http()
      .post(`/v1/posts/${post.id}/comments`)
      .set(orgUser.auth)
      .send({ body: 'Obrigado a todos!' })
      .expect(201);
    expect(comment.body.author.org).toEqual(badge(org));

    // Found report reporter.
    const { report } = await createTestFoundReport(app, orgUser.auth);
    expect(report.reporter.org).toEqual(badge(org));

    // Sighting reporter, as listed to the alert owner.
    const owner = await registerUser(app);
    const ownerAnimal = await createTestAnimal(app, owner.auth);
    const alert = await createTestAlert(app, owner.auth, ownerAnimal.id);
    await createTestSighting(app, orgUser.auth, alert.id);
    const sightings = await http()
      .get(`/v1/alerts/${alert.id}/sightings`)
      .set(owner.auth)
      .expect(200);
    expect(sightings.body.items[0].reporter).toMatchObject({
      displayName: 'Associação Teste Selo',
      org: badge(org),
    });

    // Chat counterpart (and the MESSAGE notification uses the public name).
    const conv = await createTestConversation(
      app,
      orgUser.auth,
      'ALERT',
      alert.id,
    );
    await sendTestMessage(app, orgUser.auth, conv.id, 'Temos um cão parecido.');
    const convs = await http()
      .get('/v1/conversations')
      .set(owner.auth)
      .expect(200);
    const seen = (convs.body.items as Conversation[]).find(
      (c) => c.id === conv.id,
    );
    expect(seen?.other).toMatchObject({
      id: orgUser.user.id,
      displayName: 'Associação Teste Selo',
      org: badge(org),
    });
    await flushBackgroundJobs();
    const inbox = await http()
      .get('/v1/me/notifications')
      .set(owner.auth)
      .expect(200);
    const message = (
      inbox.body.items as { type: string; payload: Record<string, unknown> }[]
    ).find((n) => n.type === 'MESSAGE');
    expect(message?.payload.fromName).toBe('Associação Teste Selo');
  });

  it('heldAt: "Está em" only for WITH_ME from a verified organization; third parties still get the public point', async () => {
    const { user, org } = await verifiedOrg();
    const exact = remoteSpot();
    const { report: withMe } = await createTestFoundReport(app, user.auth, {
      custody: 'WITH_ME',
      location: exact,
    });
    expect(foundReportSchema.parse(withMe).heldAt).toEqual(badge(org));
    const { report: street } = await createTestFoundReport(app, user.auth, {
      custody: 'SEEN_ON_STREET',
    });
    expect(street.heldAt).toBeNull();

    const stranger = await registerUser(app);
    const seen = await http()
      .get(`/v1/found-reports/${withMe.id}`)
      .set(stranger.auth)
      .expect(200);
    expect(seen.body.heldAt).toEqual(badge(org));
    expect(seen.body.approximate).toBe(true);
    expect(seen.body.location).not.toEqual(exact);

    // A PENDING organization is not "Está em" anything.
    const pendingUser = await registerUser(app);
    await createTestOrganization(app, pendingUser.auth);
    const { report: pending } = await createTestFoundReport(
      app,
      pendingUser.auth,
      { custody: 'WITH_ME' },
    );
    expect(pending.heldAt).toBeNull();
  });

  it('the ORG map layer: exact point, by default and with a species filter, never for PENDING ones', async () => {
    const spot = remoteSpot();
    const logo = await registerUser(app);
    const logoPhoto = await createReadyPhotoRow(app, logo.user.id);
    const org = await createTestOrganization(app, logo.auth, {
      location: spot,
      kind: 'VET',
      logoPhotoId: logoPhoto,
    });
    const pendingUser = await registerUser(app);
    await createTestOrganization(app, pendingUser.auth, {
      location: offsetSpot(spot, 200),
    });

    expect(orgPins((await map(spot)).body)).toEqual([]);
    await reviewTestOrganization(app, admin.auth, org.id);

    const queries: Record<string, string>[] = [
      {},
      { types: 'ORG' },
      { types: 'ALERT,ORG', species: 'CAT' },
    ];
    for (const query of queries) {
      const pins = orgPins((await map(spot, query)).body);
      expect(pins).toHaveLength(1);
      expect(pins[0]).toMatchObject({
        id: org.id,
        lat: spot.lat,
        lng: spot.lng,
        species: null,
        title: org.name,
        alertId: null,
        orgKind: 'VET',
        slug: org.publicSlug,
      });
      expect(pins[0]?.thumb).not.toBeNull();
    }
    expect(orgPins((await map(spot, { types: 'ALERT' })).body)).toEqual([]);
    // `since` does not apply to organizations.
    expect(
      orgPins(
        (
          await map(spot, {
            since: new Date(Date.now() + 60_000).toISOString(),
          })
        ).body,
      ),
    ).toHaveLength(1);
  });

  it('suspending the user hides the profile, the web page, the pin, nearby and the badge', async () => {
    const spot = remoteSpot();
    const { user, org } = await verifiedOrg({ location: spot });
    const other = await registerUser(app);
    const otherAnimal = await createTestAnimal(app, other.auth);
    const alert = await createTestAlert(app, other.auth, otherAnimal.id, {
      lastSeenLocation: remoteSpot(),
    });
    const conv = await createTestConversation(
      app,
      user.auth,
      'ALERT',
      alert.id,
    );
    await sendTestMessage(app, user.auth, conv.id, 'Olá');

    const reported = await http()
      .post('/v1/reports')
      .set(other.auth)
      .send({ targetType: 'USER', targetId: user.user.id, reason: 'SCAM' })
      .expect(201);
    await http()
      .patch(`/v1/admin/reports/${reported.body.id}`)
      .set(admin.auth)
      .send({ action: 'SUSPEND_USER' })
      .expect(200);

    await http().get(`/v1/organizations/${org.publicSlug}`).expect(404);
    await http().get(`/v1/public/organizations/${org.publicSlug}`).expect(404);
    expect(orgPins((await map(spot)).body)).toEqual([]);
    const near = await http()
      .get('/v1/organizations/nearby')
      .query({ lat: spot.lat, lng: spot.lng, radiusKm: 2 })
      .expect(200);
    expect(near.body.items).toEqual([]);
    const seen = await http()
      .get(`/v1/conversations/${conv.id}`)
      .set(other.auth)
      .expect(200);
    expect(seen.body.other).toMatchObject({
      suspended: true,
      org: null,
      displayName: 'Pessoa da Org',
    });
    // The row itself is untouched (it comes back if the suspension is lifted).
    expect(
      (await prisma.organization.findUniqueOrThrow({ where: { id: org.id } }))
        .verificationStatus,
    ).toBe('VERIFIED');
  });

  it('blocks: blocked either way → 404 profile, no pin and not in nearby with a session; anonymous still sees it', async () => {
    const spot = remoteSpot();
    const { user, org } = await verifiedOrg({ location: spot });
    const blocker = await registerUser(app);
    const blocked = await registerUser(app);
    await http()
      .post(`/v1/users/${user.user.id}/block`)
      .set(blocker.auth)
      .expect((r) => expect([200, 201, 204]).toContain(r.status));
    await http()
      .post(`/v1/users/${blocked.user.id}/block`)
      .set(user.auth)
      .expect((r) => expect([200, 201, 204]).toContain(r.status));

    for (const viewer of [blocker, blocked]) {
      const res = await http()
        .get(`/v1/organizations/${org.publicSlug}`)
        .set(viewer.auth)
        .expect(404);
      expect(res.body.code).toBe('ORG_NOT_FOUND');
      await http()
        .get(`/v1/organizations/${org.publicSlug}/found-reports`)
        .set(viewer.auth)
        .expect(404);
      expect(orgPins((await map(spot, {}, viewer.auth)).body)).toEqual([]);
      const near = await http()
        .get('/v1/organizations/nearby')
        .set(viewer.auth)
        .query({ lat: spot.lat, lng: spot.lng, radiusKm: 2 })
        .expect(200);
      expect(near.body.items).toEqual([]);
    }

    await http().get(`/v1/organizations/${org.publicSlug}`).expect(200);
    await http().get(`/v1/public/organizations/${org.publicSlug}`).expect(200);
    expect(orgPins((await map(spot)).body)).toHaveLength(1);
  });

  it('GDPR: the export has the organization (NIF, no reviewer); deleting the account deletes it and its logo', async () => {
    const user = await registerUser(app);
    const logo = await createReadyPhotoRow(app, user.user.id);
    const spot = remoteSpot();
    const org = await createTestOrganization(app, user.auth, {
      logoPhotoId: logo,
      location: spot,
    });
    await reviewTestOrganization(app, admin.auth, org.id);

    const exported = await http()
      .get('/v1/me/export')
      .set(user.auth)
      .expect(200);
    expect(exported.body.user.accountType).toBe('ORGANIZATION');
    expect(exported.body.organization).toMatchObject({
      id: org.id,
      name: org.name,
      nif: '123456789',
      location: spot,
      verificationStatus: 'VERIFIED',
      rejectionReason: null,
      logoPhotoId: logo,
    });
    expect(exported.body.organization.submittedAt).toBeTruthy();
    expect(exported.body.organization.verifiedAt).toBeTruthy();
    expect(exported.body.organization).not.toHaveProperty('verifiedById');
    expect(JSON.stringify(exported.body)).not.toContain(admin.user.id);

    await http()
      .delete('/v1/me')
      .set(user.auth)
      .send({ password: user.password })
      .expect(204);
    expect(
      await prisma.organization.findUnique({ where: { id: org.id } }),
    ).toBeNull();
    expect(await prisma.photo.findUnique({ where: { id: logo } })).toBeNull();
  });

  it('an admin who verified organizations deletes their account: the organizations stay VERIFIED, reviewer unset', async () => {
    const reviewer = await registerUser(app);
    await makeAdmin(app, reviewer.user.id);
    const user = await registerUser(app);
    const org = await createTestOrganization(app, user.auth);
    await reviewTestOrganization(app, reviewer.auth, org.id);
    expect(
      (await prisma.organization.findUniqueOrThrow({ where: { id: org.id } }))
        .verifiedById,
    ).toBe(reviewer.user.id);

    await http()
      .delete('/v1/me')
      .set(reviewer.auth)
      .send({ password: reviewer.password })
      .expect(204);
    const row = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
    });
    expect(row.verifiedById).toBeNull();
    expect(row.verificationStatus).toBe('VERIFIED');
    await http().get(`/v1/organizations/${org.publicSlug}`).expect(200);
  });
});
