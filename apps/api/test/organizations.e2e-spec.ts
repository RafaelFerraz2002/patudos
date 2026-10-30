import { type INestApplication } from '@nestjs/common';
import {
  adminOrganizationPageSchema,
  adminOrganizationSchema,
  foundReportPageSchema,
  nearbyOrganizationPageSchema,
  type NearbyOrganization,
  type Notification,
  ownOrganizationSchema,
  publicOrganizationPageSchema,
  publicOrganizationSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestFoundReport,
  createTestOrganization,
  makeAdmin,
  offsetSpot,
  organizationBody,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  type TestUser,
} from './helpers.js';

describe('organizations (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await registerUser(app, { displayName: 'Admin Orgs' });
    await makeAdmin(app, admin.user.id);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  const approve = (id: string) =>
    reviewTestOrganization(app, admin.auth, id, { action: 'APPROVE' });
  const reject = (id: string, reason = 'Falta a morada completa.') =>
    reviewTestOrganization(app, admin.auth, id, { action: 'REJECT', reason });

  const inbox = async (user: TestUser): Promise<Notification[]> => {
    await flushBackgroundJobs();
    const res = await http()
      .get('/v1/me/notifications')
      .set(user.auth)
      .expect(200);
    return res.body.items as Notification[];
  };

  const nearby = (
    point: { lat: number; lng: number },
    query: Record<string, string | number> = {},
    auth?: TestUser['auth'],
  ) => {
    const req = http()
      .get('/v1/organizations/nearby')
      .query({ lat: point.lat, lng: point.lng, radiusKm: 5, ...query });
    return auth ? req.set(auth) : req;
  };

  it('request: 201 PENDING, the account becomes ORGANIZATION, a second request is 409', async () => {
    const a = await registerUser(app, { displayName: 'Maria Pessoa' });
    const body = organizationBody({ name: '  Abrigo da Maria  ' });
    const res = await http()
      .post('/v1/me/organization')
      .set(a.auth)
      .send(body)
      .expect(201);
    const org = ownOrganizationSchema.parse(res.body);
    expect(org).toMatchObject({
      name: 'Abrigo da Maria',
      kind: 'SHELTER',
      verificationStatus: 'PENDING',
      verifiedAt: null,
      rejectionReason: null,
      nif: '123456789',
      phone: '+351200000009',
      location: body.location,
      logo: null,
    });
    expect(org.publicSlug).toMatch(/^abrigo-da-maria-[a-z0-9]{6}$/);
    // The app shares the web page without knowing the web host (like Alert.shareUrl).
    expect(org.shareUrl).toBe(`http://localhost:3001/o/${org.publicSlug}`);
    expect(org.openingHours).toBe('Seg–Sex 10h–18h\nSáb 10h–13h');

    const me = await http().get('/v1/me').set(a.auth).expect(200);
    expect(me.body).toMatchObject({
      accountType: 'ORGANIZATION',
      displayName: 'Maria Pessoa',
      org: null,
    });
    const mine = await http()
      .get('/v1/me/organization')
      .set(a.auth)
      .expect(200);
    expect(mine.body).toEqual(org);

    const again = await http()
      .post('/v1/me/organization')
      .set(a.auth)
      .send(organizationBody())
      .expect(409);
    expect(again.body.code).toBe('ORG_ALREADY_EXISTS');
  });

  it('validates the request (422)', async () => {
    const a = await registerUser(app);
    const cases: [string, Record<string, unknown>][] = [
      ['website', { website: 'javascript:alert(1)' }],
      ['nif', { nif: '123456788' }],
      ['location.lat', { location: { lat: 91, lng: 0 } }],
      ['name', { name: 'A' }],
      ['phone', { phone: 'ligue-me' }],
      ['contactEmail', { contactEmail: 'not-an-email' }],
      ['kind', { kind: 'ZOO' }],
    ];
    for (const [field, override] of cases) {
      const res = await http()
        .post('/v1/me/organization')
        .set(a.auth)
        .send(organizationBody(override))
        .expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(
        (res.body.details as { field: string }[]).map((d) => d.field),
        field,
      ).toContain(field);
    }
    // Nothing was created.
    await http().get('/v1/me/organization').set(a.auth).expect(404);
    const me = await http().get('/v1/me').set(a.auth).expect(200);
    expect(me.body.accountType).toBe('PERSONAL');
  });

  it("refuses someone else's logo (404) and one still processing (422), like the avatar", async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const othersPhoto = await createReadyPhotoRow(app, b.user.id);
    const foreign = await http()
      .post('/v1/me/organization')
      .set(a.auth)
      .send(organizationBody({ logoPhotoId: othersPhoto }))
      .expect(404);
    expect(foreign.body.code).toBe('PHOTO_NOT_FOUND');

    const pending = await prisma.photo.create({
      data: { ownerId: a.user.id, contentType: 'image/jpeg' },
    });
    const notReady = await http()
      .post('/v1/me/organization')
      .set(a.auth)
      .send(organizationBody({ logoPhotoId: pending.id }))
      .expect(422);
    expect(notReady.body.code).toBe('PHOTO_NOT_READY');

    const mine = await createReadyPhotoRow(app, a.user.id);
    const org = await createTestOrganization(app, a.auth, {
      logoPhotoId: mine,
    });
    expect(org.logo?.id).toBe(mine);
    // The same rules on PATCH.
    const patch = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ logoPhotoId: othersPhoto })
      .expect(404);
    expect(patch.body.code).toBe('PHOTO_NOT_FOUND');
  });

  it("foreign access: /me/organization is always the caller's; admin routes need ADMIN; an admin never reviews their own", async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const org = await createTestOrganization(app, a.auth);

    for (const req of [
      http().get('/v1/me/organization').set(b.auth),
      http().patch('/v1/me/organization').set(b.auth).send({ name: 'Roubado' }),
      http().delete('/v1/me/organization').set(b.auth),
    ]) {
      const res = await req.expect(404);
      expect(res.body.code).toBe('ORG_NOT_FOUND');
    }
    const intact = await http()
      .get('/v1/me/organization')
      .set(a.auth)
      .expect(200);
    expect(intact.body).toMatchObject({ id: org.id, name: org.name });

    await http().get('/v1/admin/organizations').set(b.auth).expect(403);
    await http()
      .get(`/v1/admin/organizations/${org.id}`)
      .set(b.auth)
      .expect(403);
    const forbidden = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(b.auth)
      .send({ action: 'APPROVE' })
      .expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
    await http().get('/v1/admin/organizations').expect(401);

    // An admin with an organization of their own cannot approve it.
    const otherAdmin = await registerUser(app);
    await makeAdmin(app, otherAdmin.user.id);
    const own = await createTestOrganization(app, otherAdmin.auth);
    const self = await http()
      .patch(`/v1/admin/organizations/${own.id}`)
      .set(otherAdmin.auth)
      .send({ action: 'APPROVE', expectedUpdatedAt: new Date().toISOString() })
      .expect(403);
    expect(self.body.code).toBe('FORBIDDEN');
    expect(
      (
        await prisma.organization.findUniqueOrThrow({
          where: { id: own.id },
        })
      ).verificationStatus,
    ).toBe('PENDING');
  });

  it('before VERIFIED it behaves like a personal account: no profile, page or nearby', async () => {
    const a = await registerUser(app);
    const spot = remoteSpot();
    const org = await createTestOrganization(app, a.auth, { location: spot });

    for (const path of [
      `/v1/organizations/${org.publicSlug}`,
      `/v1/organizations/${org.publicSlug}/found-reports`,
      `/v1/public/organizations/${org.publicSlug}`,
    ]) {
      const res = await http().get(path).expect(404);
      expect(res.body.code).toBe('ORG_NOT_FOUND');
    }
    const near = await nearby(spot).expect(200);
    expect(near.body.items).toEqual([]);
  });

  it('approve → VERIFIED, ORG_VERIFICATION in the inbox, public profile, web page and nearby', async () => {
    const a = await registerUser(app, { displayName: 'Rui Pessoa' });
    const spot = remoteSpot();
    const org = await createTestOrganization(app, a.auth, { location: spot });

    const queue = await http()
      .get('/v1/admin/organizations')
      .set(admin.auth)
      .query({ limit: 50 })
      .expect(200);
    const page = adminOrganizationPageSchema.parse(queue.body);
    const queued = page.items.find((i) => i.id === org.id);
    expect(queued?.requester).toMatchObject({
      id: a.user.id,
      displayName: 'Rui Pessoa',
      email: a.email,
      status: 'ACTIVE',
    });
    expect(queued?.nif).toBe('123456789');

    const approved = adminOrganizationSchema.parse(await approve(org.id));
    expect(approved.verificationStatus).toBe('VERIFIED');
    expect(approved.verifiedAt).not.toBeNull();
    const row = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
    });
    expect(row.verifiedById).toBe(admin.user.id);

    const [note] = (await inbox(a)).filter(
      (n) => n.type === 'ORG_VERIFICATION',
    );
    expect(note?.payload).toEqual({
      organizationId: org.id,
      name: org.name,
      status: 'VERIFIED',
      reason: null,
      revoked: false,
    });

    const profile = await http()
      .get(`/v1/organizations/${org.publicSlug}`)
      .expect(200);
    expect(publicOrganizationSchema.strict().parse(profile.body)).toMatchObject(
      { id: org.id, name: org.name, location: spot, phone: '+351200000009' },
    );

    const web = await http()
      .get(`/v1/public/organizations/${org.publicSlug}`)
      .expect(200);
    expect(web.headers['cache-control']).toBe('public, max-age=60');
    expect(publicOrganizationPageSchema.parse(web.body)).toMatchObject({
      organization: { id: org.id },
      foundReports: [],
    });

    const near = await nearby(spot).expect(200);
    const hits = nearbyOrganizationPageSchema.parse(near.body).items;
    expect(hits.map((h) => h.id)).toEqual([org.id]);
    expect(hits[0]?.distanceKm).toBe(0);

    // Queue filters by status.
    const verified = await http()
      .get('/v1/admin/organizations')
      .set(admin.auth)
      .query({ status: 'VERIFIED', limit: 50 })
      .expect(200);
    expect(
      (verified.body.items as { id: string }[]).some((i) => i.id === org.id),
    ).toBe(true);
    const pending = await http()
      .get('/v1/admin/organizations')
      .set(admin.auth)
      .query({ limit: 50 })
      .expect(200);
    expect(
      (pending.body.items as { id: string }[]).some((i) => i.id === org.id),
    ).toBe(false);
  });

  it('approve is bound to the version the admin saw: an owner edit in between → 409 ORG_CHANGED', async () => {
    const a = await registerUser(app);
    const org = await createTestOrganization(app, a.auth, {
      name: 'Abrigo Lido Pelo Admin',
    });
    const seen = await http()
      .get(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .expect(200);
    expect(adminOrganizationSchema.parse(seen.body).updatedAt).toBeTruthy();

    // Approving without naming a version is refused.
    const noVersion = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'APPROVE' })
      .expect(422);
    expect(noVersion.body.code).toBe('VALIDATION_ERROR');

    await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ name: 'Canil Municipal Trocado' })
      .expect(200);
    const stale = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'APPROVE', expectedUpdatedAt: seen.body.updatedAt })
      .expect(409);
    expect(stale.body.code).toBe('ORG_CHANGED');
    const row = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
    });
    expect(row.verificationStatus).toBe('PENDING');

    // A location-only edit changes the version too.
    const seen2 = await http()
      .get(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .expect(200);
    await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ location: offsetSpot(org.location, 500) })
      .expect(200);
    await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'APPROVE', expectedUpdatedAt: seen2.body.updatedAt })
      .expect(409);

    // Rejecting is never blocked by an edit (it only removes trust).
    await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'REJECT', reason: 'Mudou o nome durante a análise.' })
      .expect(200);
  });

  it('reject needs a reason; rejected → edit resubmits; approve twice 409; revoke hides it', async () => {
    const a = await registerUser(app);
    const org = await createTestOrganization(app, a.auth);

    const noReason = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'REJECT' })
      .expect(422);
    expect(noReason.body.code).toBe('VALIDATION_ERROR');
    await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'REJECT', reason: 'curto' })
      .expect(422);

    const rejected = await reject(org.id, 'Falta o NIF da associação.');
    expect(rejected).toMatchObject({
      verificationStatus: 'REJECTED',
      rejectionReason: 'Falta o NIF da associação.',
    });
    const notes = (await inbox(a)).filter((n) => n.type === 'ORG_VERIFICATION');
    expect(notes[0]?.payload).toMatchObject({
      status: 'REJECTED',
      reason: 'Falta o NIF da associação.',
    });
    const rejectAgain = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({ action: 'REJECT', reason: 'Outra vez rejeitado.' })
      .expect(409);
    expect(rejectAgain.body.code).toBe('ORG_INVALID_TRANSITION');

    const before = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
    });
    const resubmitted = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ nif: '500000000' })
      .expect(200);
    expect(resubmitted.body).toMatchObject({
      verificationStatus: 'PENDING',
      rejectionReason: null,
      nif: '500000000',
    });
    expect(
      new Date(resubmitted.body.submittedAt).getTime(),
    ).toBeGreaterThanOrEqual(before.submittedAt.getTime());

    const approved = await approve(org.id);
    const twice = await http()
      .patch(`/v1/admin/organizations/${org.id}`)
      .set(admin.auth)
      .send({
        action: 'APPROVE',
        expectedUpdatedAt: (approved as unknown as { updatedAt: string })
          .updatedAt,
      })
      .expect(409);
    expect(twice.body.code).toBe('ORG_INVALID_TRANSITION');

    const revoked = await reject(org.id, 'Deixou de cumprir as regras.');
    expect(revoked).toMatchObject({
      verificationStatus: 'REJECTED',
      verifiedAt: null,
    });
    await http().get(`/v1/organizations/${org.publicSlug}`).expect(404);
    await http().get(`/v1/public/organizations/${org.publicSlug}`).expect(404);
    const all = (await inbox(a)).filter((n) => n.type === 'ORG_VERIFICATION');
    expect(all).toHaveLength(3);
    expect(all[0]?.payload).toMatchObject({
      status: 'REJECTED',
      revoked: true,
    });
    expect(all[2]?.payload).toMatchObject({ revoked: false });

    await http()
      .get('/v1/admin/organizations/00000000-0000-4000-8000-000000000000')
      .set(admin.auth)
      .expect(404);
  });

  it('editing a VERIFIED organization: contact details keep it verified; a new name sends it back to review; the slug never changes', async () => {
    const a = await registerUser(app);
    const org = await createTestOrganization(app, a.auth);
    await approve(org.id);
    const moved = remoteSpot();

    const contact = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({
        phone: '912 345 678',
        addressText: 'Avenida Nova, 2, Porto',
        location: moved,
        website: null,
        openingHours: 'Todos os dias 9h–20h',
      })
      .expect(200);
    expect(contact.body).toMatchObject({
      verificationStatus: 'VERIFIED',
      phone: '912345678',
      addressText: 'Avenida Nova, 2, Porto',
      location: moved,
      website: null,
    });
    expect(contact.body.verifiedAt).not.toBeNull();

    const sameName = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ name: `  ${org.name} `, kind: 'SHELTER', nif: '123456789' })
      .expect(200);
    expect(sameName.body.verificationStatus).toBe('VERIFIED');

    const renamed = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ name: 'Abrigo Renomeado' })
      .expect(200);
    expect(renamed.body).toMatchObject({
      verificationStatus: 'PENDING',
      verifiedAt: null,
      name: 'Abrigo Renomeado',
      publicSlug: org.publicSlug,
    });
    const row = await prisma.organization.findUniqueOrThrow({
      where: { id: org.id },
    });
    expect(row.verifiedById).toBeNull();
    await http().get(`/v1/organizations/${org.publicSlug}`).expect(404);
    const near = await nearby(moved).expect(200);
    expect(near.body.items).toEqual([]);

    // Required fields cannot be cleared.
    const cleared = await http()
      .patch('/v1/me/organization')
      .set(a.auth)
      .send({ name: null, phone: null })
      .expect(422);
    expect(cleared.body.code).toBe('VALIDATION_ERROR');
    // No notification for going back to review.
    expect(
      (await inbox(a)).filter((n) => n.type === 'ORG_VERIFICATION'),
    ).toHaveLength(1);
  });

  it('nearby: nearest first, a stable cursor without repeats, kind filter, whole-km radius only', async () => {
    const centre = remoteSpot();
    const distancesM = [300, 1200, 2500, 3700, 4400];
    const created: string[] = [];
    for (const [i, metres] of distancesM.entries()) {
      const user = await registerUser(app);
      const org = await createTestOrganization(app, user.auth, {
        location: offsetSpot(centre, metres),
        kind: i % 2 === 0 ? 'VET' : 'SHELTER',
      });
      await approve(org.id);
      created.push(org.id);
    }
    // Far outside the radius.
    const far = await registerUser(app);
    const farOrg = await createTestOrganization(app, far.auth, {
      location: offsetSpot(centre, 9000),
    });
    await approve(farOrg.id);

    const seen: NearbyOrganization[] = [];
    let cursor: string | null = null;
    do {
      const res = await nearby(centre, {
        limit: 2,
        ...(cursor ? { cursor } : {}),
      }).expect(200);
      const page = nearbyOrganizationPageSchema.parse(res.body);
      seen.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen.map((o) => o.id)).toEqual(created);
    expect(seen.map((o) => o.distanceKm)).toEqual([0.3, 1.2, 2.5, 3.7, 4.4]);

    const vets = await nearby(centre, { kind: 'VET' }).expect(200);
    expect((vets.body.items as { id: string }[]).map((o) => o.id)).toEqual([
      created[0],
      created[2],
      created[4],
    ]);

    const decimal = await nearby(centre, { radiusKm: 1.5 }).expect(422);
    expect(decimal.body.code).toBe('VALIDATION_ERROR');
    await nearby(centre, { radiusKm: 51 }).expect(422);
    const badCursor = await nearby(centre, { cursor: 'bm9wZQ' }).expect(400);
    expect(badCursor.body.code).toBe('INVALID_CURSOR');
  });

  it('"Animais recolhidos": OPEN found reports in the app list and, without location, on the web page', async () => {
    const a = await registerUser(app);
    // Filed as a private person (at home), before the organization existed: never "Está em".
    const { report: before } = await createTestFoundReport(app, a.auth);
    const org = await createTestOrganization(app, a.auth);
    await approve(org.id);
    const { report: open } = await createTestFoundReport(app, a.auth);
    // Seen on the street: the organization does not have it.
    const { report: street } = await createTestFoundReport(app, a.auth, {
      custody: 'SEEN_ON_STREET',
    });
    const { report: closed } = await createTestFoundReport(app, a.auth);
    await http()
      .patch(`/v1/found-reports/${closed.id}`)
      .set(a.auth)
      .send({ status: 'CLOSED' })
      .expect(200);

    const list = await http()
      .get(`/v1/organizations/${org.publicSlug}/found-reports`)
      .expect(200);
    const page = foundReportPageSchema.parse(list.body);
    expect(page.items.map((r) => r.id)).toEqual([open.id]);
    expect(page.items[0]?.approximate).toBe(true);
    expect(page.items[0]?.heldAt?.publicSlug).toBe(org.publicSlug);
    const heldOf = async (id: string) =>
      (await http().get(`/v1/found-reports/${id}`).set(a.auth).expect(200)).body
        .heldAt as unknown;
    expect(await heldOf(before.id)).toBeNull();
    expect(await heldOf(street.id)).toBeNull();

    const web = await http()
      .get(`/v1/public/organizations/${org.publicSlug}`)
      .expect(200);
    const body = publicOrganizationPageSchema.strict().parse(web.body);
    expect(body.foundReports.map((r) => r.id)).toEqual([open.id]);
    expect(Object.keys(web.body.foundReports[0]).sort()).toEqual(
      [
        'colors',
        'custody',
        'foundAt',
        'id',
        'note',
        'photos',
        'sex',
        'size',
        'species',
      ].sort(),
    );
  });

  it('"Denunciar" on the profile: a USER report may name the organization id (its user id stays private)', async () => {
    const a = await registerUser(app, { displayName: 'Conta Pessoal Org' });
    const org = await createTestOrganization(app, a.auth);
    const reporter = await registerUser(app);
    const report = (targetId: string) =>
      http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({ targetType: 'USER', targetId, reason: 'SCAM' });

    // Not public yet: there is no profile to report from.
    await report(org.id).expect(404);
    await approve(org.id);
    const created = await report(org.id).expect(201);
    // Stored against the account, so the queue, "suspend" and the duplicate check just work.
    const row = await prisma.report.findUniqueOrThrow({
      where: { id: created.body.id as string },
    });
    expect(row.targetId).toBe(a.user.id);
    await report(a.user.id).expect(409);
    // The organization itself cannot report its own profile.
    await http()
      .post('/v1/reports')
      .set(a.auth)
      .send({ targetType: 'USER', targetId: org.id, reason: 'SCAM' })
      .expect(422);
  });

  it('DELETE /me/organization: the account is PERSONAL again, the row and the logo are gone', async () => {
    const a = await registerUser(app);
    const logo = await createReadyPhotoRow(app, a.user.id);
    const org = await createTestOrganization(app, a.auth, {
      logoPhotoId: logo,
    });
    await approve(org.id);

    await http().delete('/v1/me/organization').set(a.auth).expect(204);
    expect(
      await prisma.organization.findUnique({ where: { id: org.id } }),
    ).toBeNull();
    expect(await prisma.photo.findUnique({ where: { id: logo } })).toBeNull();
    const me = await http().get('/v1/me').set(a.auth).expect(200);
    expect(me.body).toMatchObject({ accountType: 'PERSONAL', org: null });
    await http().get(`/v1/organizations/${org.publicSlug}`).expect(404);
    await http().delete('/v1/me/organization').set(a.auth).expect(404);

    // A logo that is also the avatar survives (only the link goes).
    const shared = await createReadyPhotoRow(app, a.user.id);
    await http()
      .patch('/v1/me')
      .set(a.auth)
      .send({ avatarPhotoId: shared })
      .expect(200);
    await createTestOrganization(app, a.auth, { logoPhotoId: shared });
    await http().delete('/v1/me/organization').set(a.auth).expect(204);
    expect(
      await prisma.photo.findUnique({ where: { id: shared } }),
    ).not.toBeNull();

    // And it can ask again.
    await createTestOrganization(app, a.auth);
  });
});
