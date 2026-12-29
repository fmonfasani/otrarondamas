import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { MASS_SWEEP_MS } from './mass-mail.rules';
import { MassMailDelivery } from './mass-mail.delivery';

/** SSD-MAIL-001 v0.8 — the clock of mass mail: a sweep every 10 seconds, never two at once. */
@Injectable()
export class MassMailSender implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MassMailSender.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(private readonly delivery: MassMailDelivery) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), MASS_SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const sent = await this.delivery.sweep(now);
      if (sent) this.logger.log(JSON.stringify({ event: 'mass_mail.sent', count: sent }));
      return sent;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'mass_mail.sweep_failed', error: String(error).slice(0, 200) }),
      );
      return 0;
    } finally {
      this.running = false;
    }
  }
}
