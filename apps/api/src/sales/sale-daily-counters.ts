import { HttpException } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

/**
 * D-SAL-13 (SSD-SAL-001 §37.3, C then A): what the sale process does that leaves no row — quotes
 * and payment attempts refused by a rule — counted per business and Argentina day. Only totals: no
 * person, no amount, no product (that was option B, not chosen).
 */
export type DailyCounter = 'cotizaciones' | 'cobrosRechazados';

/** The payment rules whose refusal counts as a rejected payment attempt. */
export const PAYMENT_REJECTIONS = new Set([
  'CAJA_CERRADA',
  'PAGO_EXCEDE_SALDO',
  'MONTO_RECIBIDO_INSUFICIENTE',
  'MEDIO_PAGO_DEL_DESCUENTO',
]);

/** YYYY-MM-DD of an instant in Argentina. */
export const argentinaDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(at);

/** Whether an error is a payment refused by one of the rules above. */
export function isPaymentRejection(error: unknown): boolean {
  return error instanceof HttpException && PAYMENT_REJECTIONS.has(error.message);
}

/**
 * Adds one to today's counter. Best effort: a failure here never breaks the quote or hides the
 * payment's own error — the counter is a statistic, not part of the sale.
 */
export async function bumpDailyCounter(
  prismaFactory: CompanyScopedPrismaService,
  companyId: string,
  counter: DailyCounter,
  at = new Date(),
): Promise<void> {
  const day = argentinaDay(at);
  const quotes = counter === 'cotizaciones' ? 1 : 0;
  const rejected = counter === 'cobrosRechazados' ? 1 : 0;
  try {
    // The scoped client sets app.business_id for the transaction, so RLS applies to the raw SQL;
    // businessId is also written explicitly (raw SQL does not go through the extension).
    await prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "VentaContadorDiario" ("businessId", "dia", "cotizaciones", "cobrosRechazados", "updatedAt")
        VALUES (${companyId}, ${day}::date, ${quotes}, ${rejected}, now())
        ON CONFLICT ("businessId", "dia") DO UPDATE SET
          "cotizaciones" = "VentaContadorDiario"."cotizaciones" + EXCLUDED."cotizaciones",
          "cobrosRechazados" = "VentaContadorDiario"."cobrosRechazados" + EXCLUDED."cobrosRechazados",
          "updatedAt" = now()`;
    });
  } catch {
    // A statistic: never fail the sale flow for it.
  }
}
