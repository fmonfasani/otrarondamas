import { Injectable } from '@nestjs/common';
import {
  hasCanonicalPermission,
  holderOf,
  type Permission,
  WITH_STORED_ROLE,
} from '../authorization/canonical-permissions';
import { PrismaService } from '../prisma/prisma.service';

export type Due = { businessId: string; id: string };
export type CampaignNames = {
  comercio: { nombre: string; slug: string };
  campana: { nombre: string; desde: Date; hasta: Date };
};

/**
 * SSD-COL-001 R-RED-009 — the read-only port for what crosses businesses. It runs with the system
 * client, so it is in system-client-allowlist.json, and it never writes:
 *  - the names a creator sees of their own agreements (BR-COL-014: the business and the campaign's
 *    name and dates, never its objective or its other agreements);
 *  - who in a business may act on something, with the address to tell them;
 *  - what the daily pass has to move, in every business (each change is then made inside its own).
 */
@Injectable()
export class CollaborationReader {
  constructor(private readonly prisma: PrismaService) {}

  async campaignsOf(
    creadorUserId: string,
    agreementIds: string[],
  ): Promise<Map<string, CampaignNames>> {
    const rows = await this.prisma.campaignAgreement.findMany({
      where: { creadorUserId, id: { in: agreementIds } },
      select: {
        id: true,
        Empresa: { select: { nombre: true, slug: true } },
        Campaign: { select: { nombre: true, desde: true, hasta: true } },
      },
    });
    return new Map(rows.map((r) => [r.id, { comercio: r.Empresa, campana: r.Campaign }]));
  }

  /** The team members who hold a permission today, by their fixed or stored role. */
  async teamWith(businessId: string, permission: Permission) {
    const members = await this.prisma.membership.findMany({
      where: { businessId, status: 'ACTIVE' },
      select: {
        userId: true,
        role: true,
        ...WITH_STORED_ROLE,
        User: { select: { email: true, nombre: true, usuarioId: true } },
      },
    });
    return members
      .filter((m) => hasCanonicalPermission(holderOf(m), permission))
      .map(({ userId, User }) => ({ userId, ...User }));
  }

  /** Agreements accepted whose first day came. `today` is the day in Argentina. */
  toStart(today: string) {
    return this.prisma.$queryRaw<Due[]>`
      SELECT a."businessId", a."id" FROM "CampaignAgreement" a
      JOIN "AgreementTerms" t ON t."businessId" = a."businessId" AND t."agreementId" = a."id"
        AND t."version" = a."version"
      WHERE a."estado" = 'ACEPTADO' AND t."desde" <= ${today}::date
      LIMIT 500`;
  }

  /** BR-COL-009: agreements running with something not sent in time. */
  toExpire(today: string) {
    return this.prisma.$queryRaw<Due[]>`
      SELECT DISTINCT a."businessId", a."id" FROM "Deliverable" d
      JOIN "CampaignAgreement" a ON a."businessId" = d."businessId" AND a."id" = d."agreementId"
      WHERE d."estado" = 'PENDIENTE' AND d."fechaLimite" < ${today}::date AND a."estado" = 'EN_CURSO'
      LIMIT 500`;
  }

  /** BR-COL-012: campaigns past their last day; one waiting for its agreements, once they ended. */
  toClose(today: string) {
    return this.prisma.$queryRaw<Due[]>`
      SELECT c."businessId", c."id" FROM "Campaign" c
      WHERE (c."estado" = 'ABIERTA' AND c."hasta" < ${today}::date)
         OR (c."estado" = 'POR_CERRAR' AND NOT EXISTS (
              SELECT 1 FROM "CampaignAgreement" a
              WHERE a."businessId" = c."businessId" AND a."campaignId" = c."id"
                AND a."estado" IN ('PROPUESTO', 'ACEPTADO', 'EN_CURSO')))
      LIMIT 500`;
  }
}
