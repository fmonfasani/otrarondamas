import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { Month } from './settlement-rules';

type Source = { businessId: string; creadorUserId: string; agreementId: string; cuando: Date };
export type Fee = Source & { tipo: string; monto: Prisma.Decimal | null };
export type Sale = Source & { recordId: string; monto: Prisma.Decimal; porcentaje: Prisma.Decimal };
export type Return = Source & {
  recordId: string;
  eventId: string;
  antes: Prisma.Decimal;
  despues: Prisma.Decimal;
  porcentaje: Prisma.Decimal;
};
type Due = { businessId: string; id: string };
export const BATCH = 200;

/**
 * SSD-STL-001 R-RED-009 — the read-only port for what crosses businesses: what has no line yet in any
 * of them, the months to close, and the names of the businesses that owe a creator. It runs with the
 * system client, so it is in system-client-allowlist.json, and it never writes. As in the Attribution
 * (D-RED-17 A, there is no outbox), it looks for what is missing instead of keeping a mark.
 */
@Injectable()
export class SettlementReader {
  constructor(private readonly prisma: PrismaService) {}

  /** BR-STL-003: agreements fulfilled, on the day the last of their publications was approved. */
  fees() {
    return this.prisma.$queryRaw<Fee[]>`
      SELECT a."businessId", a."creadorUserId", a."id" AS "agreementId", t."honorarioTipo" AS "tipo",
             t."honorarioMonto" AS "monto",
             COALESCE((SELECT MAX(d."revisadoAt") FROM "Deliverable" d
                       WHERE d."businessId" = a."businessId" AND d."agreementId" = a."id"),
                      a."updatedAt") AS "cuando"
      FROM "CampaignAgreement" a
      JOIN "AgreementTerms" t ON t."businessId" = a."businessId" AND t."agreementId" = a."id"
        AND t."version" = a."version"
      WHERE a."estado" = 'CUMPLIDO' AND t."honorarioTipo" <> 'POR_VENTA'
        AND NOT EXISTS (SELECT 1 FROM "SettlementLine" l
                        WHERE l."businessId" = a."businessId" AND l."origenClave" = 'AGREEMENT:' || a."id")
      ORDER BY "cuando", a."id"
      LIMIT ${BATCH}`;
  }

  /**
   * BR-STL-004: attributed sales inside the days of an agreement that pays by sale. The days are the
   * ones the campaign measures (`measured` in collaboration-rules): its own, or up to the day it was
   * cut short. They are days of Argentina, three hours behind what is stored.
   */
  sales() {
    return this.prisma.$queryRaw<Sale[]>`
      SELECT * FROM (
        SELECT DISTINCT ON (r."businessId", r."id") r."businessId", r."creadorUserId",
               a."id" AS "agreementId", r."id" AS "recordId", r."montoAtribuido" AS "monto",
               t."honorarioPorcentaje" AS "porcentaje", r."createdAt" AS "cuando"
        FROM "CampaignAgreement" a
        JOIN "AgreementTerms" t ON t."businessId" = a."businessId" AND t."agreementId" = a."id"
          AND t."version" = a."version"
        JOIN "AttributionRecord" r ON r."businessId" = a."businessId" AND r."codeId" = a."codeId"
          AND r."createdAt" >= t."desde" + interval '3 hours'
          AND r."createdAt" < t."hasta" + interval '27 hours'
          AND (a."estado" NOT IN ('CANCELADO', 'INCUMPLIDO')
               OR (r."createdAt" - interval '3 hours')::date <= (a."updatedAt" - interval '3 hours')::date)
        WHERE a."estado" IN ('ACEPTADO', 'EN_CURSO', 'CUMPLIDO', 'CANCELADO', 'INCUMPLIDO')
          AND t."honorarioTipo" IN ('POR_VENTA', 'MIXTO')
          AND NOT EXISTS (SELECT 1 FROM "SettlementLine" l
                          WHERE l."businessId" = r."businessId" AND l."origenClave" = 'ATTR:' || r."id")
        ORDER BY r."businessId", r."id", a."aceptadoAt"
      ) s
      ORDER BY s."cuando", s."recordId"
      LIMIT ${BATCH}`;
  }

