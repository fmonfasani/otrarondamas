import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** At most this many sales of each business are listed one by one; the totals count them all. */
const DETAIL = 50;

/**
 * SSD-ATR-001 R-RED-009 — the read-only port for what crosses businesses or people: a creator's own
 * codes and results in every business, and the @alias behind a business's codes. It runs with the
 * system client, so it is in system-client-allowlist.json; every query is limited to the creator the
 * caller authenticated, or to the people already in that business's codes. BR-ATR-013: nothing of the
 * buyer, the sale's number or its products is even selected. It never writes.
 */
@Injectable()
export class AttributionPersonReader {
  constructor(private readonly prisma: PrismaService) {}

  /** ATR-V04: proposals first, then the newest. */
  async codesOf(creadorUserId: string) {
    const rows = await this.prisma.attributionCode.findMany({
      where: { creadorUserId },
      select: {
        id: true,
        businessId: true,
        codigo: true,
        estado: true,
        aceptadoAt: true,
        createdAt: true,
        Empresa: { select: { nombre: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(({ Empresa, createdAt, ...code }) => ({
      ...code,
      propuestoAt: createdAt,
      comercio: Empresa,
    }));
  }

  /** A code only if it is this creator's. */
  ownCode(creadorUserId: string, businessId: string, id: string) {
    return this.prisma.attributionCode.findFirst({
      where: { id, businessId, creadorUserId },
      select: { id: true, codigo: true, estado: true },
    });
  }

  /** The creator's own account in the App Cliente, to tell them about a proposal. */
  accountOf(userId: string) {
    return this.prisma.comprador.findFirst({
      where: { userId, activo: true },
      select: { id: true, nombre: true, email: true, emailVerificadoAt: true },
    });
  }

  async isActiveCreator(userId: string): Promise<boolean> {
    return (
      (await this.prisma.userCapability.count({
        where: {
          userId,
          tipo: 'CREADOR',
          estado: 'ACTIVA',
          User: { NetworkProfile: { is: { estado: 'ACTIVO' } } },
        },
      })) > 0
    );
  }

  /** ATR-V05 (D-ATR-05 A): amount, date and state of each sale, by business. */
  async recordsOf(creadorUserId: string, from: Date, to: Date) {
    const rows = await this.prisma.attributionRecord.findMany({
      where: { creadorUserId, createdAt: { gte: from, lt: to } },
      select: {
        businessId: true,
        codeId: true,
        montoAtribuido: true,
        estado: true,
        createdAt: true,
        AttributionAdjustment: { select: { monto: true } },
        Empresa: { select: { nombre: true, slug: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const byBusiness = new Map<string, typeof rows>();
    for (const row of rows) {
      byBusiness.set(row.businessId, [...(byBusiness.get(row.businessId) ?? []), row]);
    }
    return [...byBusiness.values()].map((records) => ({
      comercio: records[0].Empresa,
      records,
      detalle: records.slice(0, DETAIL),
    }));
  }

  /** The alias now of each creator, whatever their profile's state; null once the account is gone. */
  async aliasesOf(userIds: string[]): Promise<Map<string, string | null>> {
    const rows = await this.prisma.networkProfile.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, alias: true, estado: true },
    });
    return new Map(rows.map((r) => [r.userId, r.estado === 'ANONIMIZADO' ? null : r.alias]));
  }
}
