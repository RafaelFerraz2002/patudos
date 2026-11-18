import { type INestApplication } from '@nestjs/common';
import {
  addDaysIso,
  type HealthEntry,
  type HealthReminderPayload,
  lisbonTodayIso,
  reminderMilestones,
} from '@patudos/shared';
import { type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';
import request from 'supertest';
import { type HealthBookletRepository } from '../src/health-booklet/health-booklet.repository.js';
import { type HealthRemindersService } from '../src/health-booklet/health-reminders.service.js';
import { type ExpoClient } from '../src/notifications/push.service.js';
import { type PrismaService } from '../src/prisma/prisma.service.js';
import {
  createTestAlert,
  createTestAnimal,
  registerUser,
  type TestUser,
} from './helpers.js';

/**
 * Daily health reminders through HealthRemindersService.runForDay with fixed days, the real
 * PushService (PUSH_ENABLED=true) and only the Expo HTTP client stubbed. The env must be set
 * before AppModule is imported (ConfigModule validates it at import time). Each test uses its own
 * far-future day, so entries other suites left behind never fall on it.
 */
describe('health reminders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reminders: HealthRemindersService;
  let repo: HealthBookletRepository;
  let sent: ExpoPushMessage[];
  const http = () => request(app.getHttpServer());
  const today = () => lisbonTodayIso(new Date());
  /**
   * A day no other test of this file uses: 150 days apart, more than any test's span of dates
   * (D−30 … D+100) plus the reminder windows, so one test's run never meets another's entries.
   * A random start keeps re-runs on a kept database (E2E_KEEP_DB) apart too. Dates of entries
   * are today, so nextDueAt stays ≤ 10 years.
   */
  const FRESH_DAY_STEP = 150;
  const firstFreshDay = 400 + Math.floor(Math.random() * 250);
  let freshDays = 0;
  const freshDay = () => {
    const offset = firstFreshDay + FRESH_DAY_STEP * freshDays++;
    if (offset > 3200) throw new Error('freshDay: too many days for 10 years');
    return addDaysIso(today(), offset);
  };

  beforeAll(async () => {
    process.env.PUSH_ENABLED = 'true';
    const { createTestApp } = await import('./create-app.js');
    const { HealthRemindersService } =
      await import('../src/health-booklet/health-reminders.service.js');
    const { PushService } =
      await import('../src/notifications/push.service.js');
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const { HealthBookletRepository } =
      await import('../src/health-booklet/health-booklet.repository.js');
    app = await createTestApp();
    repo = app.get(HealthBookletRepository);
    prisma = app.get(PrismaService);
    reminders = app.get(HealthRemindersService);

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
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    process.env.PUSH_ENABLED = 'false';
  });

  async function owner(locale?: 'en'): Promise<TestUser & { token: string }> {
    const user = await registerUser(app, { displayName: 'Dona' });
    if (locale) {
      await http().patch('/v1/me').set(user.auth).send({ locale }).expect(200);
    }
    const token = `ExponentPushToken[health-${user.user.id.slice(0, 13)}]`;
    await http()
      .post('/v1/me/devices')
      .set(user.auth)
      .send({ expoPushToken: token, platform: 'android' })
      .expect(201);
    return { ...user, token };
  }

  const animal = (user: TestUser, name = 'Bolinhas') =>
    createTestAnimal(app, user.auth, { name });

  async function entry(
    user: TestUser,
    animalId: string,
    body: Record<string, unknown>,
  ): Promise<HealthEntry> {
    const res = await http()
      .post(`/v1/animals/${animalId}/health`)
      .set(user.auth)
      .send({ type: 'VACCINE', date: today(), ...body })
      .expect(201);
    return res.body as HealthEntry;
  }

  const inbox = (userId: string) =>
    prisma.notification.findMany({
      where: { userId, type: 'HEALTH_REMINDER' },
      orderBy: { createdAt: 'asc' },
    });
  const pushesTo = (token: string) => sent.filter((m) => m.to === token);
  const marks = (id: string) =>
    prisma.healthEntry.findUniqueOrThrow({
      where: { id },
      select: { dueRemindedFor: true, earlyRemindedFor: true },
    });

  it('one notification and one push per animal, every item, DUE first', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    const b = await entry(user, pet.id, {
      type: 'DEWORMING_INTERNAL',
      title: 'Milbemax',
      nextDueAt: D,
    });
    const c = await entry(user, pet.id, {
      title: 'Polivalente',
      nextDueAt: addDaysIso(D, 7),
    });

    await reminders.runForDay(D);
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(1);
    const payload = rows[0]!.payload as unknown as HealthReminderPayload;
    const dueIds = [a.id, b.id].sort();
    expect(payload).toMatchObject({
      animalId: pet.id,
      animalName: 'Bolinhas',
      moreCount: 0,
    });
    expect(payload.items.map((i) => [i.entryId, i.milestone])).toEqual([
      [dueIds[0], 'DUE'],
      [dueIds[1], 'DUE'],
      [c.id, 'EARLY'],
    ]);
    expect(rows[0]!.pushedAt).toBeInstanceOf(Date);
    const pushes = pushesTo(user.token);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.title).toBe('Bolinhas: cuidados de saúde');
    // The two DUE items (in id order) with "e", then the EARLY one.
    expect(pushes[0]!.body).toMatch(
      /^(Vacina \(Raiva\) e desparasitação interna \(Milbemax\)|Desparasitação interna \(Milbemax\) e vacina \(Raiva\)) — hoje; a seguir: vacina \(Polivalente\) — dia \d\d\/\d\d$/,
    );
    expect(pushes[0]!.data).toMatchObject({
      type: 'HEALTH_REMINDER',
      animalId: pet.id,
      notificationId: rows[0]!.id,
    });
    // Its own Android channel and normal priority: muting it never mutes lost-animal alerts.
    expect(pushes[0]).toMatchObject({
      channelId: 'health',
      priority: 'normal',
    });
    const log = await prisma.healthReminderLog.findFirstOrThrow({
      where: { animalId: pet.id },
    });
    expect(log.notificationId).toBe(rows[0]!.id);
  });

  it('never twice: same day again, the next day, or two runs in parallel', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    await entry(user, pet.id, { title: 'Tosse', nextDueAt: addDaysIso(D, 7) });

    await reminders.runForDay(D);
    await reminders.runForDay(D);
    await reminders.runForDay(addDaysIso(D, 1));
    expect(await inbox(user.user.id)).toHaveLength(1);
    expect(pushesTo(user.token)).toHaveLength(1);
    expect((await marks(a.id)).dueRemindedFor?.toISOString().slice(0, 10)).toBe(
      D,
    );

    const other = await owner();
    const otherPet = await animal(other);
    const D2 = freshDay();
    await entry(other, otherPet.id, { title: 'Raiva', nextDueAt: D2 });
    await Promise.all([reminders.runForDay(D2), reminders.runForDay(D2)]);
    expect(await inbox(other.user.id)).toHaveLength(1);
    expect(pushesTo(other.token)).toHaveLength(1);
  });

  it('catches up a missed run the next day ("ontem"), never later, and never repeats an overdue one', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    await reminders.runForDay(addDaysIso(D, 1));
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(1);
    expect(pushesTo(user.token)[0]!.body).toBe('Vacina (Raiva) — ontem');
    await reminders.runForDay(addDaysIso(D, 3));
    expect(await inbox(user.user.id)).toHaveLength(1);

    const late = await owner();
    const latePet = await animal(late);
    const L = freshDay();
    await entry(late, latePet.id, { title: 'Raiva', nextDueAt: L });
    await reminders.runForDay(addDaysIso(L, 2));
    expect(await inbox(late.user.id)).toEqual([]);
  });

  it('changing nextDueAt re-arms the reminder', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    await reminders.runForDay(D);
    const moved = addDaysIso(D, 20);
    await http()
      .patch(`/v1/animals/${pet.id}/health/${a.id}`)
      .set(user.auth)
      .send({ nextDueAt: moved })
      .expect(200);
    await reminders.runForDay(moved);
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(2);
    expect(
      (rows[1]!.payload as unknown as HealthReminderPayload).items[0]!.dueOn,
    ).toBe(moved);
  });

  it('a leishmaniasis collar and a pipette due the same day are both reminded (#47)', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const collar = await entry(user, pet.id, {
      type: 'DEWORMING_EXTERNAL',
      title: 'Coleira Scalibor',
      nextDueAt: D,
    });
    const pipette = await entry(user, pet.id, {
      type: 'DEWORMING_EXTERNAL',
      title: 'Pipeta',
      nextDueAt: D,
    });
    await reminders.runForDay(D);
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(1);
    const payload = rows[0]!.payload as unknown as HealthReminderPayload;
    expect(payload.items.map((i) => i.entryId).sort()).toEqual(
      [collar.id, pipette.id].sort(),
    );
  });

  it('an entry closed by a newer one of its series is not reminded', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const old = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    await entry(user, pet.id, {
      title: 'raiva',
      nextDueAt: addDaysIso(D, 100),
    });
    await reminders.runForDay(D);
    expect(await inbox(user.user.id)).toEqual([]);
    expect(await marks(old.id)).toEqual({
      dueRemindedFor: null,
      earlyRemindedFor: null,
    });
  });

  it('reminders off: no inbox, no push, no marks; back on, only what "today or yesterday" allows', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    const b = await entry(user, pet.id, {
      title: 'Leptospirose',
      nextDueAt: addDaysIso(D, -3),
    });
    await http()
      .patch('/v1/me')
      .set(user.auth)
      .send({ healthReminders: false })
      .expect(200);
    await reminders.runForDay(D);
    expect(await inbox(user.user.id)).toEqual([]);
    expect(pushesTo(user.token)).toEqual([]);
    expect(await marks(a.id)).toEqual({
      dueRemindedFor: null,
      earlyRemindedFor: null,
    });
    expect(
      await prisma.healthReminderLog.count({ where: { animalId: pet.id } }),
    ).toBe(0);

    await http()
      .patch('/v1/me')
      .set(user.auth)
      .send({ healthReminders: true })
      .expect(200);
    await reminders.runForDay(addDaysIso(D, 1));
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(1);
    // Raiva (due yesterday) is caught up; Leptospirose (4 days late) is not.
    expect(
      (rows[0]!.payload as unknown as HealthReminderPayload).items.map(
        (i) => i.entryId,
      ),
    ).toEqual([a.id]);
    expect((await marks(b.id)).dueRemindedFor).toBeNull();
  });

  it('suspended owners and deleted animals get nothing', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    await prisma.user.update({
      where: { id: user.user.id },
      data: { status: 'SUSPENDED' },
    });
    await reminders.runForDay(D);
    expect(await inbox(user.user.id)).toEqual([]);

    const other = await owner();
    const gone = await animal(other);
    const E = freshDay();
    await entry(other, gone.id, { title: 'Raiva', nextDueAt: E });
    await prisma.healthReminderLog.create({
      data: { animalId: gone.id, day: new Date(`${today()}T00:00:00.000Z`) },
    });
    await http().delete(`/v1/animals/${gone.id}`).set(other.auth).expect(204);
    expect(
      await prisma.healthReminderLog.count({ where: { animalId: gone.id } }),
    ).toBe(0);
    await reminders.runForDay(E);
    expect(await inbox(other.user.id)).toEqual([]);
    expect(pushesTo(other.token)).toEqual([]);
  });

  it('nothing for an animal that is lost right now (ACTIVE alert); its siblings still', async () => {
    const user = await owner();
    const lost = await animal(user, 'Bolinhas');
    const home = await animal(user, 'Mia');
    const D = freshDay();
    const a = await entry(user, lost.id, { title: 'Raiva', nextDueAt: D });
    await entry(user, home.id, { title: 'Raiva', nextDueAt: D });
    await createTestAlert(app, user.auth, lost.id);
    await reminders.runForDay(D);
    const rows = await inbox(user.user.id);
    expect(
      rows.map((r) => (r.payload as { animalId: string }).animalId),
    ).toEqual([home.id]);
    expect(pushesTo(user.token).map((m) => m.title)).toEqual([
      'Mia: cuidados de saúde',
    ]);
    expect(await marks(a.id)).toEqual({
      dueRemindedFor: null,
      earlyRemindedFor: null,
    });
    expect(
      await prisma.healthReminderLog.count({ where: { animalId: lost.id } }),
    ).toBe(0);
  });

  it('re-reads each animal when its turn comes: a date moved mid-run is not reminded', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    const moved = addDaysIso(D, 14);
    // The owner postpones it after the run's first read, before its turn.
    const read = repo.dueForReminders.bind(repo);
    vi.spyOn(repo, 'dueForReminders').mockImplementationOnce(
      async (...args) => {
        const rows = await read(...args);
        await prisma.healthEntry.update({
          where: { id: a.id },
          data: { nextDueAt: new Date(`${moved}T00:00:00.000Z`) },
        });
        return rows;
      },
    );
    await reminders.runForDay(D);
    expect(await inbox(user.user.id)).toEqual([]);
    expect(pushesTo(user.token)).toEqual([]);

    await reminders.runForDay(moved);
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(1);
    expect(
      (rows[0]!.payload as unknown as HealthReminderPayload).items[0]!.dueOn,
    ).toBe(moved);
  });

  it('marks only the date it reminded: a change at the last moment re-arms the new one', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    // Another animal reminded on D and visited first (by id), as can happen in a shared run (#84).
    const other = await owner();
    let neighbour = await animal(other);
    while (neighbour.id > pet.id) neighbour = await animal(other);
    await entry(other, neighbour.id, { title: 'Raiva', nextDueAt: D });
    const a = await entry(user, pet.id, { title: 'Raiva', nextDueAt: D });
    const moved = addDaysIso(D, 14);
    // The change lands between this animal's read and its marks.
    const claim = repo.claimDay.bind(repo);
    let changed = false;
    vi.spyOn(repo, 'claimDay').mockImplementation(async (db, animalId, day) => {
      if (animalId === pet.id && !changed) {
        changed = true;
        await prisma.healthEntry.update({
          where: { id: a.id },
          data: { nextDueAt: new Date(`${moved}T00:00:00.000Z`) },
        });
      }
      return claim(db, animalId, day);
    });
    await reminders.runForDay(D);
    expect(changed).toBe(true);
    expect(await inbox(other.user.id)).toHaveLength(1);
    expect(await inbox(user.user.id)).toHaveLength(1);
    expect((await marks(a.id)).dueRemindedFor).toBeNull();

    await reminders.runForDay(moved);
    const rows = await inbox(user.user.id);
    expect(rows).toHaveLength(2);
    expect(
      (rows[1]!.payload as unknown as HealthReminderPayload).items[0]!.dueOn,
    ).toBe(moved);
  });

  it('two animals of the same owner: one push each', async () => {
    const user = await owner();
    const bolinhas = await animal(user, 'Bolinhas');
    const mia = await animal(user, 'Mia');
    const D = freshDay();
    await entry(user, bolinhas.id, { title: 'Raiva', nextDueAt: D });
    await entry(user, mia.id, {
      type: 'DEWORMING_EXTERNAL',
      title: 'Pipeta',
      nextDueAt: D,
    });
    await reminders.runForDay(D);
    expect(await inbox(user.user.id)).toHaveLength(2);
    expect(
      pushesTo(user.token)
        .map((m) => m.title)
        .sort(),
    ).toEqual(['Bolinhas: cuidados de saúde', 'Mia: cuidados de saúde']);
  });

  it("pushes in the owner's language", async () => {
    const user = await owner('en');
    const pet = await animal(user, 'Rex');
    const D = freshDay();
    await entry(user, pet.id, {
      type: 'MEDICATION',
      title: 'Antibiotic',
      nextDueAt: D,
    });
    await reminders.runForDay(D);
    expect(pushesTo(user.token)).toEqual([
      expect.objectContaining({
        title: 'Rex: health care',
        body: 'Medication (Antibiotic) — today',
      }),
    ]);
  });

  it('drops reminder logs older than 30 days', async () => {
    const user = await owner();
    const pet = await animal(user);
    const D = freshDay();
    const at = (n: number) => new Date(`${addDaysIso(D, n)}T00:00:00.000Z`);
    await prisma.healthReminderLog.createMany({
      data: [
        { animalId: pet.id, day: at(-31) },
        { animalId: pet.id, day: at(-30) },
      ],
    });
    await reminders.runForDay(D);
    const days = await prisma.healthReminderLog.findMany({
      where: { animalId: pet.id },
      select: { day: true },
    });
    expect(days.map((d) => d.day.toISOString().slice(0, 10))).toEqual([
      addDaysIso(D, -30),
    ]);
  });

  it('the SQL applies the same milestones as reminderMilestones (shared)', async () => {
    const user = await owner();
    const pet = await animal(user);
    const T = freshDay();
    const offsets = Array.from({ length: 13 }, (_, i) => i - 3); // −3 … +9
    const byOffset = new Map<number, string>();
    for (const k of offsets) {
      const e = await entry(user, pet.id, {
        title: `Vacina ${k}`,
        nextDueAt: addDaysIso(T, k),
      });
      byOffset.set(k, e.id);
    }
    await reminders.runForDay(T);
    for (const k of offsets) {
      const due = addDaysIso(T, k);
      const m = await marks(byOffset.get(k)!);
      const sent = [
        ...(m.earlyRemindedFor ? ['EARLY'] : []),
        ...(m.dueRemindedFor ? ['DUE'] : []),
      ];
      expect(sent, `nextDueAt = T${k >= 0 ? '+' : ''}${k}`).toEqual(
        reminderMilestones(due, T),
      );
    }
  });
});
