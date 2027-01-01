import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PrismaService } from '../prisma/prisma.service';

type Due = { id: string; businessId: string; codigo: string; baja: boolean };

/** What stops a creator from selling: their capability not ACTIVA, or their profile suspended. */
const STOPPED = Prisma.sql`(
  EXISTS (SELECT 1 FROM "UserCapability" u
          WHERE u."userId" = c."creadorUserId" AND u."tipo" = 'CREADOR' AND u."estado" <> 'ACTIVA')
  OR EXISTS (SELECT 1 FROM "NetworkProfile" p
             WHERE p."userId" = c."creadorUserId" AND p."estado" = 'SUSPENDIDO'))`;

/** What ends their codes: they blocked the business (D-ATR-09 A) or deleted their account. */
const ENDED = Prisma.sql`(
  EXISTS (SELECT 1 FROM "Comprador" b JOIN "TiendaBloqueada" t ON t."compradorId" = b."id"
          WHERE b."userId" = c."creadorUserId" AND t."comercioId" = c."businessId")
  OR EXISTS (SELECT 1 FROM "NetworkProfile" p
             WHERE p."userId" = c."creadorUserId" AND p."estado" = 'ANONIMIZADO'))`;

/**
 * SSD-ATR-001 BR-ATR-014 and BR-ATR-017 — the codes follow what their creator decides outside any
 * business: pausing their capability pauses them, blocking a store or deleting the account ends
 * them. Called right when it happens, and by the recorder's sweep in case that call was lost.
 *
 * Only finding them needs the system client (ADR-DAT-019: the person's tables and the blocks are
 * hidden from a business); each change is written inside its own business. The business is not told
 * why (a block is never revealed).
 */
@Injectable()
export class AttributionUpkeepService {
  private readonly logger = new Logger(AttributionUpkeepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly prismaFactory: CompanyScopedPrismaService,
  ) {}

  /** Of one creator, or of everybody. Never throws: the sweep tries again. */
  async run(creadorUserId?: string): Promise<number> {
    let changed = 0;
    try {
      const due = await this.prisma.$queryRaw<Due[]>`
        SELECT c."id", c."businessId", c."codigo", ${ENDED} AS "baja"
        FROM "AttributionCode" c
        WHERE c."estado" <> 'BAJA'
          ${creadorUserId ? Prisma.sql`AND c."creadorUserId" = ${creadorUserId}` : Prisma.empty}
          AND (${ENDED} OR (c."estado" = 'ACTIVO' AND ${STOPPED}))
        LIMIT 500`;
      for (const code of due) if (await this.apply(code)) changed += 1;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'attribution.upkeep.failed', error: String(error).slice(0, 200) }),
      );
    }
    return changed;
  }

  /** The same for a buyer account, which may have no person behind it. */
  async runForBuyer(compradorId: string) {
    const buyer = await this.prisma.comprador
      .findUnique({ where: { id: compradorId }, select: { userId: true } })
      .catch(() => null);
    return buyer?.userId ? this.run(buyer.userId) : 0;
  }

  /** Whether a paused code may go back to ACTIVO. */
  async canSell(creadorUserId: string): Promise<boolean> {
    const [row] = await this.prisma.$queryRaw<{ stopped: boolean }[]>`
      SELECT ${STOPPED} AS "stopped" FROM (SELECT ${creadorUserId}::text AS "creadorUserId") c`;
    return !row?.stopped;
  }

  private async apply(code: Due) {
    const estado = code.baja ? 'BAJA' : 'PAUSADO';
    return this.prismaFactory.forCompany(code.businessId).$transaction(async (tx) => {
      const { count } = await tx.attributionCode.updateMany({
        where: { id: code.id, estado: code.baja ? { not: 'BAJA' } : 'ACTIVO' },
        data: { estado },
      });
      if (count !== 1) return false;
      await recordAudit(tx, code.businessId, null, {
        accion: code.baja ? 'ATRIBUCION_CODIGO_BAJA' : 'ATRIBUCION_CODIGO_PAUSADO',
        entidad: 'AttributionCode',
        entidadId: code.id,
        despues: { codigo: code.codigo, estado },
      });
      return true;
    });
  }
}
