import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/** D-RED-06: the last link opened counts for 7 days. */
export const LINK_DAYS = 7;
/** A buyer's clock may run a little ahead; past this, the date of the link is not believed. */
const CLOCK_SKEW_MS = 5 * 60_000;

export type CodeGiven = {
  codigo?: string;
  via: 'LINK' | 'CODIGO_MOSTRADOR' | 'CODIGO_CHECKOUT';
  /** Only with LINK: when the buyer opened it. */
  linkVistoAt?: Date;
};

export type CaptureResult = { codigo: string; estado: 'CAPTURADA' | 'NO_VALIDA' };

/** The code as it is stored: no spaces around, upper case. '' when none was given. */
export function normalizeCode(raw: string | undefined | null): string {
  return (raw ?? '').trim().toUpperCase();
}

/** 3-20 letters or digits, already normalized. */
export function isCode(codigo: string): boolean {
  return /^[A-Z0-9]{3,20}$/.test(codigo);
}

/** BR-ADS-004: a link with no date, from the future or older than 7 days no longer counts. */
export function linkCounts(seenAt: Date | undefined, now: Date): boolean {
  if (!seenAt) return false;
  const age = now.getTime() - seenAt.getTime();
  return age >= -CLOCK_SKEW_MS && age <= LINK_DAYS * 86_400_000;
}

/**
 * SSD-ATR-001 / D-RED-15 — the only thing the ERP writes for the Red: which creator's code an
 * operation came with, inside that operation's transaction. A missing code (or a lapsed link) writes
 * nothing and returns undefined; one that is unknown, not ACTIVO or of another business is NO_VALIDA,
 * the same answer for all of them. Neither ever throws (BR-ATR-005). A database error does, and takes
 * the operation down with it (D-ADS-02 A).
 */
export async function captureAttribution(
  tx: CompanyScopedTx,
  businessId: string,
  origin: { tipo: 'CHECKOUT' | 'VENTA'; id: string },
  given: CodeGiven,
  now = new Date(),
): Promise<CaptureResult | undefined> {
  const codigo = normalizeCode(given.codigo);
  if (!codigo) return undefined;
  const byLink = given.via === 'LINK';
  if (byLink && !linkCounts(given.linkVistoAt, now)) return undefined;
  const code = isCode(codigo)
    ? await tx.attributionCode.findFirst({
        where: { businessId, codigo, estado: 'ACTIVO' },
        select: { id: true },
      })
    : null;
  if (!code) return { codigo: codigo.slice(0, 20), estado: 'NO_VALIDA' };
  await tx.attributionCapture.create({
    data: {
      businessId,
      origenTipo: origin.tipo,
      origenId: origin.id,
      codeId: code.id,
      via: given.via,
      linkVistoAt: byLink ? given.linkVistoAt : null,
    },
  });
  return { codigo, estado: 'CAPTURADA' };
}

/**
 * D-ATR-08 A — the paid checkout becomes an order: its capture goes with it, in the same transaction.
 * The code is not checked again: one captured while ACTIVO is honoured even if paused since
 * (BR-ATR-012).
 */
export async function passCheckoutCaptureToOrder(
  tx: CompanyScopedTx,
  businessId: string,
  checkoutId: string,
  pedidoId: string,
): Promise<void> {
  const capture = await tx.attributionCapture.findFirst({
    where: { businessId, origenTipo: 'CHECKOUT', origenId: checkoutId },
    select: { codeId: true, via: true, linkVistoAt: true, capturadoAt: true },
  });
  if (!capture) return;
  await tx.attributionCapture.create({
    data: { businessId, origenTipo: 'PEDIDO', origenId: pedidoId, ...capture },
  });
}
