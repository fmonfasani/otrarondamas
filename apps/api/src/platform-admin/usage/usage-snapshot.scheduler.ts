import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PlatformUsageService } from './platform-usage.service';

const HOUR_MS = 60 * 60_000;
/** The first run waits a little, so starting the API does not compete with it. */
const FIRST_RUN_MS = 5 * 60_000;

/**
 * PLAN-PLT-USO-002 fase 2 — writes yesterday's usage snapshot. It checks every hour and writes
 * each day once per process; the table's key makes a second write of the same day a no-op, so
 * several API processes are safe.
 */
@Injectable()
export class UsageSnapshotScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UsageSnapshotScheduler.name);
  private timer?: ReturnType<typeof setInterval>;
  private first?: ReturnType<typeof setTimeout>;
  private lastDay?: string;

  constructor(private readonly usage: PlatformUsageService) {}

  onModuleInit() {
    this.first = setTimeout(() => void this.tick(), FIRST_RUN_MS);
    this.first.unref?.();
    this.timer = setInterval(() => void this.tick(), HOUR_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.first) clearTimeout(this.first);
    if (this.timer) clearInterval(this.timer);
  }

  /** Writes yesterday's snapshot unless this process already did; never throws. */
  async tick(now = new Date()) {
    try {
      const day = new Date(now.getTime() - 27 * HOUR_MS).toISOString().slice(0, 10);
      if (this.lastDay === day) return null;
      const result = await this.usage.snapshot(now);
      this.lastDay = result.dia;
      this.logger.log(JSON.stringify({ event: 'usage.snapshot.written', ...result }));
      return result;
    } catch (error: unknown) {
      this.logger.warn(
        JSON.stringify({ event: 'usage.snapshot.failed', error: String(error).slice(0, 200) }),
      );
      return null;
    }
  }
}
