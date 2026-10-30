import { type NotificationsService } from '../notifications/notifications.service.js';
import { type PrismaService } from '../prisma/prisma.service.js';
import {
  type DueReminderRow,
  type HealthBookletRepository,
} from './health-booklet.repository.js';
import { HealthRemindersService } from './health-reminders.service.js';

const DAY = '2026-11-06';
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function row(over: Partial<DueReminderRow>): DueReminderRow {
  return {
    entryId: uuid(1),
    animalId: uuid(100),
    animalName: 'Bolinhas',
    ownerId: uuid(200),
    type: 'VACCINE',
    title: 'Raiva',
    dueOn: DAY,
    milestone: 'DUE',
    ...over,
  };
}

function setup(
  rows: DueReminderRow[],
  opts: { claimed?: string[]; failOn?: string; reread?: DueReminderRow[] } = {},
) {
  const tx = { tx: true };
  const marked: string[][] = [];
  const stored: { userId: string; payload: Record<string, unknown> }[] = [];
  const pushed: string[] = [];
  const repo = {
    dueForReminders: vi.fn(
      async (_day: string, o: { animalId?: string } = {}) =>
        o.animalId
          ? (opts.reread ?? rows).filter((r) => r.animalId === o.animalId)
          : rows,
    ),
    claimDay: vi.fn(async (_db: unknown, animalId: string) =>
      opts.claimed?.includes(animalId) ? null : `log-${animalId}`,
    ),
    markReminded: vi.fn(async (_db: unknown, r: DueReminderRow[]) => {
      if (r[0]?.animalId === opts.failOn) throw new Error('boom');
      marked.push(r.map((x) => x.entryId));
    }),
    attachNotification: vi.fn(async () => undefined),
    pruneLogs: vi.fn(async () => 0),
  };
  const notifications = {
    store: vi.fn(
      async (
        _tx: unknown,
        userId: string,
        type: string,
        payload: Record<string, unknown>,
      ) => {
        stored.push({ userId, payload });
        return { id: `n-${stored.length}`, userId, type, payload };
      },
    ),
    pushStored: vi.fn(async (n: { id: string }[]) => {
      pushed.push(...n.map((x) => x.id));
      return n.length;
    }),
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const service = new HealthRemindersService(
    prisma as unknown as PrismaService,
    repo as unknown as HealthBookletRepository,
    notifications as unknown as NotificationsService,
  );
  return { service, repo, notifications, marked, stored, pushed };
}

describe('HealthRemindersService.runForDay', () => {
  it('sends one notification per animal with every item, DUE first, after the commit', async () => {
    const { service, stored, pushed, marked, notifications } = setup([
      row({ entryId: uuid(1) }),
      row({ entryId: uuid(2), type: 'DEWORMING_INTERNAL', title: 'Milbemax' }),
      row({ entryId: uuid(3), dueOn: '2026-11-13', milestone: 'EARLY' }),
      row({ entryId: uuid(4), animalId: uuid(101), animalName: 'Mia' }),
    ]);
    const result = await service.runForDay(DAY);
    expect(result).toEqual({
      animals: 2,
      notifications: 2,
      pushed: 2,
      skippedLogged: 0,
    });
    expect(stored).toHaveLength(2);
    expect(stored[0]).toEqual({
      userId: uuid(200),
      payload: {
        animalId: uuid(100),
        animalName: 'Bolinhas',
        items: [
          {
            entryId: uuid(1),
            type: 'VACCINE',
            title: 'Raiva',
            dueOn: DAY,
            milestone: 'DUE',
          },
          {
            entryId: uuid(2),
            type: 'DEWORMING_INTERNAL',
            title: 'Milbemax',
            dueOn: DAY,
            milestone: 'DUE',
          },
          {
            entryId: uuid(3),
            type: 'VACCINE',
            title: 'Raiva',
            dueOn: '2026-11-13',
            milestone: 'EARLY',
          },
        ],
        moreCount: 0,
      },
    });
    expect(marked).toEqual([[uuid(1), uuid(2), uuid(3)], [uuid(4)]]);
    expect(pushed).toEqual(['n-1', 'n-2']);
    expect(notifications.pushStored).toHaveBeenCalledWith(
      [expect.objectContaining({ id: 'n-1' })],
      { todayIso: DAY },
    );
  });

  it('keeps DUE before EARLY even when the rows come mixed', async () => {
    const { service, stored } = setup([
      row({ entryId: uuid(3), dueOn: '2026-11-12', milestone: 'EARLY' }),
      row({ entryId: uuid(1) }),
    ]);
    await service.runForDay(DAY);
    const items = stored[0]!.payload.items as { entryId: string }[];
    expect(items.map((i) => i.entryId)).toEqual([uuid(1), uuid(3)]);
  });

  it('lists at most 5 items, counts the rest, and marks them all', async () => {
    const rows = Array.from({ length: 7 }, (_, i) =>
      row({ entryId: uuid(i + 1), title: `V${i}` }),
    );
    const { service, stored, marked } = setup(rows);
    await service.runForDay(DAY);
    expect((stored[0]!.payload.items as unknown[]).length).toBe(5);
    expect(stored[0]!.payload.moreCount).toBe(2);
    expect(marked[0]).toHaveLength(7);
  });

  it('skips an animal already claimed today: no marks, no notification', async () => {
    const { service, stored, marked, pushed } = setup(
      [row({}), row({ entryId: uuid(4), animalId: uuid(101) })],
      { claimed: [uuid(100)] },
    );
    const result = await service.runForDay(DAY);
    expect(result).toMatchObject({
      animals: 2,
      notifications: 1,
      skippedLogged: 1,
    });
    expect(marked).toEqual([[uuid(4)]]);
    expect(stored.map((s) => s.payload.animalId)).toEqual([uuid(101)]);
    expect(pushed).toEqual(['n-1']);
  });

  it('an error on one animal does not stop the others', async () => {
    const { service, stored, repo } = setup(
      [row({}), row({ entryId: uuid(4), animalId: uuid(101) })],
      { failOn: uuid(100) },
    );
    const result = await service.runForDay(DAY);
    expect(result).toMatchObject({ animals: 2, notifications: 1 });
    expect(stored.map((s) => s.payload.animalId)).toEqual([uuid(101)]);
    expect(repo.pruneLogs).toHaveBeenCalledWith(DAY, 30);
  });

  it("builds each animal's notification from a re-read inside its transaction", async () => {
    // Between the first read and Bolinhas's turn, Raiva was postponed and Mia's dose recorded.
    const { service, repo, stored, marked } = setup(
      [row({}), row({ entryId: uuid(4), animalId: uuid(101) })],
      { reread: [row({ entryId: uuid(2), title: 'Tosse' })] },
    );
    const result = await service.runForDay(DAY);
    expect(repo.dueForReminders).toHaveBeenCalledWith(DAY, {
      db: { tx: true },
      animalId: uuid(100),
    });
    expect(result).toMatchObject({ animals: 2, notifications: 1 });
    expect(stored.map((s) => s.payload.items)).toEqual([
      [expect.objectContaining({ entryId: uuid(2), title: 'Tosse' })],
    ]);
    expect(marked).toEqual([[uuid(2)]]);
    // Nothing left for Mia: no claim, so a later run today can still remind her.
    expect(repo.claimDay).toHaveBeenCalledTimes(1);
  });

  it('nothing due: no transaction, still prunes old logs', async () => {
    const { service, repo } = setup([]);
    expect(await service.runForDay(DAY)).toEqual({
      animals: 0,
      notifications: 0,
      pushed: 0,
      skippedLogged: 0,
    });
    expect(repo.claimDay).not.toHaveBeenCalled();
    expect(repo.pruneLogs).toHaveBeenCalledWith(DAY, 30);
  });
});
