import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  HEALTH_REMINDER_ANDROID_CHANNEL,
  type NotificationType,
} from '@patudos/shared';
import { type LatLng, metresToKm1 } from '../common/geo.js';
import {
  type CursorQueryDto,
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { type Env } from '../config/env.js';
import { type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { AlertZoneGeoRepository } from './alert-zone.geo.repository.js';
import {
  type NotificationDto,
  type NotificationPageDto,
  type RegisterDeviceDto,
  type UnreadCountDto,
} from './dto/notifications.dto.js';
import { pushCopy, toPushLocale } from './notification-copy.js';
import { type PushMessage, PushService } from './push.service.js';

const PROXIMITY_TYPES = ['ALERT_NEARBY', 'FOUND_NEARBY'] as const;
type ProximityType = (typeof PROXIMITY_TYPES)[number];
const DAY_MS = 24 * 60 * 60 * 1000;

/** How loud a push is: routine care gets its own quieter channel (decision 174). */
function deliveryOf(
  type: NotificationType,
): Pick<PushMessage, 'channelId' | 'priority'> {
  return type === 'HEALTH_REMINDER'
    ? { channelId: HEALTH_REMINDER_ANDROID_CHANNEL, priority: 'normal' }
    : {};
}

export interface StoredNotification {
  id: string;
  userId: string;
  type: NotificationType;
  payload: Record<string, unknown>;
}

/**
 * In-app inbox + push. Every notification is stored first; push is best effort
 * (`pushedAt` is stamped only when at least one valid device token was handed to Expo).
 */
@Injectable()
export class NotificationsService {
  private readonly dailyMax: number;
  private readonly inboxDailyMax: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly blocks: BlocksService,
    private readonly zones: AlertZoneGeoRepository,
    config: ConfigService<Env, true>,
  ) {
    this.dailyMax = config.get('PROXIMITY_PUSH_DAILY_MAX', { infer: true });
    this.inboxDailyMax = config.get('PROXIMITY_INBOX_DAILY_MAX', {
      infer: true,
    });
  }

  /** Upsert by token: a token registered by someone else (shared phone) moves to `userId`. */
  async registerDevice(userId: string, dto: RegisterDeviceDto): Promise<void> {
    await this.prisma.device.upsert({
      where: { expoPushToken: dto.expoPushToken },
      create: {
        userId,
        expoPushToken: dto.expoPushToken,
        platform: dto.platform,
      },
      update: { userId, platform: dto.platform, lastSeenAt: new Date() },
    });
  }

  /** Deletes the caller's device with this token; someone else's token is left alone. */
  async removeDevice(userId: string, expoPushToken: string): Promise<void> {
    await this.prisma.device.deleteMany({ where: { userId, expoPushToken } });
  }

  /** Stores a notification for `userId` and pushes it to all their devices (no daily cap). */
  async notifyUser(
    userId: string,
    type: NotificationType,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const row = await this.prisma.notification.create({
      data: { userId, type, payload: payload as Prisma.InputJsonObject },
      select: { id: true },
    });
    await this.deliver([{ id: row.id, userId, type, payload }]);
  }

  /**
   * Fan-out to everyone whose enabled alert zone covers `point`, except the author and anyone
   * blocked either way with the author. Everyone gets the notification in the inbox; only
   * those who were pushed fewer than `PROXIMITY_PUSH_DAILY_MAX` proximity notifications in the
   * last 24 h get a push too (decision 53: over the cap a nearby alert is never dropped, and
   * only rows actually pushed — `pushedAt` set — count). The inbox has a cap of its own,
   * `PROXIMITY_INBOX_DAILY_MAX` proximity rows in 24 h, so a busy city cannot bury the rest of
   * the inbox. `notified` = inbox rows written.
   */
  async notifyNearby(input: {
    type: ProximityType;
    point: LatLng;
    excludeUserId: string;
    payload: (distanceKm: number) => Record<string, unknown>;
  }): Promise<{ notified: number }> {
    const hidden = await this.blocks.hiddenUserIds(input.excludeUserId);
    const hits = await this.zones.usersCovering(input.point, [
      input.excludeUserId,
      ...hidden,
    ]);
    if (hits.length === 0) return { notified: 0 };

    const recent = {
      userId: { in: hits.map((h) => h.userId) },
      type: { in: [...PROXIMITY_TYPES] },
      createdAt: { gt: new Date(Date.now() - DAY_MS) },
    } satisfies Prisma.NotificationWhereInput;
    const [received, pushedCounts] = await Promise.all([
      this.prisma.notification.groupBy({
        by: ['userId'],
        where: recent,
        _count: { _all: true },
      }),
      this.prisma.notification.groupBy({
        by: ['userId'],
        where: { ...recent, pushedAt: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const inbox = new Map(received.map((c) => [c.userId, c._count._all]));
    const pushed = new Map(pushedCounts.map((c) => [c.userId, c._count._all]));
    const recipients = hits.filter(
      (h) => (inbox.get(h.userId) ?? 0) < this.inboxDailyMax,
    );
    if (recipients.length === 0) return { notified: 0 };

    const rows = await this.prisma.notification.createManyAndReturn({
      data: recipients.map((h) => ({
        userId: h.userId,
        type: input.type,
        payload: input.payload(
          metresToKm1(h.distanceM),
        ) as Prisma.InputJsonObject,
      })),
      select: { id: true, userId: true, payload: true },
    });
    await this.deliver(
      rows
        .filter((r) => (pushed.get(r.userId) ?? 0) < this.dailyMax)
        .map((r) => ({
          id: r.id,
          userId: r.userId,
          type: input.type,
          payload: r.payload as Record<string, unknown>,
        })),
    );
    return { notified: rows.length };
  }

  /**
   * Stores a notification inside the caller's transaction, without pushing: the caller pushes it
   * with `pushStored` after the COMMIT (a push for a rolled-back row would be a lie).
   */
  async store(
    tx: Prisma.TransactionClient,
    userId: string,
    type: NotificationType,
    payload: Record<string, unknown>,
  ): Promise<StoredNotification> {
    const row = await tx.notification.create({
      data: { userId, type, payload: payload as Prisma.InputJsonObject },
      select: { id: true },
    });
    return { id: row.id, userId, type, payload };
  }

  /**
   * Pushes notifications already stored (see `store`), honouring PUSH_ENABLED and each user's
   * language. `todayIso` is the day the text is written for (HEALTH_REMINDER: the run's day).
   * Returns how many notifications were pushed (`pushedAt` stamped).
   */
  pushStored(
    notifications: StoredNotification[],
    options: { todayIso?: string } = {},
  ): Promise<number> {
    return this.deliver(notifications, options);
  }

  async list(
    userId: string,
    query: CursorQueryDto,
  ): Promise<NotificationPageDto> {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...cursorWhere(decodeCursor(query.cursor)) },
        orderBy: [...cursorOrderBy],
        take: query.limit + 1,
        select: {
          id: true,
          type: true,
          payload: true,
          readAt: true,
          createdAt: true,
        },
      }),
      this.countUnread(userId),
    ]);
    const page = toPage(rows, query.limit, (r): NotificationDto => ({
      id: r.id,
      type: r.type,
      payload: r.payload as Record<string, unknown>,
      readAt: r.readAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
    return { ...page, unreadCount };
  }

  /** Marks `ids` (only the caller's) as read, or everything when `ids` is omitted. */
  async markRead(userId: string, ids?: string[]): Promise<UnreadCountDto> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return { unreadCount: await this.countUnread(userId) };
  }

  async unreadCount(userId: string): Promise<UnreadCountDto> {
    return { unreadCount: await this.countUnread(userId) };
  }

  private countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** Pushes stored notifications to their recipients' devices, in each user's language. */
  private async deliver(
    notifications: StoredNotification[],
    options: { todayIso?: string } = {},
  ): Promise<number> {
    if (!this.push.enabled || notifications.length === 0) return 0;
    const userIds = [...new Set(notifications.map((n) => n.userId))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        locale: true,
        devices: { select: { expoPushToken: true } },
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));

    const messages: PushMessage[] = [];
    const pushedIds: string[] = [];
    for (const n of notifications) {
      const user = byId.get(n.userId);
      const tokens = (user?.devices ?? [])
        .map((d) => d.expoPushToken)
        .filter((t) => PushService.isValidToken(t));
      if (!user || tokens.length === 0) continue;
      const copy = pushCopy(
        n.type,
        n.payload,
        toPushLocale(user.locale),
        options,
      );
      for (const to of tokens) {
        messages.push({
          to,
          ...copy,
          ...deliveryOf(n.type),
          data: { ...n.payload, notificationId: n.id, type: n.type },
        });
      }
      pushedIds.push(n.id);
    }
    if (messages.length === 0) return 0;
    const accepted = await this.push.send(messages);
    if (accepted === 0) return 0;
    await this.prisma.notification.updateMany({
      where: { id: { in: pushedIds } },
      data: { pushedAt: new Date() },
    });
    return pushedIds.length;
  }
}