  /** Voided sales and returns of what already has its line, with what was left before and after. */
  returns() {
    return this.prisma.$queryRaw<Return[]>`
      SELECT s.*, s."antes" + s."quita" AS "despues"
      FROM (
        SELECT j."businessId", r."creadorUserId", l."agreementId", r."id" AS "recordId", j."eventId",
               j."createdAt" AS "cuando", t."honorarioPorcentaje" AS "porcentaje", j."monto" AS "quita",
               r."montoAtribuido" + COALESCE((
                 SELECT SUM(e."monto") FROM "AttributionAdjustment" e
                 WHERE e."businessId" = j."businessId" AND e."recordId" = j."recordId"
                   AND (e."createdAt", e."id") < (j."createdAt", j."id")), 0) AS "antes"
        FROM "AttributionAdjustment" j
        JOIN "AttributionRecord" r ON r."businessId" = j."businessId" AND r."id" = j."recordId"
        JOIN "SettlementLine" l ON l."businessId" = j."businessId" AND l."origenClave" = 'ATTR:' || r."id"
        JOIN "CampaignAgreement" a ON a."businessId" = l."businessId" AND a."id" = l."agreementId"
        JOIN "AgreementTerms" t ON t."businessId" = a."businessId" AND t."agreementId" = a."id"
          AND t."version" = a."version"
        WHERE NOT EXISTS (SELECT 1 FROM "SettlementLine" x
                          WHERE x."businessId" = j."businessId" AND x."origenClave" = 'REV:' || j."eventId")
      ) s
      ORDER BY s."cuando", s."eventId"
      LIMIT ${BATCH}`;
  }

  /** Accounts of months before this one, the oldest first: what one leaves over goes to the next. */
  toClose({ anio, mes }: Month) {
    return this.prisma.settlement.findMany({
      where: { estado: 'ABIERTA', OR: [{ anio: { lt: anio } }, { anio, mes: { lt: mes } }] },
      select: { businessId: true, id: true },
      orderBy: [{ anio: 'asc' }, { mes: 'asc' }, { id: 'asc' }],
      take: BATCH,
    });
  }

  /** §25: accounts with something to pay that nobody was told about. */
  toTell() {
    return this.prisma.$queryRaw<Due[]>`
      SELECT s."businessId", s."id" FROM "Settlement" s
      WHERE s."estado" = 'A_PAGAR'
        AND NOT EXISTS (SELECT 1 FROM "AuditLog" t WHERE t."businessId" = s."businessId"
                        AND t."accion" = 'LIQUIDACION_AVISO' AND t."entidadId" = s."id")
      ORDER BY s."anio", s."mes", s."id"
      LIMIT ${BATCH}`;
  }

  /** §32: still to be paid 30 days after they were told. Once each. */
  toRemind(now: Date) {
    const since = new Date(now.getTime() - 30 * 24 * 3_600_000);
    return this.prisma.$queryRaw<Due[]>`
      SELECT s."businessId", s."id" FROM "Settlement" s
      WHERE s."estado" = 'A_PAGAR'
        AND EXISTS (SELECT 1 FROM "AuditLog" t WHERE t."businessId" = s."businessId"
                    AND t."accion" = 'LIQUIDACION_AVISO' AND t."entidadId" = s."id"
                    AND t."fechaHora" < ${since})
        AND NOT EXISTS (SELECT 1 FROM "AuditLog" t WHERE t."businessId" = s."businessId"
                        AND t."accion" = 'LIQUIDACION_RECORDATORIO' AND t."entidadId" = s."id")
      ORDER BY s."anio", s."mes", s."id"
      LIMIT ${BATCH}`;
  }

  /** The name of each business that has an account with this creator. */
  async businessesOf(creadorUserId: string, ids: string[]) {
    const rows = await this.prisma.empresa.findMany({
      where: { id: { in: ids }, Settlement: { some: { creadorUserId } } },
      select: { id: true, nombre: true, slug: true },
    });
    return new Map(rows.map(({ id, ...names }) => [id, names]));
  }
}
