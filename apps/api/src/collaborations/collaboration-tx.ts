import { Prisma } from '@prisma/client';
import { recordAudit, type AuditAction } from '../auditoria/audit-catalog';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { conflict, LIVE } from './collaboration-rules';

export type Client = ReturnType<CompanyScopedPrismaService['forCompany']>;
export type Tx = Parameters<Parameters<Client['$transaction']>[0]>[0];

/** PostgreSQL gave up one of two transactions at once: as Prisma tells it, or from raw SQL. */
function lostTheRace(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return (
    error.code === 'P2034' ||
    error.code === 'P2002' ||
    (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.code)))
  );
}

/**
 * §30: the checks that read other rows (windows that overlap, a code that is taken) and the write
 * they allow, as if nobody else were writing. Tried again when another one won: the second time the
 * checks see what the other wrote, and answer with their own message.
 */
export async function serializable<T>(db: Client, run: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(run, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!lostTheRace(error)) throw error;
      if (attempt === 4) {
        throw conflict('REINTENTAR', 'Alguien más lo está cambiando. Probá de nuevo.');
      }
    }
  }
}

export const audit = (
  tx: Tx,
  businessId: string,
  usuarioId: string | null,
  entidad: 'Campaign' | 'CampaignAgreement' | 'Deliverable',
  entidadId: string,
  accion: AuditAction,
  despues?: object,
  motivo?: string,
) => recordAudit(tx, businessId, usuarioId, { accion, entidad, entidadId, despues, motivo });

/**
 * BR-COL-012: closes a campaign past its last day if its agreements ended, or leaves it waiting for
 * them. Also called when an agreement ends, for the campaign that was waiting.
 */
export async function settleCampaign(tx: Tx, businessId: string, id: string, past: boolean) {
  const alive = await tx.campaignAgreement.count({
    where: { campaignId: id, estado: { in: LIVE } },
  });
  const estado = alive ? 'POR_CERRAR' : 'CERRADA';
  const { count } = await tx.campaign.updateMany({
    where: {
      id,
      estado: {
        in: (past ? ['ABIERTA', 'POR_CERRAR'] : ['POR_CERRAR']).filter((e) => e !== estado),
      },
    },
    data: { estado },
  });
  if (count) {
    await audit(
      tx,
      businessId,
      null,
      'Campaign',
      id,
      alive ? 'CAMPANA_POR_CERRAR' : 'CAMPANA_CERRADA',
      { estado },
    );
  }
  return count > 0;
}

/** Every change takes its campaign first and its agreement after: two of them never wait crosswise. */
export const lockCampaign = (tx: Tx, businessId: string, id: string) =>
  tx.$queryRaw`SELECT "id" FROM "Campaign"
    WHERE "businessId" = ${businessId} AND "id" = ${id} FOR UPDATE`;
export const lockAgreement = (tx: Tx, businessId: string, id: string) =>
  tx.$queryRaw`SELECT "id" FROM "CampaignAgreement"
    WHERE "businessId" = ${businessId} AND "id" = ${id} FOR UPDATE`;
