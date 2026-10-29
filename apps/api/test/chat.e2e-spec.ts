import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  type Conversation,
  conversationPageSchema,
  conversationSchema,
  type Message,
  messagePageSchema,
  messageSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createTestAlert,
  createTestAnimal,
  createTestConversation,
  createTestFoundReport,
  createReadyPhotoRow,
  createTestPost,
  createTestQrScan,
  createTestSighting,
  registerUser,
  sendTestMessage,
  TEST_PASSWORD,
  type TestUser,
} from './helpers.js';

describe('chat (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  /** An owner with an ACTIVE alert for a dog called `name`. */
  async function alertOwner(name = 'Bolinhas') {
    const owner = await registerUser(app, { displayName: 'Dona Ana' });
    const animal = await createTestAnimal(app, owner.auth, { name });
    const alert = await createTestAlert(app, owner.auth, animal.id);
    return { owner, alert };
  }

  function start(
    user: TestUser,
    body: { contextType: string; contextId: string },
  ) {
    return http().post('/v1/conversations').set(user.auth).send(body);
  }

  /** `other` starts a conversation about someone's alert; returns the DTO. */
  async function startOnAlert(other: TestUser, alertId: string) {
    return createTestConversation(app, other.auth, 'ALERT', alertId);
  }

  async function send(user: TestUser, conversationId: string, body: string) {
    return messageSchema.parse(
      await sendTestMessage(app, user.auth, conversationId, body),
    ) as Message;
  }

  async function getConversation(user: TestUser, id: string) {
    const res = await http()
      .get(`/v1/conversations/${id}`)
      .set(user.auth)
      .expect(200);
    return conversationSchema.parse(res.body) as Conversation;
  }

  async function listConversations(user: TestUser, query = '') {
    const res = await http()
      .get(`/v1/conversations${query}`)
      .set(user.auth)
      .expect(200);
    return conversationPageSchema.parse(res.body);
  }

  describe('POST /conversations', () => {
    it('starts a conversation about an alert (201) with the context and the counterpart', async () => {
      const { owner, alert } = await alertOwner('Tareco');
      const other = await registerUser(app, { displayName: 'Rui' });
      const res = await start(other, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(201);
      const conv = conversationSchema.parse(res.body);
      expect(conv).toMatchObject({
        contextType: 'ALERT',
        contextId: alert.id,
        contextTitle: 'Tareco',
        otherContacts: { phone: null, email: null },
        mySharing: { phone: false, email: false },
        lastMessage: null,
        unreadCount: 0,
        lastMessageAt: null,
      });
      expect(conv.other?.id).toBe(owner.user.id);
      // Never leaks private fields of the counterpart.
      expect(JSON.stringify(res.body)).not.toContain(owner.email);
    });

    it('starts a conversation about a found report, titled with the species code', async () => {
      const reporter = await registerUser(app);
      const { report } = await createTestFoundReport(app, reporter.auth, {
        species: 'CAT',
      });
      const other = await registerUser(app);
      const res = await start(other, {
        contextType: 'FOUND_REPORT',
        contextId: report.id,
      }).expect(201);
      const conv = conversationSchema.parse(res.body);
      expect(conv.contextType).toBe('FOUND_REPORT');
      expect(conv.contextTitle).toBe('CAT');
      expect(conv.other?.id).toBe(reporter.user.id);
    });

    it('is idempotent: a second start returns the same conversation with 200', async () => {
      const { alert } = await alertOwner();
      const other = await registerUser(app);
      const first = await startOnAlert(other, alert.id);
      const again = await start(other, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(200);
      expect(again.body.id).toBe(first.id);
    });

    it('rejects the context owner with 422 CANNOT_CHAT_WITH_SELF', async () => {
      const { owner, alert } = await alertOwner();
      const res = await start(owner, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(422);
      expect(res.body.code).toBe('CANNOT_CHAT_WITH_SELF');

      const { report } = await createTestFoundReport(app, owner.auth);
      const res2 = await start(owner, {
        contextType: 'FOUND_REPORT',
        contextId: report.id,
      }).expect(422);
      expect(res2.body.code).toBe('CANNOT_CHAT_WITH_SELF');
    });

    it('answers 404 CONTEXT_NOT_FOUND for unknown or non-visible contexts', async () => {
      const other = await registerUser(app);
      const unknown = await start(other, {
        contextType: 'ALERT',
        contextId: randomUUID(),
      }).expect(404);
      expect(unknown.body.code).toBe('CONTEXT_NOT_FOUND');
      const unknownFound = await start(other, {
        contextType: 'FOUND_REPORT',
        contextId: randomUUID(),
      }).expect(404);
      expect(unknownFound.body.code).toBe('CONTEXT_NOT_FOUND');

      // A cancelled alert is no longer visible to others.
      const { owner, alert } = await alertOwner();
      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect((r) => expect([200, 201]).toContain(r.status));
      const cancelled = await start(other, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(404);
      expect(cancelled.body.code).toBe('CONTEXT_NOT_FOUND');
    });

    it('answers 404 CONTEXT_NOT_FOUND when blocked either way', async () => {
      const { owner, alert } = await alertOwner();
      const blocker = await registerUser(app);
      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(blocker.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const res = await start(blocker, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(404);
      expect(res.body.code).toBe('CONTEXT_NOT_FOUND');

      const blocked = await registerUser(app);
      await http()
        .post(`/v1/users/${blocked.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const res2 = await start(blocked, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(404);
      expect(res2.body.code).toBe('CONTEXT_NOT_FOUND');
    });

    it('the alert owner starts the ALERT conversation from a signed-in sighting (SIGHTING)', async () => {
      const { owner, alert } = await alertOwner('Pintas');
      const reporter = await registerUser(app, { displayName: 'Rui' });
      const sighting = await createTestSighting(app, reporter.auth, alert.id);

      const res = await start(owner, {
        contextType: 'SIGHTING',
        contextId: sighting.id,
      }).expect(201);
      const conv = conversationSchema.parse(res.body);
      // Stored like the reporter's own start: (ALERT, alertId, reporter).
      expect(conv).toMatchObject({
        contextType: 'ALERT',
        contextId: alert.id,
        contextTitle: 'Pintas',
      });
      expect(conv.other?.id).toBe(reporter.user.id);
      const again = await start(owner, {
        contextType: 'SIGHTING',
        contextId: sighting.id,
      }).expect(200);
      expect(again.body.id).toBe(conv.id);
      const theirs = await start(reporter, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(200);
      expect(theirs.body.id).toBe(conv.id);
    });

    it('a signed-in collar find on a lost animal: QR_SCAN, SIGHTING and ALERT starts share one conversation', async () => {
      const owner = await registerUser(app, { displayName: 'Dona Ana' });
      const animal = await createTestAnimal(app, owner.auth, { name: 'Bobi' });
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const scanner = await registerUser(app, { displayName: 'Rui' });
      const scanId = await createTestQrScan(
        app,
        animal.qrToken!,
        { message: 'Está comigo' },
        scanner.auth,
      );
      const scan = await prisma.qrScan.findUniqueOrThrow({
        where: { id: scanId },
        select: { sightingId: true },
      });
      expect(scan.sightingId).toBeTruthy();

      // The scanner writes first from /q/<token>; the owner answers from the alert's card.
      const fromScanner = await start(scanner, {
        contextType: 'QR_SCAN',
        contextId: scanId,
      }).expect(201);
      const fromOwner = await start(owner, {
        contextType: 'SIGHTING',
        contextId: scan.sightingId!,
      }).expect(200);
      expect(fromOwner.body.id).toBe(fromScanner.body.id);
      // The scanner opening the alert itself also lands there.
      const fromAlert = await start(scanner, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(200);
      expect(fromAlert.body.id).toBe(fromScanner.body.id);

      // Reverse order: the owner starts from the sighting before the scanner writes.
      const scanner2 = await registerUser(app, { displayName: 'Marta' });
      const scan2Id = await createTestQrScan(
        app,
        animal.qrToken!,
        { message: 'Também o vi' },
        scanner2.auth,
      );
      const scan2 = await prisma.qrScan.findUniqueOrThrow({
        where: { id: scan2Id },
        select: { sightingId: true },
      });
      const ownerFirst = await start(owner, {
        contextType: 'SIGHTING',
        contextId: scan2.sightingId!,
      }).expect(201);
      expect(ownerFirst.body.contextType).toBe('QR_SCAN');
      const scannerAfter = await start(scanner2, {
        contextType: 'QR_SCAN',
        contextId: scan2Id,
      }).expect(200);
      expect(scannerAfter.body.id).toBe(ownerFirst.body.id);
      expect(ownerFirst.body.id).not.toBe(fromScanner.body.id);

      // A conversation the scanner already had on the alert is reused by the collar find.
      const scanner3 = await registerUser(app);
      const onAlert = await start(scanner3, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(201);
      const scan3Id = await createTestQrScan(
        app,
        animal.qrToken!,
        { message: 'Encontrei-o' },
        scanner3.auth,
      );
      const viaScan = await start(scanner3, {
        contextType: 'QR_SCAN',
        contextId: scan3Id,
      }).expect(200);
      expect(viaScan.body.id).toBe(onAlert.body.id);
    });

    it('SIGHTING start: only the alert owner, never an anonymous sighting or a blocked reporter (404)', async () => {
      const { owner, alert } = await alertOwner();
      const reporter = await registerUser(app);
      const sighting = await createTestSighting(app, reporter.auth, alert.id);
      const intruder = await registerUser(app);
      for (const [user, contextId] of [
        [intruder, sighting.id],
        [reporter, sighting.id],
        [owner, randomUUID()],
      ] as const) {
        const res = await start(user, {
          contextType: 'SIGHTING',
          contextId,
        }).expect(404);
        expect(res.body.code).toBe('CONTEXT_NOT_FOUND');
      }

      const anonymous = await prisma.sighting.create({
        data: { alertId: alert.id, seenAt: new Date(), note: 'anónimo' },
        select: { id: true },
      });
      const anon = await start(owner, {
        contextType: 'SIGHTING',
        contextId: anonymous.id,
      }).expect(404);
      expect(anon.body.code).toBe('CONTEXT_NOT_FOUND');

      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(reporter.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const blocked = await start(owner, {
        contextType: 'SIGHTING',
        contextId: sighting.id,
      }).expect(404);
      expect(blocked.body.code).toBe('CONTEXT_NOT_FOUND');
    });

    it('reuses the conversation about the other side of a match between the same pair', async () => {
      const { owner, alert } = await alertOwner();
      const finder = await registerUser(app);
      const { report } = await createTestFoundReport(app, finder.auth);
      await prisma.match.create({
        data: {
          alertId: alert.id,
          foundReportId: report.id,
          strategy: 'rules-v1',
          score: 80,
          reasons: [],
        },
      });

      // The owner opens the found report first; the finder then contacts them from the alert.
      const fromOwner = await start(owner, {
        contextType: 'FOUND_REPORT',
        contextId: report.id,
      }).expect(201);
      const fromFinder = await start(finder, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(200);
      expect(fromFinder.body.id).toBe(fromOwner.body.id);
      expect(fromFinder.body.contextType).toBe('FOUND_REPORT');

      // A third user about the same alert gets their own conversation.
      const third = await registerUser(app);
      const theirs = await start(third, {
        contextType: 'ALERT',
        contextId: alert.id,
      }).expect(201);
      expect(theirs.body.id).not.toBe(fromOwner.body.id);

      // A dismissed match no longer links the two contexts.
      const other = await alertOwner();
      const { report: report2 } = await createTestFoundReport(app, finder.auth);
      await prisma.match.create({
        data: {
          alertId: other.alert.id,
          foundReportId: report2.id,
          strategy: 'rules-v1',
          score: 80,
          reasons: [],
          dismissedAt: new Date(),
        },
      });
      const a = await start(finder, {
        contextType: 'ALERT',
        contextId: other.alert.id,
      }).expect(201);
      const b = await start(other.owner, {
        contextType: 'FOUND_REPORT',
        contextId: report2.id,
      }).expect(201);
      expect(a.body.id).not.toBe(b.body.id);
    });

    it('validates the body (422)', async () => {
      const other = await registerUser(app);
      const res = await start(other, {
        contextType: 'POST',
        contextId: 'nope',
      }).expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('messages', () => {
    it('send and receive: unread counts, lastMessage, MESSAGE notification and read marking', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app, { displayName: 'Rui Costa' });
      const conv = await startOnAlert(other, alert.id);

      const m1 = await send(other, conv.id, '  Acho que vi o teu cão  ');
      expect(m1).toMatchObject({
        conversationId: conv.id,
        senderId: other.user.id,
        body: 'Acho que vi o teu cão',
        readAt: null,
      });
      await send(other, conv.id, 'Perto do parque');
      await flushBackgroundJobs();

      const notes = await prisma.notification.findMany({
        where: { userId: owner.user.id, type: 'MESSAGE' },
        orderBy: { createdAt: 'asc' },
      });
      expect(notes).toHaveLength(2);
      expect(notes[0]!.payload).toEqual({
        conversationId: conv.id,
        fromUserId: other.user.id,
        fromName: 'Rui Costa',
        preview: 'Acho que vi o teu cão',
      });

      // Owner side: 2 unread, last message is the latest.
      const ownerView = await getConversation(owner, conv.id);
      expect(ownerView.unreadCount).toBe(2);
      expect(ownerView.lastMessage?.body).toBe('Perto do parque');
      expect(ownerView.lastMessageAt).not.toBeNull();
      expect(ownerView.other?.id).toBe(other.user.id);
      // The sender has nothing unread.
      expect((await getConversation(other, conv.id)).unreadCount).toBe(0);

      // The sender fetching their own messages marks nothing.
      await http()
        .get(`/v1/conversations/${conv.id}/messages`)
        .set(other.auth)
        .expect(200);
      expect((await getConversation(owner, conv.id)).unreadCount).toBe(2);

      // The owner fetching marks the counterpart's messages read.
      const page = messagePageSchema.parse(
        (
          await http()
            .get(`/v1/conversations/${conv.id}/messages`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(page.items.map((m) => m.body)).toEqual([
        'Perto do parque',
        'Acho que vi o teu cão',
      ]);
      expect(page.items.every((m) => m.readAt !== null)).toBe(true);
      expect((await getConversation(owner, conv.id)).unreadCount).toBe(0);

      // The owner replies; the other side gets one unread and a notification.
      await send(owner, conv.id, 'Obrigada!');
      await flushBackgroundJobs();
      expect((await getConversation(other, conv.id)).unreadCount).toBe(1);
      const back = await prisma.notification.findMany({
        where: { userId: other.user.id, type: 'MESSAGE' },
      });
      expect(back).toHaveLength(1);
      expect(back[0]!.payload).toMatchObject({ fromName: 'Dona Ana' });
    });

    it('truncates the notification preview to 80 characters', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      const long = 'a'.repeat(200);
      await send(other, conv.id, long);
      await flushBackgroundJobs();
      const [note] = await prisma.notification.findMany({
        where: { userId: owner.user.id, type: 'MESSAGE' },
      });
      expect((note!.payload as { preview: string }).preview).toBe(
        'a'.repeat(80),
      );
    });

    it('validates the message body (422)', async () => {
      const { alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      for (const body of ['', '   ', 'x'.repeat(2001)]) {
        const res = await http()
          .post(`/v1/conversations/${conv.id}/messages`)
          .set(other.auth)
          .send({ body })
          .expect(422);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      }
      await send(other, conv.id, 'x'.repeat(2000));
    });

    it('walks the messages newest first with the cursor', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      for (let i = 1; i <= 5; i++)
        await send(i % 2 ? other : owner, conv.id, `m${i}`);

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const q: string = cursor ? `&cursor=${cursor}` : '';
        const res = await http()
          .get(`/v1/conversations/${conv.id}/messages?limit=2${q}`)
          .set(owner.auth)
          .expect(200);
        const page = messagePageSchema.parse(res.body);
        seen.push(...page.items.map((m) => m.body));
        cursor = page.nextCursor;
        pages++;
      } while (cursor);
      expect(pages).toBe(3);
      expect(seen).toEqual(['m5', 'm4', 'm3', 'm2', 'm1']);
    });

    it('has a rate limit variable for sending messages', () => {
      expect(process.env.THROTTLE_MESSAGES_LIMIT).toBe('100000');
    });
  });

  describe('GET /conversations', () => {
    it('lists my conversations (both sides) by latest activity with a keyset cursor', async () => {
      const hub = await registerUser(app);
      // hub is the other party in c1 and c2, and the owner in c3.
      const a1 = await alertOwner('Um');
      const c1 = await startOnAlert(hub, a1.alert.id);
      const a2 = await alertOwner('Dois');
      const c2 = await startOnAlert(hub, a2.alert.id);
      const hubAnimal = await createTestAnimal(app, hub.auth, { name: 'Três' });
      const hubAlert = await createTestAlert(app, hub.auth, hubAnimal.id);
      const stranger = await registerUser(app);
      const c3 = await startOnAlert(stranger, hubAlert.id);

      // Newest activity first: c3 (created last), c2, c1 — then a message bumps c1 up.
      let page = await listConversations(hub);
      expect(page.items.map((c) => c.id)).toEqual([c3.id, c2.id, c1.id]);
      await send(a1.owner, c1.id, 'olá');
      page = await listConversations(hub);
      expect(page.items.map((c) => c.id)).toEqual([c1.id, c3.id, c2.id]);
      expect(page.items[0]!.unreadCount).toBe(1);
      expect(page.items[1]!.other?.id).toBe(stranger.user.id);
      expect(page.items[1]!.contextTitle).toBe('Três');

      const walked: string[] = [];
      let cursor: string | null = null;
      do {
        const q: string = cursor ? `&cursor=${cursor}` : '';
        const p = await listConversations(hub, `?limit=1${q}`);
        walked.push(...p.items.map((c) => c.id));
        cursor = p.nextCursor;
      } while (cursor);
      expect(walked).toEqual([c1.id, c3.id, c2.id]);

      // Third parties don't see them.
      expect(
        (await listConversations(stranger)).items.map((c) => c.id),
      ).toEqual([c3.id]);
    });
  });

  describe('access control', () => {
    it("answers 404 CONVERSATION_NOT_FOUND on someone else's conversation", async () => {
      const { alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      const intruder = await registerUser(app);
      // Built lazily: each supertest request opens and closes its own server.
      const checks = [
        () => http().get(`/v1/conversations/${conv.id}`).set(intruder.auth),
        () =>
          http()
            .get(`/v1/conversations/${conv.id}/messages`)
            .set(intruder.auth),
        () =>
          http()
            .post(`/v1/conversations/${conv.id}/messages`)
            .set(intruder.auth)
            .send({ body: 'olá' }),
        () =>
          http()
            .patch(`/v1/conversations/${conv.id}/sharing`)
            .set(intruder.auth)
            .send({ phone: true }),
        () =>
          http().get(`/v1/conversations/${randomUUID()}`).set(intruder.auth),
        () => http().get('/v1/conversations/not-a-uuid').set(intruder.auth),
      ];
      for (const req of checks) {
        const res = await req().expect(404);
        expect(res.body.code).toBe('CONVERSATION_NOT_FOUND');
      }
      await http().get('/v1/conversations').expect(401);
    });

    it('hides the conversation from both sides after a block (GET and POST 404)', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      await send(other, conv.id, 'olá');
      await http()
        .post(`/v1/users/${other.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));

      for (const user of [owner, other]) {
        const get = await http()
          .get(`/v1/conversations/${conv.id}`)
          .set(user.auth)
          .expect(404);
        expect(get.body.code).toBe('CONVERSATION_NOT_FOUND');
        await http()
          .get(`/v1/conversations/${conv.id}/messages`)
          .set(user.auth)
          .expect(404);
        const post = await http()
          .post(`/v1/conversations/${conv.id}/messages`)
          .set(user.auth)
          .send({ body: 'ainda aí?' })
          .expect(404);
        expect(post.body.code).toBe('CONVERSATION_NOT_FOUND');
        expect((await listConversations(user)).items).toEqual([]);
      }

      // Unblocking brings it back.
      await http()
        .delete(`/v1/users/${other.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      await getConversation(other, conv.id);
    });
  });

  describe('PATCH /conversations/:id/sharing', () => {
    it('reveals and hides phone and email per side', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      await http()
        .patch('/v1/me')
        .set(owner.auth)
        .send({ phone: '+351912345678' })
        .expect(200);
      const conv = await startOnAlert(other, alert.id);

      expect((await getConversation(other, conv.id)).otherContacts).toEqual({
        phone: null,
        email: null,
      });

      const shared = await http()
        .patch(`/v1/conversations/${conv.id}/sharing`)
        .set(owner.auth)
        .send({ phone: true })
        .expect(200);
      const ownerView = conversationSchema.parse(shared.body);
      expect(ownerView.mySharing).toEqual({ phone: true, email: false });
      // The owner's own flag reveals nothing of the other side.
      expect(ownerView.otherContacts).toEqual({ phone: null, email: null });

      let otherView = await getConversation(other, conv.id);
      expect(otherView.otherContacts).toEqual({
        phone: '+351912345678',
        email: null,
      });
      expect(otherView.mySharing).toEqual({ phone: false, email: false });

      await http()
        .patch(`/v1/conversations/${conv.id}/sharing`)
        .set(owner.auth)
        .send({ phone: false, email: true })
        .expect(200);
      otherView = await getConversation(other, conv.id);
      expect(otherView.otherContacts).toEqual({
        phone: null,
        email: owner.email,
      });

      // The other side shares its email back.
      await http()
        .patch(`/v1/conversations/${conv.id}/sharing`)
        .set(other.auth)
        .send({ email: true })
        .expect(200);
      const back = await getConversation(owner, conv.id);
      expect(back.otherContacts).toEqual({ phone: null, email: other.email });
      expect(back.mySharing).toEqual({ phone: false, email: true });
    });
  });

  describe('account deletion', () => {
    async function deleteAccount(user: TestUser) {
      await http()
        .delete('/v1/me')
        .set(user.auth)
        .send({ password: TEST_PASSWORD })
        .expect(204);
    }

    it('keeps the conversation for the owner with other: null when the other party deletes their account', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      await send(other, conv.id, 'mensagem do outro');
      await send(owner, conv.id, 'resposta da dona');
      // Someone else's message to the owner, which must survive.
      const third = await registerUser(app);
      const thirdConv = await startOnAlert(third, alert.id);
      await send(third, thirdConv.id, 'eu também vi');
      await flushBackgroundJobs();
      const ownerMessageNotes = () =>
        prisma.notification.findMany({
          where: { userId: owner.user.id, type: 'MESSAGE' },
        });
      expect(await ownerMessageNotes()).toHaveLength(2);
      await deleteAccount(other);

      // Their name and message previews leave the owner's inbox too.
      const left = await ownerMessageNotes();
      expect(left).toHaveLength(1);
      expect(left[0]!.payload).toMatchObject({ fromUserId: third.user.id });
      expect(JSON.stringify(left)).not.toContain('mensagem do outro');

      const page = await listConversations(owner);
      const row = page.items.find((c) => c.id === conv.id);
      expect(row).toBeDefined();
      expect(row!.other).toBeNull();
      expect(row!.otherContacts).toEqual({ phone: null, email: null });
      // Their messages are erased; the owner's own stay.
      const msgs = messagePageSchema.parse(
        (
          await http()
            .get(`/v1/conversations/${conv.id}/messages`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(msgs.items.map((m) => m.body)).toEqual(['resposta da dona']);

      const res = await http()
        .post(`/v1/conversations/${conv.id}/messages`)
        .set(owner.auth)
        .send({ body: 'estás aí?' })
        .expect(404);
      expect(res.body.code).toBe('CONVERSATION_NOT_FOUND');
    });

    it('removes the whole conversation when the owner deletes their account', async () => {
      const { owner, alert } = await alertOwner();
      const other = await registerUser(app);
      const conv = await startOnAlert(other, alert.id);
      await send(other, conv.id, 'olá');
      await deleteAccount(owner);

      expect(
        (await listConversations(other)).items.map((c) => c.id),
      ).not.toContain(conv.id);
      await http()
        .get(`/v1/conversations/${conv.id}`)
        .set(other.auth)
        .expect(404);
      await http()
        .post(`/v1/conversations/${conv.id}/messages`)
        .set(other.auth)
        .send({ body: 'olá?' })
        .expect(404);
      expect(
        await prisma.message.count({ where: { conversationId: conv.id } }),
      ).toBe(0);
    });
  });

  describe('GET /me/export', () => {
    it('includes lost & found data, conversations with only my messages, notifications, zone and devices', async () => {
      const { owner, alert } = await alertOwner('Exportado');
      const me = await registerUser(app);
      // My own alert, found report, sighting on someone else's alert, conversation.
      const myAnimal = await createTestAnimal(app, me.auth, { name: 'Meu' });
      const myAlert = await createTestAlert(app, me.auth, myAnimal.id);
      const { report } = await createTestFoundReport(app, me.auth);
      const sighting = await createTestSighting(app, me.auth, alert.id);
      const conv = await startOnAlert(me, alert.id);
      await send(me, conv.id, 'a minha mensagem');
      await send(owner, conv.id, 'mensagem da outra pessoa');
      await flushBackgroundJobs();
      await http()
        .put('/v1/me/alert-zone')
        .set(me.auth)
        .send({ location: { lat: 41.15, lng: -8.61 }, radiusM: 3000 })
        .expect(200);
      const token = `ExponentPushToken[export-${me.user.id.slice(0, 8)}]`;
      await http()
        .post('/v1/me/devices')
        .set(me.auth)
        .send({ expoPushToken: token, platform: 'android' })
        .expect((r) => expect(r.status).toBeLessThan(300));

      const res = await http().get('/v1/me/export').set(me.auth).expect(200);
      const body = res.body;
      expect(body.user.email).toBe(me.email);
      expect(body.alerts).toHaveLength(1);
      expect(body.alerts[0]).toMatchObject({
        id: myAlert.id,
        animalId: myAnimal.id,
        status: 'ACTIVE',
      });
      expect(body.alerts[0].lastSeenLocation).toMatchObject({
        lat: expect.any(Number),
        lng: expect.any(Number),
      });
      expect(body.alerts[0].sightings).toEqual([]);
      expect(body.foundReports.map((r: { id: string }) => r.id)).toEqual([
        report.id,
      ]);
      expect(body.foundReports[0].location).toMatchObject({
        lat: expect.any(Number),
      });
      expect(body.sightings.map((s: { id: string }) => s.id)).toEqual([
        sighting.id,
      ]);
      expect(body.conversations).toHaveLength(1);
      expect(body.conversations[0]).toMatchObject({
        id: conv.id,
        contextType: 'ALERT',
        contextId: alert.id,
        role: 'OTHER',
      });
      expect(
        body.conversations[0].messages.map((m: { body: string }) => m.body),
      ).toEqual(['a minha mensagem']);
      expect(body.notifications.map((n: { type: string }) => n.type)).toContain(
        'MESSAGE',
      );
      expect(body.alertZone).toMatchObject({ radiusM: 3000, enabled: true });
      expect(body.devices).toEqual([
        expect.objectContaining({ expoPushToken: token, platform: 'android' }),
      ]);
      // Existing sections stay.
      expect(body.animals.map((a: { id: string }) => a.id)).toEqual([
        myAnimal.id,
      ]);
      expect(body.photos).toEqual([]);

      // The alert owner's export has the sighting under their alert.
      const ownerExport = (
        await http().get('/v1/me/export').set(owner.auth).expect(200)
      ).body;
      expect(ownerExport.alerts[0].sightings).toEqual([
        expect.objectContaining({ id: sighting.id }),
      ]);
      expect(ownerExport.alertZone).toBeNull();
      expect(ownerExport.devices).toEqual([]);
    });

    it("includes my posts, comments, likes, follows, blocks and reports; MESSAGE notifications without the other side's name or text", async () => {
      const { owner, alert } = await alertOwner('Social');
      const me = await registerUser(app, { displayName: 'Exportadora' });
      const stranger = await registerUser(app);
      const myAnimal = await createTestAnimal(app, me.auth, { name: 'Pipoca' });
      const myPhotoId = await createReadyPhotoRow(app, me.user.id);
      const myPost = await createTestPost(app, me.auth, {
        caption: 'a minha legenda',
        visibility: 'FOLLOWERS',
        animalIds: [myAnimal.id],
        photoIds: [myPhotoId],
        location: { lat: 41.15, lng: -8.61 },
      });
      const ownerAnimalId = alert.animal.id;
      const ownerPhotoId = await createReadyPhotoRow(app, owner.user.id);
      const ownerPost = await createTestPost(app, owner.auth, {
        caption: 'legenda da dona',
        animalIds: [ownerAnimalId],
        photoIds: [ownerPhotoId],
      });
      const comment = (
        await http()
          .post(`/v1/posts/${ownerPost.id}/comments`)
          .set(me.auth)
          .send({ body: 'o meu comentário' })
          .expect(201)
      ).body as { id: string };
      await http()
        .post(`/v1/posts/${ownerPost.id}/like`)
        .set(me.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      await http()
        .post(`/v1/animals/${ownerAnimalId}/follow`)
        .set(me.auth)
        .expect(204);
      await http()
        .post(`/v1/users/${stranger.user.id}/block`)
        .set(me.auth)
        .expect(204);
      await http()
        .post('/v1/reports')
        .set(me.auth)
        .send({
          targetType: 'POST',
          targetId: ownerPost.id,
          reason: 'SPAM',
          details: 'o meu texto da denúncia',
        })
        .expect(201);
      // The owner writes to me: my MESSAGE notification carries their name and a preview.
      const conv = await startOnAlert(me, alert.id);
      await send(owner, conv.id, 'texto privado da dona');
      await flushBackgroundJobs();

      const body = (await http().get('/v1/me/export').set(me.auth).expect(200))
        .body;
      expect(body.posts).toEqual([
        expect.objectContaining({
          id: myPost.id,
          type: 'REGULAR',
          caption: 'a minha legenda',
          visibility: 'FOLLOWERS',
          animalIds: [myAnimal.id],
          hiddenAt: null,
          createdAt: expect.any(String),
        }),
      ]);
      expect(body.posts[0].photos).toHaveLength(1);
      // The stored point (fuzzed on write, like the API keeps it), never the one sent.
      const [stored] = await prisma.$queryRaw<{ lat: number; lng: number }[]>`
        SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Post" WHERE id = ${myPost.id}::uuid`;
      expect(body.posts[0].location).toEqual({
        lat: Number(stored!.lat),
        lng: Number(stored!.lng),
      });
      expect(body.posts[0].location).not.toEqual({ lat: 41.15, lng: -8.61 });
      expect(body.posts[0].photos[0]).toMatchObject({ id: myPhotoId });
      expect(body.comments).toEqual([
        expect.objectContaining({
          id: comment.id,
          postId: ownerPost.id,
          body: 'o meu comentário',
          hiddenAt: null,
        }),
      ]);
      expect(body.likes).toEqual([
        { postId: ownerPost.id, createdAt: expect.any(String) },
      ]);
      expect(body.follows).toEqual([
        { animalId: ownerAnimalId, createdAt: expect.any(String) },
      ]);
      expect(body.blocks).toEqual([
        { blockedUserId: stranger.user.id, createdAt: expect.any(String) },
      ]);
      expect(body.reports).toEqual([
        expect.objectContaining({
          targetType: 'POST',
          targetId: ownerPost.id,
          reason: 'SPAM',
          details: 'o meu texto da denúncia',
          status: 'OPEN',
        }),
      ]);
      // MESSAGE notifications: only type, dates and the conversation id.
      const messageNotifs = body.notifications.filter(
        (n: { type: string }) => n.type === 'MESSAGE',
      );
      expect(messageNotifs).toHaveLength(1);
      expect(Object.keys(messageNotifs[0]).sort()).toEqual(
        ['conversationId', 'createdAt', 'id', 'readAt', 'type'].sort(),
      );
      expect(messageNotifs[0].conversationId).toBe(conv.id);
      const raw = JSON.stringify(body);
      expect(raw).not.toContain('texto privado da dona');
      expect(raw).not.toContain('Dona Ana');
      // Nothing the owner wrote and nobody else's reports.
      expect(raw).not.toContain('legenda da dona');
    });
  });
});
