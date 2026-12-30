import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SCREEN_PATHS } from './feature-registry';

const MINUTE_MS = 60_000;
/** The header the panel's server sends with the request that loads a screen. */
export const SCREEN_HEADER = 'x-wapsell-pantalla';

/** The Argentina day (YYYY-MM-DD) of an instant. */
const dayOf = (at: Date) => new Date(at.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** What the request says about who asked, once authentication (and the business guard) ran. */
interface CountedRequest {
  user?: { type?: string; businessId?: string };
  businessContext?: { actorType?: string; businessId?: string };
}

/**
 * The Business whose team made the request: from the resolved business context when there is
 * one, otherwise from the signed session. Customers and anonymous requests count for nobody.
 */
export function teamBusinessOf(request: object): string | undefined {
  const req = request as CountedRequest;
  if (req.businessContext)
    return req.businessContext.actorType === 'USER' ? req.businessContext.businessId : undefined;
  return req.user?.type === 'usuario' ? req.user.businessId : undefined;
}

/**
 * PLAN-PLT-USO-002 fase 3 (D-PLT-USO-05 B, Owner 2026-12-30): counts how many times each
 * Business's team opened each screen of the panel, per day. It keeps the Business, the screen and
 * the day; never who, never ids or data. Counts live in memory and are added to
 * `UsoPantallaDiario` every minute. Only screens of the usage map count (SCREEN_PATHS).
 *
 * Platform data (D-PLT-USO-10 A): written with the system client (ADR-DAT-019 allowlist).
 */
@Injectable()
export class UsageVisitCollector implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UsageVisitCollector.name);
  /** `businessId|day|screen` → visits not yet written. */
  private counts = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.PERFORMANCE_METRICS === 'off') return;
    this.timer = setInterval(() => void this.flush(), MINUTE_MS);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  /** One screen opened by a Business's team. Returns whether it was counted. */
  record(businessId: string | undefined, screen: unknown, at = new Date()) {
    if (!businessId || typeof screen !== 'string' || !SCREEN_PATHS.has(screen)) return false;
    const k = `${businessId}|${dayOf(at)}|${screen}`;
    this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
    return true;
  }

  /** Adds what was counted to the table; what fails to write is kept for the next minute. */
  async flush() {
    if (this.counts.size === 0) return 0;
    const batch = this.counts;
    this.counts = new Map();
    const businesses: string[] = [];
    const days: string[] = [];
    const screens: string[] = [];
    const visits: number[] = [];
    for (const [k, n] of batch) {
      const [b, d, s] = k.split('|');
      businesses.push(b);
      days.push(d);
      screens.push(s);
      visits.push(n);
    }
    try {
      // A Business deleted in between is skipped (the join), never an error for the rest.
      await this.prisma.$executeRaw`
        INSERT INTO "UsoPantallaDiario" ("businessId", dia, pantalla, visitas)
        SELECT v.b, v.d::date, v.s, v.n
        FROM unnest(${businesses}::text[], ${days}::text[], ${screens}::text[], ${visits}::int[])
          AS v(b, d, s, n)
        JOIN "Empresa" e ON e.id = v.b
        ON CONFLICT ("businessId", dia, pantalla)
        DO UPDATE SET visitas = "UsoPantallaDiario".visitas + EXCLUDED.visitas`;
      return batch.size;
    } catch (error) {
      for (const [k, n] of batch) this.counts.set(k, (this.counts.get(k) ?? 0) + n);
      this.logger.warn(`No se pudieron guardar las visitas: ${(error as Error).message}`);
      return 0;
    }
  }
}
