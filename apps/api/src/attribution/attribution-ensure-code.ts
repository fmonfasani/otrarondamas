import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { normalizeCode } from './attribution-capture';

type Client = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Tx = Parameters<Parameters<Client['$transaction']>[0]>[0];

/** A code made from the creator's @alias; `n` > 0 tries another when it is taken. */
export function codeFromAlias(alias: string, n = 0): string {
  const clean = normalizeCode(alias).replaceAll(/[^A-Z0-9]/g, '');
  const base = clean.length < 3 ? `RED${clean}` : clean;
  const tail = n ? String(n + 1) : '';
  return base.slice(0, 20 - tail.length) + tail;
}

/**
 * D-COL-06 A — the code that measures an accepted agreement: the one the pair already has, or a new
 * one. Agreeing counts as accepting it (D-ATR-01), so a proposed code becomes ACTIVO; one the business
 * paused stays paused. Runs inside the transaction that accepts.
 */
export async function ensureCode(
  tx: Tx,
  pair: { businessId: string; creadorUserId: string; alias: string },
  /** Who asked for the agreement, and who is accepting it now (null when it is the creator). */
  by: { creadoPorUsuarioId: string; usuarioId: string | null },
  now = new Date(),
): Promise<string> {
  const { businessId, creadorUserId } = pair;
  const current = await tx.attributionCode.findFirst({
    where: { creadorUserId, estado: { not: 'BAJA' } },
    select: { id: true, codigo: true, estado: true },
  });
  if (current && current.estado !== 'PROPUESTO') return current.id;
  let id = current?.id;
  let codigo = current?.codigo;
  if (id) {
    await tx.attributionCode.updateMany({
      where: { id },
      data: { estado: 'ACTIVO', aceptadoAt: now },
    });
  } else {
    let n = 0;
    codigo = codeFromAlias(pair.alias);
    while (await tx.attributionCode.count({ where: { codigo } })) {
      codigo = codeFromAlias(pair.alias, ++n);
    }
    ({ id } = await tx.attributionCode.create({
      data: {
        businessId,
        creadorUserId,
        codigo,
        estado: 'ACTIVO',
        aceptadoAt: now,
        creadoPorUsuarioId: by.creadoPorUsuarioId,
      },
      select: { id: true },
    }));
  }
  await recordAudit(tx, businessId, by.usuarioId, {
    accion: 'ATRIBUCION_CODIGO_ACEPTADO',
    entidad: 'AttributionCode',
    entidadId: id,
    despues: { codigo, estado: 'ACTIVO', por: 'acuerdo' },
  });
  return id;
}
