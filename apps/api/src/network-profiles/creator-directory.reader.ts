import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { blockedByPerson } from '../store-blocks/blocks';
import { NETWORKS_ORDER } from './instagram-card';

export const PAGE_SIZE = 20;

export type DirectoryFilters = {
  rubro?: string;
  provincia?: string;
  localidad?: string;
  red?: string;
  q?: string;
  /** Only these creators (the business's favorites). */
  soloUserIds?: string[];
  page: number;
};

/**
 * SSD-CRE-001 §8.2 / R-RED-009 — the read-only port businesses use to find creators. It must see
 * the showcases of every person (their lock hides them), so it runs with the system client and is
 * in system-client-allowlist.json. It answers only what BR-CRE-010 lets a business see: PUBLICADO
 * showcases of ACTIVO + PUBLICO profiles with the CREADOR capability ACTIVA, never those that
 * blocked this business (D-CRE-07: the business just does not find them). It never writes.
 */
@Injectable()
export class CreatorDirectoryReader {
  constructor(private readonly prisma: PrismaService) {}

  /** BR-CRE-010 + D-CRE-07 as one filter. */
  private visibleTo(businessId: string): Prisma.CreatorProfileWhereInput {
    return {
      estado: 'PUBLICADO',
      NOT: { User: blockedByPerson(businessId) },
      User: {
        NetworkProfile: { is: { visibilidad: 'PUBLICO', estado: 'ACTIVO' } },
        UserCapability: { some: { tipo: 'CREADOR', estado: 'ACTIVA' } },
      },
    };
  }

  /**
   * The list. BR-CRE-011: rubro and zone are filters, then the most recently updated showcase
   * first; no quality ranking and no score of people.
   */
  async search(businessId: string, f: DirectoryFilters) {
    const q = f.q?.trim();
    const zone: Prisma.NetworkProfileWhereInput = {
      ...(f.provincia ? { zonaProvincia: { equals: f.provincia, mode: 'insensitive' } } : {}),
      ...(f.localidad ? { zonaLocalidad: { equals: f.localidad, mode: 'insensitive' } } : {}),
    };
    const where: Prisma.CreatorProfileWhereInput = {
      AND: [
        this.visibleTo(businessId),
        ...(f.soloUserIds ? [{ userId: { in: f.soloUserIds } }] : []),
        ...(f.rubro ? [{ CreatorRubro: { some: { rubroId: f.rubro } } }] : []),
        ...(f.red ? [{ CreatorSocialLink: { some: { red: f.red } } }] : []),
        ...(Object.keys(zone).length ? [{ User: { NetworkProfile: { is: zone } } }] : []),
        ...(q
          ? [
              {
                OR: [
                  { titular: { contains: q, mode: 'insensitive' as const } },
                  {
                    User: {
                      NetworkProfile: {
                        is: {
                          OR: [
                            { alias: { contains: q.replace(/^@/, '').toLowerCase() } },
                            { nombreVisible: { contains: q, mode: 'insensitive' as const } },
                          ],
                        },
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.creatorProfile.count({ where }),
      this.prisma.creatorProfile.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { userId: 'asc' }],
        skip: (f.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          userId: true,
          titular: true,
          aceptaPropuestas: true,
          User: {
            select: {
              NetworkProfile: {
                select: {
                  alias: true,
                  nombreVisible: true,
                  zonaProvincia: true,
                  zonaLocalidad: true,
                },
              },
            },
          },
          CreatorRubro: { select: { Rubro: { select: { id: true, nombre: true } } } },
          CreatorSocialLink: {
            select: { red: true, seguidoresDeclarados: true, verificadoAt: true },
            orderBy: NETWORKS_ORDER,
          },
          CreatorService: { where: { activo: true }, select: { precioDesde: true } },
        },
      }),
    ]);
    return {
      total,
      rows: rows.map((r) => {
        const prices = r.CreatorService.flatMap((s) => (s.precioDesde ? [s.precioDesde] : []));
        const min = prices.reduce<Prisma.Decimal | null>((m, p) => (m && m.lte(p) ? m : p), null);
        const max = prices.reduce<Prisma.Decimal | null>((m, p) => (m && m.gte(p) ? m : p), null);
        const profile = r.User.NetworkProfile;
        return {
          userId: r.userId,
          alias: profile?.alias ?? '',
          nombreVisible: profile?.nombreVisible ?? '',
          zona:
            profile?.zonaProvincia || profile?.zonaLocalidad
              ? { provincia: profile.zonaProvincia, localidad: profile.zonaLocalidad }
              : null,
          titular: r.titular,
          aceptaPropuestas: r.aceptaPropuestas,
          rubros: r.CreatorRubro.map((x) => x.Rubro),
          redes: r.CreatorSocialLink,
          precios: min && max ? { desde: min.toFixed(2), hasta: max.toFixed(2) } : null,
        };
      }),
    };
  }

  /** The creator behind an alias, only when this business may see them; null otherwise. */
  async visibleCreator(businessId: string, alias: string) {
    const found = await this.visible(businessId, alias);
    return found?.userId ?? null;
  }

  /** The visible creator and whether they take proposals (BR-CRE-008); null otherwise. */
  async visible(businessId: string, alias: string) {
    return this.prisma.creatorProfile.findFirst({
      where: { AND: [this.visibleTo(businessId), { User: { NetworkProfile: { is: { alias } } } }] },
      select: { userId: true, aceptaPropuestas: true },
    });
  }

  /** Whose alias it is, whatever its state: only to let a business drop its own favorite. */
  async aliasOwner(alias: string) {
    const profile = await this.prisma.networkProfile.findUnique({
      where: { alias },
      select: { userId: true },
    });
    return profile?.userId ?? null;
  }
}
