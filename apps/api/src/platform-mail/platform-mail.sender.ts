import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PlatformMailService } from './platform-mail.service';
import { PlatformMailOrganizeService } from './platform-mail-organize.service';

/** Short, so «Deshacer» lasts about the seconds it says (UNDO_SECONDS plus at most this). */
const SWEEP_MS = 5_000;
/** D-MAIL-16 A: the old Papelera is looked at once an hour. */
const PURGE_EVERY_MS = 60 * 60_000;

/**
 * SSD-MAIL-001 v0.5 — every 5 seconds, the platform mails whose time came go out: the ones sent a
 * few seconds ago (once they can no longer be undone) and the scheduled ones. The database work
 * lives in PlatformMailService; this only keeps the clock, like ScheduledMessagesSender.
 * v0.10: once an hour it also deletes what has been in Papelera more than 30 days.
 */
@Injectable()
export class PlatformMailSender implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformMailSender.name);
  private sweep?: ReturnType<typeof setInterval>;
  private running = false;
  private lastPurge = 0;

  constructor(
    private readonly mail: PlatformMailService,
    private readonly organize: PlatformMailOrganizeService,
  ) {}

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
      if (now.getTime() - this.lastPurge >= PURGE_EVERY_MS) {
        this.lastPurge = now.getTime();
        const purged = await this.organize.purgeOld(now);
        if (purged)
          this.logger.log(JSON.stringify({ event: 'platform_mail.purged', count: purged }));
      }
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
