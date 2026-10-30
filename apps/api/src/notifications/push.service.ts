import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Expo,
  type ExpoPushMessage,
  type ExpoPushTicket,
} from 'expo-server-sdk';
import { type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** Android channel; omitted = the app's default (HIGH importance) channel. */
  channelId?: string;
  /** Omitted = 'high' (lost-animal alerts, chat, matches). */
  priority?: 'normal' | 'high';
}

export interface StoredTicket {
  ticketId: string;
  token: string;
  /** ms since epoch; Expo keeps receipts for 24 h. */
  sentAt: number;
}

/** The part of the Expo SDK we use (stubbed in unit tests). */
export type ExpoClient = Pick<
  Expo,
  | 'chunkPushNotifications'
  | 'sendPushNotificationsAsync'
  | 'chunkPushNotificationReceiptIds'
  | 'getPushNotificationReceiptsAsync'
>;

/**
 * Sends Expo push notifications in-process. Ticket ids are kept in memory until
 * `PushReceiptsCron` checks their receipts (lost on restart, which only delays the
 * cleanup of dead tokens until they fail again).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private client: ExpoClient;
  private tickets: StoredTicket[] = [];
  readonly enabled: boolean;

  constructor(
    config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {
    this.enabled = config.get('PUSH_ENABLED', { infer: true });
    const accessToken = config.get('EXPO_ACCESS_TOKEN', { infer: true });
    this.client = new Expo(accessToken ? { accessToken } : {});
  }

  /** Tests only: replaces the Expo client. */
  setClient(client: ExpoClient): void {
    this.client = client;
  }

  get expo(): ExpoClient {
    return this.client;
  }

  /** Whether Expo would accept `token` (format check only). */
  static isValidToken(token: string): boolean {
    return Expo.isExpoPushToken(token);
  }

  /**
   * Sends the messages with a valid Expo token. Returns how many were handed to Expo
   * (0 when push is disabled or no token is valid).
   */
  async send(messages: PushMessage[]): Promise<number> {
    const valid = messages.filter((m) => PushService.isValidToken(m.to));
    if (!this.enabled || valid.length === 0) return 0;

    const expoMessages: ExpoPushMessage[] = valid.map((m) => ({
      to: m.to,
      title: m.title,
      body: m.body,
      data: m.data,
      sound: 'default',
      priority: m.priority ?? 'high',
      ...(m.channelId ? { channelId: m.channelId } : {}),
    }));
    const dead: string[] = [];
    for (const chunk of this.client.chunkPushNotifications(expoMessages)) {
      let tickets: ExpoPushTicket[];
      try {
        tickets = await this.client.sendPushNotificationsAsync(chunk);
      } catch (err) {
        this.logger.error(
          `push chunk failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      tickets.forEach((ticket, i) => {
        const to = chunk[i]?.to;
        if (typeof to !== 'string') return;
        if (ticket.status === 'ok') {
          this.tickets.push({
            ticketId: ticket.id,
            token: to,
            sentAt: Date.now(),
          });
        } else if (ticket.details?.error === 'DeviceNotRegistered') {
          dead.push(to);
        }
      });
    }
    await this.removeTokens(dead);
    return valid.length;
  }

  /** Hands the stored tickets to the caller and forgets them. */
  takeTickets(): StoredTicket[] {
    const taken = this.tickets;
    this.tickets = [];
    return taken;
  }

  /** Puts back tickets whose receipts were not available yet. */
  requeueTickets(tickets: StoredTicket[]): void {
    this.tickets.push(...tickets);
  }

  async removeTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.prisma.device.deleteMany({
      where: { expoPushToken: { in: tokens } },
    });
  }
}
