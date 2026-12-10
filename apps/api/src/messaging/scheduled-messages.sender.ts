import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';

const SWEEP_MS = 20_000;

/**
 * Composer stage 2 (Owner, 2026-12-10) — every 20 seconds, the scheduled messages that are due go
 * out as their authors wrote them, and reach the open chats in real time. The database work (and
 * the re-check of each author) lives in MessagingService; this only keeps the clock.
 */
@Injectable()
export class ScheduledMessagesSender implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledMessagesSender.name);
  private sweep?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly messaging: MessagingService,
    private readonly gateway: MessagingGateway,
  ) {}

  onModuleInit() {
    this.sweep = setInterval(() => void this.sendDue(), SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** Sends what is due; returns how many went out. */
  async sendDue(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      for (const id of await this.messaging.claimDueScheduled(now)) {
        // NOSONAR: one after another, each in its own transaction
        const message = await this.messaging.sendScheduled(id);
        if (!message) continue;
        sent += 1;
        try {
          this.gateway.publishMessageCreated(message);
        } catch (error) {
          this.logger.warn(
            JSON.stringify({
              event: 'messaging.scheduled.publish_failed',
              error: String(error).slice(0, 200),
            }),
          );
        }
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'messaging.scheduled.sweep_failed',
          error: String(error).slice(0, 200),
        }),
      );
    } finally {
      this.running = false;
    }
    return sent;
  }
}
