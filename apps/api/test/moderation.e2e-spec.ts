import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  conversationSchema,
  type CreateReportBody,
  type Report,
  reportPageSchema,
  reportSchema,
} from '@patudos/shared';
import request from 'supertest';
import { type PrismaService } from '../src/prisma/prisma.service.js';
import {
  type TestUser,
  createTestAlert,
  createTestAnimal,
  createTestConversation,
  createTestFoundReport,
  createTestSighting,
  makeAdmin,
  minutesAgo,
  offsetSpot,
  registerUser,
  remoteSpot,
} from './helpers.js';

// POST /reports is throttled per IP (10/min by default) and this suite files far more than that
// from 127.0.0.1. The limit is read when the controller class is defined, so it has to be set
// before the app is imported — hence the dynamic imports in beforeAll (see e2e-env.ts for the
// equivalent THROTTLE_AUTH_LIMIT override).
process.env.THROTTLE_REPORT_LIMIT = '100000';

type Auth = TestUser['auth'];
type ReportStatus = Report['status'];

describe('reports & admin moderation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const [{ createTestApp }, { PrismaService }] = await Promise.all([
      import('./create-app.js'),
      import('../src/prisma/prisma.service.js'),
    ]);
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await registerUser(app, { displayName: 'Moderator' });
    await makeAdmin(app, admin.user.id);
  });
  afterAll(async () => {
    await app.close();
  });

  // ---------- private helpers (posts/comments go straight to the DB: the posts API is built elsewhere) ----------

  async function createPost(
    authorId: string,
    animalId?: string,
    caption = 'Passeio na Foz',
  ) {
    const post = await prisma.post.create({
      data: {
        authorId,
        caption,
        ...(animalId ? { animals: { create: [{ animalId }] } } : {}),
      },
    });
    if (animalId) {
      await prisma.animal.update({
        where: { id: animalId },
        data: { postsCount: { increment: 1 } },
      });
    }
    return post;
  }

  async function createComment(
    postId: string,
    authorId: string,
    body = 'Que fofo!',
  ) {
    const comment = await prisma.comment.create({
      data: { postId, authorId, body },
    });
    await prisma.post.update({
      where: { id: postId },
      data: { commentsCount: { increment: 1 } },
    });
    return comment;
  }

  /** Files a report and returns the response body ({ id, status } on 201, the error otherwise). */
  async function report(
    auth: Auth,
    body: Record<string, unknown>,
    status = 201,
  ) {
    const res = await http()
      .post('/v1/reports')
      .set(auth)
      .send(body)
      .expect(status);
    return res.body as { id: string; status: ReportStatus; code?: string };
  }

  async function getReport(id: string): Promise<Report> {
    const res = await http()
      .get(`/v1/admin/reports/${id}`)
      .set(admin.auth)
      .expect(200);
    return reportSchema.parse(res.body);
  }

  async function resolve(
    id: string,
    body: Record<string, unknown>,
    status = 200,
  ) {
    return http()
      .patch(`/v1/admin/reports/${id}`)
      .set(admin.auth)
      .send(body)
      .expect(status);
  }

  /** Walks the whole queue for a status (the DB is shared, so the total is not ours to assert). */
  async function walk(status: ReportStatus | null, limit: number) {
    const items: Report[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (status) qs.set('status', status);
      if (cursor) qs.set('cursor', cursor);
      const res = await http()
        .get(`/v1/admin/reports?${qs}`)
        .set(admin.auth)
        .expect(200);
      const page = reportPageSchema.parse(res.body);
      expect(page.items.length).toBeLessThanOrEqual(limit);
      items.push(...page.items);
      cursor = page.nextCursor;
      if (++pages > 1000) throw new Error('cursor never ended');
    } while (cursor);
    return items;
  }

  /** A fresh author with an animal, a post tagged with it and a comment on the post. */
  async function scenario() {
    const author = await registerUser(app, { displayName: 'Autor Silva' });
    const reporter = await registerUser(app, { displayName: 'Denunciante' });
    const animal = await createTestAnimal(app, author.auth, { name: 'Faísca' });
    const post = await createPost(author.user.id, animal.id);
    const comment = await createComment(post.id, author.user.id);
    return { author, reporter, animal, post, comment };
  }

  // ---------- POST /reports ----------

  it('reports a post, a comment, a user and an animal once each', async () => {
    const { author, reporter, animal, post, comment } = await scenario();
    const targets: CreateReportBody[] = [
      { targetType: 'POST', targetId: post.id, reason: 'SPAM' },
      { targetType: 'COMMENT', targetId: comment.id, reason: 'ABUSE' },
      {
        targetType: 'USER',
        targetId: author.user.id,
        reason: 'SCAM',
        details: '  pede MB WAY adiantado  ',
      },
      { targetType: 'ANIMAL', targetId: animal.id, reason: 'ANIMAL_WELFARE' },
    ];
    for (const body of targets) {
      const created = await report(reporter.auth, body);
      expect(created.status).toBe('OPEN');
      const row = await prisma.report.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(row).toMatchObject({
        reporterId: reporter.user.id,
        targetType: body.targetType,
        targetId: body.targetId,
        reason: body.reason,
        status: 'OPEN',
        details: body.details ? body.details.trim() : null,
      });
    }

    const dup = await report(
      reporter.auth,
      { targetType: 'POST', targetId: post.id, reason: 'INAPPROPRIATE' },
      409,
    );
    expect(dup.code).toBe('ALREADY_REPORTED');

    const other = await registerUser(app);
    await report(other.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'OTHER',
    });
  });

  it('refuses reporting yourself or your own content', async () => {
    const { author, animal, post, comment } = await scenario();
    const own: CreateReportBody[] = [
      { targetType: 'POST', targetId: post.id, reason: 'SPAM' },
      { targetType: 'COMMENT', targetId: comment.id, reason: 'SPAM' },
      { targetType: 'USER', targetId: author.user.id, reason: 'SPAM' },
      { targetType: 'ANIMAL', targetId: animal.id, reason: 'SPAM' },
    ];
    for (const body of own) {
      const res = await report(author.auth, body, 422);
      expect(res.code).toBe('CANNOT_REPORT_SELF');
    }
    expect(
      await prisma.report.count({ where: { reporterId: author.user.id } }),
    ).toBe(0);
  });

  it('validates the body and the target', async () => {
    const { reporter, post } = await scenario();
    for (const targetType of ['POST', 'COMMENT', 'USER', 'ANIMAL'] as const) {
      const res = await report(
        reporter.auth,
        { targetType, targetId: randomUUID(), reason: 'SPAM' },
        404,
      );
      expect(res.code).toBe('NOT_FOUND');
    }
    const badReason = await http()
      .post('/v1/reports')
      .set(reporter.auth)
      .send({ targetType: 'POST', targetId: post.id, reason: 'MEH' })
      .expect(422);
    expect(badReason.body.code).toBe('VALIDATION_ERROR');
    expect(badReason.body.details).toEqual([
      expect.objectContaining({ field: 'reason' }),
    ]);
    await report(
      reporter.auth,
      { targetType: 'PHOTO', targetId: post.id, reason: 'SPAM' },
      422,
    );
    await report(
      reporter.auth,
      { targetType: 'POST', targetId: 'not-a-uuid', reason: 'SPAM' },
      422,
    );
    await report(
      reporter.auth,
      {
        targetType: 'POST',
        targetId: post.id,
        reason: 'SPAM',
        details: 'x'.repeat(1001),
      },
      422,
    );
    await http()
      .post('/v1/reports')
      .send({ targetType: 'POST', targetId: post.id, reason: 'SPAM' })
      .expect(401);
  });

  // ---------- admin access ----------

  it('keeps the queue admin-only', async () => {
    const { reporter, post } = await scenario();
    const created = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });
    const list = await http()
      .get('/v1/admin/reports')
      .set(reporter.auth)
      .expect(403);
    expect(list.body.code).toBe('FORBIDDEN');
    await http()
      .get(`/v1/admin/reports/${created.id}`)
      .set(reporter.auth)
      .expect(403);
    await http()
      .patch(`/v1/admin/reports/${created.id}`)
      .set(reporter.auth)
      .send({ action: 'DISMISS' })
      .expect(403);
    await http().get('/v1/admin/reports').expect(401);
  });

  // ---------- GET /admin/reports ----------

  it('lists OPEN reports newest first with a stable cursor and target snapshots', async () => {
    const { author, reporter, animal, post, comment } = await scenario();
    const longCaption = 'Passeio muito longo pela marginal '.repeat(10);
    const longPost = await createPost(author.user.id, undefined, longCaption);
    const blankPost = await createPost(author.user.id, undefined, '   ');
    await prisma.comment.update({
      where: { id: comment.id },
      data: { body: 'Comentário reportado' },
    });

    const bodies: CreateReportBody[] = [
      { targetType: 'POST', targetId: longPost.id, reason: 'SPAM' },
      { targetType: 'POST', targetId: blankPost.id, reason: 'SPAM' },
      { targetType: 'COMMENT', targetId: comment.id, reason: 'ABUSE' },
      { targetType: 'USER', targetId: author.user.id, reason: 'SCAM' },
      { targetType: 'ANIMAL', targetId: animal.id, reason: 'ANIMAL_WELFARE' },
    ];
    const mine: string[] = [];
    for (const body of bodies)
      mine.push((await report(reporter.auth, body)).id);
    // Same target as `post` in other tests would be fine, but keep this one untouched for clarity.
    void post;

    const all = await walk(null, 2);
    const ids = all.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of mine) expect(ids).toContain(id);
    expect(all.every((r) => r.status === 'OPEN')).toBe(true);
    for (let i = 1; i < all.length; i++) {
      const prev = all[i - 1]!;
      const cur = all[i]!;
      const later =
        prev.createdAt > cur.createdAt ||
        (prev.createdAt === cur.createdAt && prev.id > cur.id);
      expect(later).toBe(true);
    }

    const byId = new Map(all.map((r) => [r.id, r]));
    const [longR, blankR, commentR, userR, animalR] = mine.map((id) =>
      byId.get(id)!,
    );
    expect(longR!.reporter.id).toBe(reporter.user.id);
    expect(longR!.target).not.toBeNull();
    expect(Array.from(longR!.target!.excerpt)).toHaveLength(140);
    expect(longR!.target!.excerpt.endsWith('…')).toBe(true);
    expect(longR!.target).toMatchObject({
      user: expect.objectContaining({ id: author.user.id }),
      hidden: false,
    });
    expect(blankR!.target?.excerpt).toBe('(sem legenda)');
    expect(commentR!.target).toMatchObject({
      excerpt: 'Comentário reportado',
      user: expect.objectContaining({ id: author.user.id }),
      hidden: false,
    });
    expect(userR!.target).toMatchObject({
      excerpt: 'Autor Silva',
      user: expect.objectContaining({
        id: author.user.id,
        displayName: 'Autor Silva',
      }),
      hidden: false,
    });
    expect(animalR!.target).toMatchObject({
      excerpt: 'Faísca',
      user: expect.objectContaining({ id: author.user.id }),
      hidden: false,
    });

    await http()
      .get('/v1/admin/reports?status=CLOSED')
      .set(admin.auth)
      .expect(422);
    await http()
      .get('/v1/admin/reports?cursor=garbage')
      .set(admin.auth)
      .expect(400);
    await http()
      .get('/v1/admin/reports/not-a-uuid')
      .set(admin.auth)
      .expect(400);
    const missing = await http()
      .get(`/v1/admin/reports/${randomUUID()}`)
      .set(admin.auth)
      .expect(404);
    expect(missing.body.code).toBe('REPORT_NOT_FOUND');
  });

  // ---------- PATCH /admin/reports/:id ----------

  it('DISMISS closes the report; resolving it again is a conflict', async () => {
    const { reporter, post } = await scenario();
    const created = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });

    const res = await resolve(created.id, {
      action: 'DISMISS',
      note: '  sem fundamento ',
    });
    const dto = reportSchema.parse(res.body);
    expect(dto).toMatchObject({
      id: created.id,
      status: 'DISMISSED',
      resolution: 'DISMISS: sem fundamento',
    });
    expect(dto.reviewedAt).not.toBeNull();
    const row = await prisma.report.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(row.reviewedById).toBe(admin.user.id);
    // The post itself is untouched.
    const postRow = await prisma.post.findUniqueOrThrow({
      where: { id: post.id },
    });
    expect(postRow.hiddenAt).toBeNull();

    const again = await resolve(created.id, { action: 'HIDE_CONTENT' }, 409);
    expect(again.body.code).toBe('REPORT_ALREADY_RESOLVED');

    const dismissed = await walk('DISMISSED', 50);
    expect(dismissed.map((r) => r.id)).toContain(created.id);
    expect(dismissed.every((r) => r.status === 'DISMISSED')).toBe(true);
    const open = await walk('OPEN', 50);
    expect(open.map((r) => r.id)).not.toContain(created.id);

    const unknown = await resolve(randomUUID(), { action: 'DISMISS' }, 404);
    expect(unknown.body.code).toBe('REPORT_NOT_FOUND');
    const badAction = await resolve(created.id, { action: 'DELETE' }, 422);
    expect(badAction.body.code).toBe('VALIDATION_ERROR');
  });

  it('HIDE_CONTENT hides the post, fixes the counters and closes every open report on it', async () => {
    const { author, reporter, animal, post, comment } = await scenario();
    const reporter2 = await registerUser(app);
    const reporter3 = await registerUser(app);
    const first = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });
    const second = await report(reporter2.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SCAM',
    });
    const third = await report(reporter3.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'INAPPROPRIATE',
    });
    // Different target: must stay OPEN.
    const userReport = await report(reporter.auth, {
      targetType: 'USER',
      targetId: author.user.id,
      reason: 'SPAM',
    });
    expect(
      (await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } }))
        .postsCount,
    ).toBe(1);

    const res = await resolve(first.id, {
      action: 'HIDE_CONTENT',
      note: 'spam',
    });
    const dto = reportSchema.parse(res.body);
    expect(dto).toMatchObject({
      status: 'ACTIONED',
      resolution: 'HIDE_CONTENT: spam',
      target: expect.objectContaining({ hidden: true }),
    });

    const postRow = await prisma.post.findUniqueOrThrow({
      where: { id: post.id },
    });
    expect(postRow.hiddenAt).not.toBeNull();
    expect(
      (await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } }))
        .postsCount,
    ).toBe(0);

    for (const id of [second.id, third.id]) {
      const row = await prisma.report.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        status: 'ACTIONED',
        resolution: 'HIDE_CONTENT: spam',
        reviewedById: admin.user.id,
      });
      expect(row.reviewedAt).not.toBeNull();
    }
    expect((await getReport(userReport.id)).status).toBe('OPEN');
    const again = await resolve(second.id, { action: 'DISMISS' }, 409);
    expect(again.body.code).toBe('REPORT_ALREADY_RESOLVED');

    // Comments: hiddenAt + the post's commentsCount.
    const commentReport = await report(reporter.auth, {
      targetType: 'COMMENT',
      targetId: comment.id,
      reason: 'ABUSE',
    });
    await resolve(commentReport.id, { action: 'HIDE_CONTENT' });
    const commentRow = await prisma.comment.findUniqueOrThrow({
      where: { id: comment.id },
    });
    expect(commentRow.hiddenAt).not.toBeNull();
    expect(
      (await prisma.post.findUniqueOrThrow({ where: { id: post.id } }))
        .commentsCount,
    ).toBe(0);
    expect((await getReport(commentReport.id)).target?.hidden).toBe(true);
  });

  it('deleting a post or comment already hidden by moderation does not decrement the counters again', async () => {
    const { author, reporter, animal, post, comment } = await scenario();
    const other = await createComment(post.id, reporter.user.id, 'Lindo!');
    const counts = async () => ({
      posts: (
        await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } })
      ).postsCount,
      comments: (
        await prisma.post.findUniqueOrThrow({ where: { id: post.id } })
      ).commentsCount,
    });
    expect(await counts()).toEqual({ posts: 1, comments: 2 });

    const commentReport = await report(reporter.auth, {
      targetType: 'COMMENT',
      targetId: comment.id,
      reason: 'ABUSE',
    });
    await resolve(commentReport.id, { action: 'HIDE_CONTENT' });
    expect(await counts()).toEqual({ posts: 1, comments: 1 });
    // The comment's author deletes the hidden comment: the count already left it out.
    await http()
      .delete(`/v1/comments/${comment.id}`)
      .set(author.auth)
      .expect(204);
    expect(await counts()).toEqual({ posts: 1, comments: 1 });
    // A visible comment still decrements.
    await http()
      .delete(`/v1/comments/${other.id}`)
      .set(reporter.auth)
      .expect(204);
    expect(await counts()).toEqual({ posts: 1, comments: 0 });

    const postReport = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });
    await resolve(postReport.id, { action: 'HIDE_CONTENT' });
    expect((await counts()).posts).toBe(0);
    await http().delete(`/v1/posts/${post.id}`).set(author.auth).expect(204);
    expect(
      (await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } }))
        .postsCount,
    ).toBe(0);
  });

  it('deleting a visible post never takes postsCount below zero', async () => {
    const { author, animal, post } = await scenario();
    // A counter that drifted to 0 (e.g. legacy data): the delete must not make it -1.
    await prisma.animal.update({
      where: { id: animal.id },
      data: { postsCount: 0 },
    });
    await http().delete(`/v1/posts/${post.id}`).set(author.auth).expect(204);
    expect(
      (await prisma.animal.findUniqueOrThrow({ where: { id: animal.id } }))
        .postsCount,
    ).toBe(0);
  });

  /** An owner with an ACTIVE alert at a remote spot. */
  async function activeAlert(name = 'Tareco') {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth, { name });
    const spot = remoteSpot();
    const alert = await createTestAlert(app, owner.auth, animal.id, {
      lastSeenLocation: spot,
      lastSeenAt: minutesAgo(120),
    });
    return { owner, alert, spot };
  }

  it('HIDE_CONTENT takes down a reported alert, found report and sighting', async () => {
    const reporter = await registerUser(app);

    const { alert } = await activeAlert();
    const alertReport = await report(reporter.auth, {
      targetType: 'ALERT',
      targetId: alert.id,
      reason: 'SCAM',
    });
    // The snapshot shows it as hidden (no longer live), so the queue offers nothing more.
    expect(
      reportSchema.parse(
        (await resolve(alertReport.id, { action: 'HIDE_CONTENT' })).body,
      ),
    ).toMatchObject({ status: 'ACTIONED', target: { hidden: true } });
    const cancelled = await prisma.lostAlert.findUniqueOrThrow({
      where: { id: alert.id },
    });
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.resolvedAt).not.toBeNull();
    await http().get(`/v1/public/alerts/${alert.publicSlug}`).expect(404);

    const finder = await registerUser(app);
    const { report: found } = await createTestFoundReport(app, finder.auth, {
      location: remoteSpot(),
    });
    const foundReport = await report(reporter.auth, {
      targetType: 'FOUND_REPORT',
      targetId: found.id,
      reason: 'SCAM',
    });
    await resolve(foundReport.id, { action: 'HIDE_CONTENT' });
    const closed = await prisma.foundReport.findUniqueOrThrow({
      where: { id: found.id },
    });
    expect(closed.status).toBe('CLOSED');
    expect(closed.resolvedAt).not.toBeNull();
    await http().get(`/v1/found-reports/${found.id}`).expect(404);

    const other = await activeAlert('Pantufa');
    const seer = await registerUser(app);
    const sighting = await createTestSighting(app, seer.auth, other.alert.id, {
      location: offsetSpot(other.spot, 200),
      seenAt: minutesAgo(30),
    });
    const sightingReport = await report(reporter.auth, {
      targetType: 'SIGHTING',
      targetId: sighting.id,
      reason: 'ABUSE',
    });
    const resolved = reportSchema.parse(
      (await resolve(sightingReport.id, { action: 'HIDE_CONTENT' })).body,
    );
    expect(resolved).toMatchObject({ status: 'ACTIONED', target: null });
    expect(
      await prisma.sighting.findUnique({ where: { id: sighting.id } }),
    ).toBeNull();
    // The alert itself stays up.
    expect(
      (
        await prisma.lostAlert.findUniqueOrThrow({
          where: { id: other.alert.id },
        })
      ).status,
    ).toBe('ACTIVE');
  });

  it("SUSPEND_USER also cancels the user's ACTIVE alerts and closes their OPEN found reports", async () => {
    const reporter = await registerUser(app);
    const { owner: bad, alert } = await activeAlert();
    const { report: found } = await createTestFoundReport(app, bad.auth, {
      location: remoteSpot(),
    });
    const bystander = await activeAlert('Inocente');

    const created = await report(reporter.auth, {
      targetType: 'USER',
      targetId: bad.user.id,
      reason: 'SCAM',
    });
    await resolve(created.id, { action: 'SUSPEND_USER' });

    const alertRow = await prisma.lostAlert.findUniqueOrThrow({
      where: { id: alert.id },
    });
    expect(alertRow.status).toBe('CANCELLED');
    expect(alertRow.resolvedAt).not.toBeNull();
    const foundRow = await prisma.foundReport.findUniqueOrThrow({
      where: { id: found.id },
    });
    expect(foundRow.status).toBe('CLOSED');
    expect(foundRow.resolvedAt).not.toBeNull();
    expect(
      (
        await prisma.lostAlert.findUniqueOrThrow({
          where: { id: bystander.alert.id },
        })
      ).status,
    ).toBe('ACTIVE');
  });

  it('SUSPEND_USER silences the user (zone off, devices gone) and flags them in their chats', async () => {
    const reporter = await registerUser(app);
    const { owner, alert } = await activeAlert();
    const bad = await registerUser(app);
    await http()
      .put('/v1/me/alert-zone')
      .set(bad.auth)
      .send({ location: remoteSpot(), radiusM: 5000 })
      .expect(200);
    await http()
      .post('/v1/me/devices')
      .set(bad.auth)
      .send({
        expoPushToken: `ExponentPushToken[bad-${bad.user.id.slice(0, 8)}]`,
        platform: 'android',
      })
      .expect(201);
    const conv = await createTestConversation(app, bad.auth, 'ALERT', alert.id);
    expect(conv.other).toMatchObject({ id: owner.user.id, suspended: false });

    const created = await report(reporter.auth, {
      targetType: 'USER',
      targetId: bad.user.id,
      reason: 'SCAM',
    });
    await resolve(created.id, { action: 'SUSPEND_USER' });

    expect(
      (
        await prisma.alertZone.findUniqueOrThrow({
          where: { userId: bad.user.id },
        })
      ).enabled,
    ).toBe(false);
    expect(await prisma.device.count({ where: { userId: bad.user.id } })).toBe(
      0,
    );
    const ownerView = conversationSchema.parse(
      (
        await http()
          .get(`/v1/conversations/${conv.id}`)
          .set(owner.auth)
          .expect(200)
      ).body,
    );
    expect(ownerView.other).toMatchObject({ id: bad.user.id, suspended: true });
  });

  it('HIDE_CONTENT does not apply to users or animals', async () => {
    const { author, reporter, animal } = await scenario();
    const userReport = await report(reporter.auth, {
      targetType: 'USER',
      targetId: author.user.id,
      reason: 'SPAM',
    });
    const animalReport = await report(reporter.auth, {
      targetType: 'ANIMAL',
      targetId: animal.id,
      reason: 'SPAM',
    });
    for (const id of [userReport.id, animalReport.id]) {
      const res = await resolve(id, { action: 'HIDE_CONTENT' }, 422);
      expect(res.body.code).toBe('INVALID_ACTION');
      expect((await getReport(id)).status).toBe('OPEN');
    }
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: author.user.id } }))
        .status,
    ).toBe('ACTIVE');
  });

  it("SUSPEND_USER shows the author's reported post and comment as hidden", async () => {
    const { author, reporter, post, comment } = await scenario();
    const aboutPost = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });
    const aboutComment = await report(reporter.auth, {
      targetType: 'COMMENT',
      targetId: comment.id,
      reason: 'SPAM',
    });
    for (const id of [aboutPost.id, aboutComment.id]) {
      expect((await getReport(id)).target?.hidden).toBe(false);
    }
    const aboutUser = await report(reporter.auth, {
      targetType: 'USER',
      targetId: author.user.id,
      reason: 'SPAM',
    });
    await resolve(aboutUser.id, { action: 'SUSPEND_USER' });

    for (const id of [aboutPost.id, aboutComment.id]) {
      expect((await getReport(id)).target?.hidden).toBe(true);
    }
  });

  it('SUSPEND_USER on a comment report suspends the author and ends their sessions', async () => {
    const { author, reporter, comment } = await scenario();
    const aboutUser = await report(reporter.auth, {
      targetType: 'USER',
      targetId: author.user.id,
      reason: 'SPAM',
    });
    const created = await report(reporter.auth, {
      targetType: 'COMMENT',
      targetId: comment.id,
      reason: 'ABUSE',
    });
    await http().get('/v1/me').set(author.auth).expect(200);

    const res = await resolve(created.id, { action: 'SUSPEND_USER' });
    expect(reportSchema.parse(res.body)).toMatchObject({
      status: 'ACTIONED',
      resolution: 'SUSPEND_USER',
    });
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: author.user.id } }))
        .status,
    ).toBe('SUSPENDED');

    const me = await http().get('/v1/me').set(author.auth).expect(403);
    expect(me.body.code).toBe('ACCOUNT_SUSPENDED');
    // Refresh tokens were revoked; depending on which check runs first the API answers
    // 401 INVALID_REFRESH_TOKEN (revoked) or 403 ACCOUNT_SUSPENDED — either way no new session.
    const refresh = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: author.tokens.refreshToken });
    expect([401, 403]).toContain(refresh.status);
    expect(['INVALID_REFRESH_TOKEN', 'ACCOUNT_SUSPENDED']).toContain(
      refresh.body.code,
    );
    const login = await http()
      .post('/v1/auth/login')
      .send({ email: author.email, password: author.password })
      .expect(403);
    expect(login.body.code).toBe('ACCOUNT_SUSPENDED');
    expect(
      await prisma.refreshToken.count({
        where: { userId: author.user.id, revokedAt: null },
      }),
    ).toBe(0);

    // The USER report is a different target: still OPEN, but its snapshot reflects the suspension.
    const userDto = await getReport(aboutUser.id);
    expect(userDto.status).toBe('OPEN');
    expect(userDto.target?.hidden).toBe(true);
  });

  it('refuses to suspend an administrator', async () => {
    const other = await registerUser(app, { displayName: 'Second Admin' });
    await makeAdmin(app, other.user.id);
    const reporter = await registerUser(app);
    const created = await report(reporter.auth, {
      targetType: 'USER',
      targetId: other.user.id,
      reason: 'ABUSE',
    });
    const res = await resolve(created.id, { action: 'SUSPEND_USER' }, 422);
    expect(res.body.code).toBe('INVALID_ACTION');
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: other.user.id } }))
        .status,
    ).toBe('ACTIVE');
    expect((await getReport(created.id)).status).toBe('OPEN');
  });

  it('shows target: null once the content was deleted and refuses to act on it', async () => {
    const { reporter, post } = await scenario();
    const created = await report(reporter.auth, {
      targetType: 'POST',
      targetId: post.id,
      reason: 'SPAM',
    });
    await prisma.post.delete({ where: { id: post.id } });

    const dto = await getReport(created.id);
    expect(dto.target).toBeNull();
    expect(dto.reporter.id).toBe(reporter.user.id);

    for (const action of ['HIDE_CONTENT', 'SUSPEND_USER'] as const) {
      const res = await resolve(created.id, { action }, 422);
      expect(res.body.code).toBe('INVALID_ACTION');
    }
    const dismissed = reportSchema.parse(
      (await resolve(created.id, { action: 'DISMISS' })).body,
    );
    expect(dismissed).toMatchObject({ status: 'DISMISSED', target: null });
  });
});
