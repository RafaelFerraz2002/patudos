import { Logger } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';
import { type Env } from '../config/env.js';
import { type PrismaService } from '../prisma/prisma.service.js';
import { PushReceiptsCron } from './push-receipts.cron.js';
import {
  type ExpoClient,
  type PushMessage,
  PushService,
} from './push.service.js';

const token = (n: number) => `ExponentPushToken[device-${n}]`;
const msg = (to: string): PushMessage => ({
  to,
  title: 'T',
  body: 'B',
  data: { n: to },
});

function setup(opts: { enabled?: boolean; chunkSize?: number } = {}) {
  const env = {
    PUSH_ENABLED: opts.enabled ?? true,
    EXPO_ACCESS_TOKEN: undefined,
  };
  const config = {
    get: (key: keyof typeof env) => env[key],
  } as unknown as ConfigService<Env, true>;
  const deleteMany = vi.fn().mockResolvedValue({ count: 0 });
  const prisma = { device: { deleteMany } } as unknown as PrismaService;
  const chunkSize = opts.chunkSize ?? 100;
  const chunk = <T>(items: T[]) => {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += chunkSize)
      out.push(items.slice(i, i + chunkSize));
    return out;
  };
  let nextId = 0;
  const client = {
    chunkPushNotifications: vi.fn((m: ExpoPushMessage[]) => chunk(m)),
    sendPushNotificationsAsync: vi.fn(
      async (m: ExpoPushMessage[]): Promise<ExpoPushTicket[]> =>
        m.map(() => ({ status: 'ok', id: `ticket-${nextId++}` })),
    ),
    chunkPushNotificationReceiptIds: vi.fn((ids: string[]) => chunk(ids)),
    getPushNotificationReceiptsAsync: vi.fn(),
  } satisfies ExpoClient;
  const push = new PushService(config, prisma);
  push.setClient(client);
  return { push, client, deleteMany, config };
}

describe('PushService', () => {
  let logError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });
  afterEach(() => logError.mockRestore());

  it('drops invalid tokens before calling Expo', async () => {
    const { push, client } = setup();
    expect(await push.send([msg(token(1)), msg('not-a-token'), msg('')])).toBe(
      1,
    );
    expect(client.sendPushNotificationsAsync).toHaveBeenCalledTimes(1);
    const sent = client.sendPushNotificationsAsync.mock.calls[0]![0];
    expect(sent.map((m) => m.to)).toEqual([token(1)]);
    expect(sent[0]).toMatchObject({
      title: 'T',
      body: 'B',
      data: { n: token(1) },
    });
  });

  it('high priority on the default channel unless the message asks otherwise', async () => {
    const { push, client } = setup();
    await push.send([
      msg(token(1)),
      { ...msg(token(2)), channelId: 'health', priority: 'normal' },
    ]);
    const [loud, quiet] = client.sendPushNotificationsAsync.mock.calls[0]![0];
    expect(loud).toMatchObject({ priority: 'high', sound: 'default' });
    expect(loud).not.toHaveProperty('channelId');
    expect(quiet).toMatchObject({ priority: 'normal', channelId: 'health' });
  });

  it('does not call Expo when no token is valid', async () => {
    const { push, client } = setup();
    expect(await push.send([msg('nope')])).toBe(0);
    expect(client.sendPushNotificationsAsync).not.toHaveBeenCalled();
  });

  it('sends one request per chunk and stores the ok tickets', async () => {
    const { push, client } = setup({ chunkSize: 2 });
    expect(await push.send([1, 2, 3, 4, 5].map((n) => msg(token(n))))).toBe(5);
    expect(client.sendPushNotificationsAsync).toHaveBeenCalledTimes(3);
    expect(
      client.sendPushNotificationsAsync.mock.calls.map((c) => c[0].length),
    ).toEqual([2, 2, 1]);
    expect(push.takeTickets().map((t) => [t.ticketId, t.token])).toEqual([
      ['ticket-0', token(1)],
      ['ticket-1', token(2)],
      ['ticket-2', token(3)],
      ['ticket-3', token(4)],
      ['ticket-4', token(5)],
    ]);
    expect(push.takeTickets()).toEqual([]);
  });

  it('logs a failing chunk and keeps sending the others', async () => {
    const { push, client } = setup({ chunkSize: 1 });
    client.sendPushNotificationsAsync.mockRejectedValueOnce(new Error('down'));
    await push.send([msg(token(1)), msg(token(2))]);
    expect(client.sendPushNotificationsAsync).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(push.takeTickets().map((t) => t.token)).toEqual([token(2)]);
  });

  it('deletes devices whose ticket says DeviceNotRegistered', async () => {
    const { push, client, deleteMany } = setup();
    client.sendPushNotificationsAsync.mockResolvedValueOnce([
      { status: 'ok', id: 'ticket-ok' },
      {
        status: 'error',
        message: 'gone',
        details: { error: 'DeviceNotRegistered' },
      },
    ]);
    await push.send([msg(token(1)), msg(token(2))]);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { expoPushToken: { in: [token(2)] } },
    });
    expect(push.takeTickets().map((t) => t.token)).toEqual([token(1)]);
  });

  it('never calls Expo when push is disabled', async () => {
    const { push, client } = setup({ enabled: false });
    expect(push.enabled).toBe(false);
    expect(await push.send([msg(token(1))])).toBe(0);
    expect(client.chunkPushNotifications).not.toHaveBeenCalled();
    expect(client.sendPushNotificationsAsync).not.toHaveBeenCalled();
  });
});

describe('PushReceiptsCron', () => {
  it('deletes DeviceNotRegistered devices, drops processed tickets and keeps pending ones', async () => {
    const { push, client, deleteMany } = setup({ chunkSize: 2 });
    await push.send([1, 2, 3].map((n) => msg(token(n))));
    client.getPushNotificationReceiptsAsync.mockImplementation(
      async (ids: string[]) => {
        const receipts: Record<string, unknown> = {};
        if (ids.includes('ticket-0')) receipts['ticket-0'] = { status: 'ok' };
        if (ids.includes('ticket-1'))
          receipts['ticket-1'] = {
            status: 'error',
            message: 'gone',
            details: { error: 'DeviceNotRegistered' },
          };
        return receipts as never;
      },
    );

    await new PushReceiptsCron(push).checkReceipts();

    expect(client.getPushNotificationReceiptsAsync).toHaveBeenCalledTimes(2);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { expoPushToken: { in: [token(2)] } },
    });
    // ticket-2 has no receipt yet: kept for the next run.
    expect(push.takeTickets().map((t) => t.ticketId)).toEqual(['ticket-2']);
  });

  it('does nothing when push is disabled', async () => {
    const { push, client } = setup({ enabled: false });
    await new PushReceiptsCron(push).checkReceipts();
    expect(client.chunkPushNotificationReceiptIds).not.toHaveBeenCalled();
  });
});
