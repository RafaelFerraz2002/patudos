import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PushService } from './push.service.js';

/** Expo keeps receipts for 24 h; older tickets are dropped even without a receipt. */
const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;

/** Reads Expo push receipts and deletes devices Expo reports as no longer registered. */
@Injectable()
export class PushReceiptsCron {
  private readonly logger = new Logger(PushReceiptsCron.name);

  constructor(private readonly push: PushService) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async checkReceipts(): Promise<void> {
    if (!this.push.enabled) return;
    const tickets = this.push.takeTickets();
    if (tickets.length === 0) return;

    const tokenByTicket = new Map(tickets.map((t) => [t.ticketId, t.token]));
    const answered = new Set<string>();
    const dead: string[] = [];
    const client = this.push.expo;
    for (const ids of client.chunkPushNotificationReceiptIds([
      ...tokenByTicket.keys(),
    ])) {
      try {
        const receipts = await client.getPushNotificationReceiptsAsync(ids);
        for (const [id, receipt] of Object.entries(receipts)) {
          answered.add(id);
          if (
            receipt.status === 'error' &&
            receipt.details?.error === 'DeviceNotRegistered'
          ) {
            const token = tokenByTicket.get(id);
            if (token) dead.push(token);
          }
        }
      } catch (err) {
        this.logger.error(
          `push receipts failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const cutoff = Date.now() - RECEIPT_TTL_MS;
    this.push.requeueTickets(
      tickets.filter((t) => !answered.has(t.ticketId) && t.sentAt > cutoff),
    );
    await this.push.removeTokens(dead);
  }
}
