import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SuscripcionService } from './suscripcion.service';

const SWEEP_MS = 60 * 60 * 1000;

/**
 * OR-B4-074/075 — once an hour, the Businesses whose plan may have to pause their store, in every
 * Business. Only finding them needs the system client (ADR-DAT-019); each pause is decided and
 * written inside its own Business (SuscripcionService.pauseIfDue).
 */
@Injectable()
export class SuscripcionSweepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SuscripcionSweepService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptions: SuscripcionService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.sweep().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'suscripcion.sweep.failed', error: String(error).slice(0, 200) }),
        ),
      );
    }, SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * The Businesses that pay their plan (OR-B4-075) and may have to pause, in a store not paused
   * yet: a debit in mora or a month with no charge, or no card that pays and nothing paid ahead.
   * pauseIfDue decides each one inside its own Business.
   */
  async sweep(now = new Date()) {
    const candidates = await this.prisma.empresa.findMany({
      where: {
        cobroPlanDesde: { not: null },
        pausadaPorPagoAt: null,
        OR: [
          { SuscripcionWapsell: { some: { estado: 'EN_MORA' } } },
          { SuscripcionWapsell: { some: { estado: 'ACTIVA', pagadoHasta: { lt: now } } } },
          {
            SuscripcionWapsell: {
              none: {
                OR: [
                  { estado: { in: ['ACTIVA', 'EN_MORA'] } },
                  { estado: 'CANCELADA', pagadoHasta: { gte: now } },
                ],
              },
            },
          },
        ],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 500,
    });
    let paused = 0;
    for (const business of candidates) {
      try {
        // NOSONAR: one after another, each in its own Business's transaction
        if (await this.subscriptions.pauseIfDue(business.id, now)) paused += 1;
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'suscripcion.sweep.pause_failed',
            businessId: business.id,
            error: String(error).slice(0, 200),
          }),
        );
      }
    }
    return paused;
  }
}
