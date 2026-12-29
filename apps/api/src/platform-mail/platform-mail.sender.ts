import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PlatformMailService } from './platform-mail.service';

/** Short, so «Deshacer» lasts about the seconds it says (UNDO_SECONDS plus at most this). */
const SWEEP_MS = 5_000;

/**
 * SSD-MAIL-001 v0.5 — every 5 seconds, the platform mails whose time came go out: the ones sent a
 * few seconds ago (once they can no longer be undone) and the scheduled ones. The database work
 * lives in PlatformMailService; this only keeps the clock, like ScheduledMessagesSender.
 */
@Injectable()
export class PlatformMailSender implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformMailSender.name);
  private sweep?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(private readonly mail: PlatformMailService) {}

  onModuleInit() {
    this.sweep = setInterval(() => void this.sendDue(), SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** Sends what is due; returns how many went out. Never two sweeps at once. */
  async sendDue(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const sent = await this.mail.sendDue(now);
      if (sent) this.logger.log(JSON.stringify({ event: 'platform_mail.sent', count: sent }));
      return sent;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'platform_mail.sweep_failed', error: String(error).slice(0, 200) }),
      );
      return 0;
    } finally {
      this.running = false;
    }
  }
}
