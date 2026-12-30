import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { GRATIFICATION_WARNING_DAYS } from './suscripcion-rules';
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
    private readonly email: EmailService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.tick().catch((error: unknown) =>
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
   * The Businesses that may have to pause, in a store not paused yet: any with a debit in mora or
   * a month with no charge, and the ones that have to pay (OR-B4-075) with no card that pays and
   * nothing paid ahead.
   * pauseIfDue decides each one inside its own Business.
   */
  async sweep(now = new Date()) {
    const candidates = await this.prisma.empresa.findMany({
      where: {
        pausadaPorPagoAt: null,
        OR: [
          // Any Business with a subscription not paid (Owner 2026-12-30).
          { SuscripcionWapsell: { some: { estado: 'EN_MORA' } } },
          { SuscripcionWapsell: { some: { estado: 'ACTIVA', pagadoHasta: { lt: now } } } },
          { SuscripcionWapsell: { some: { estado: 'CANCELADA', enMoraDesde: { not: null } } } },
          // A Business that has to pay, with no card that pays and nothing paid ahead.
          // OR-B4-076: not before its days for the card, and not while Wapsell gives all of it.
          {
            cobroPlanDesde: { lte: now },
            GratificacionPlan: { none: { finalizadaAt: null, porcentaje: 100 } },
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

  /** Each hour: plans chosen for this month, pauses, and Wapsell's reminders (OR-B4-074/076). */
  async tick(now = new Date()) {
    await this.applyPlanChanges(now);
    await this.sweep(now);
    await this.gratificationNotices(now);
  }

  /** OR-B4-076: the plans the Owners chose, once their day came. */
  async applyPlanChanges(now = new Date()) {
    const due = await this.prisma.empresa.findMany({
      where: { planSiguiente: { not: null }, planSiguienteDesde: { lte: now } },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 500,
    });
    let applied = 0;
    for (const business of due) {
      try {
        // NOSONAR: one after another, each in its own Business's transaction
        if (await this.subscriptions.applyPlanChange(business.id, now)) applied += 1;
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'suscripcion.sweep.plan_change_failed',
            businessId: business.id,
            error: String(error).slice(0, 200),
          }),
        );
      }
    }
    return applied;
  }

  /**
   * OR-B4-076: tells Wapsell's administration, by email, which gratificaciones end within
   * GRATIFICATION_WARNING_DAYS and which ended unrenewed. Nothing changes for those Businesses.
   * Each one is told once of each; with no administrator email configured nothing is marked.
   */
  async gratificationNotices(now = new Date()) {
    const soon = new Date(now.getTime() + GRATIFICATION_WARNING_DAYS * 24 * 60 * 60 * 1000);
    const select = {
      id: true,
      businessId: true,
      porcentaje: true,
      hasta: true,
      Empresa: { select: { nombre: true } },
    } as const;
    const [ending, ended] = await Promise.all([
      this.prisma.gratificacionPlan.findMany({
        where: { finalizadaAt: null, avisoPorVencerAt: null, hasta: { gt: now, lte: soon } },
        select,
        orderBy: { hasta: 'asc' },
        take: 200,
      }),
      this.prisma.gratificacionPlan.findMany({
        where: { finalizadaAt: null, avisoVencidaAt: null, hasta: { lte: now } },
        select,
        orderBy: { hasta: 'asc' },
        take: 200,
      }),
    ]);
    if (ending.length === 0 && ended.length === 0) return 0;
    const recipients = (process.env.PLATFORM_ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    if (recipients.length === 0) return 0;
    const day = (d: Date) =>
      d.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
    const escape = (text: string) =>
      text.replace(
        /[&<>"]/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
      );
    const rows = (list: typeof ending) =>
      list
        .map((g) => `<li>${escape(g.Empresa.nombre)} · ${g.porcentaje}% · ${day(g.hasta)}</li>`)
        .join('');
    const html = [
      '<p>Gratificaciones del plan de Wapsell. A estos negocios no les cambia nada hasta que decidas: renovalas o cambialas en Plataforma · Gratificaciones.</p>',
      ended.length ? `<h3>Vencidas sin renovar</h3><ul>${rows(ended)}</ul>` : '',
      ending.length
        ? `<h3>Vencen en los próximos ${GRATIFICATION_WARNING_DAYS} días</h3><ul>${rows(ending)}</ul>`
        : '',
    ].join('');
    let sent = false;
    for (const to of recipients) {
      // NOSONAR: one email per administrator
      if (await this.email.send(to, 'Wapsell · Gratificaciones por vencer o vencidas', html))
        sent = true;
    }
    if (!sent) return 0;
    for (const g of ending)
      await this.subscriptions.markGratificationNotice(g.businessId, g.id, 'POR_VENCER', now);
    for (const g of ended)
      await this.subscriptions.markGratificationNotice(g.businessId, g.id, 'VENCIDA', now);
    return ending.length + ended.length;
  }
}
