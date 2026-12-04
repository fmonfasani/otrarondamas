import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Where couriers were is kept this long (OR-B4-054, decided 2026-11-27), then deleted. */
export const POSITION_RETENTION_DAYS = 30;
const SWEEP_MS = 60 * 60_000;

/**
 * Fase 5 — deletes couriers' positions older than 30 days, every hour. Uses the system client
 * (ADR-DAT-019): the sweep spans every business and only deletes by age.
 */
@Injectable()
export class CourierPositionsRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CourierPositionsRetentionService.name);
  private sweep?: ReturnType<typeof setInterval>;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.sweep = setInterval(() => {
      void this.deleteOld().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({
            event: 'positions.retention.failed',
            error: String(error).slice(0, 200),
          }),
        ),
      );
    }, SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  async deleteOld(now = new Date()) {
    const before = new Date(now.getTime() - POSITION_RETENTION_DAYS * 24 * 60 * 60_000);
    const { count } = await this.prisma.posicionRepartidor.deleteMany({
      where: { createdAt: { lt: before } },
    });
    return count;
  }
}
