import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SuscripcionService } from './suscripcion.service';

const SWEEP_MS = 60 * 60 * 1000;

/**
 * OR-B4-072 — once an hour, the subscriptions that may have gone GRACE_DAYS unpaid, in every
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

  /** Paying or in mora, in a store not paused yet: pauseIfDue decides each one. */
  async sweep(now = new Date()) {
    const candidates = await this.prisma.suscripcionWapsell.findMany({
      where: {
        estado: { in: ['ACTIVA', 'EN_MORA'] },
        Empresa: { pausadaPorPagoAt: null },
        OR: [{ estado: 'EN_MORA' }, { pagadoHasta: { lt: now } }],
      },
      select: { id: true, businessId: true },
      take: 200,
    });
    let paused = 0;
    for (const sub of candidates) {
      try {
        // NOSONAR: one after another, each in its own Business's transaction
        if (await this.subscriptions.pauseIfDue(sub.businessId, sub.id, now)) paused += 1;
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'suscripcion.sweep.pause_failed',
            subscriptionId: sub.id,
            error: String(error).slice(0, 200),
          }),
        );
      }
    }
    return paused;
  }
}
