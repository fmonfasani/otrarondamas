import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PORTFOLIO_CARD, photoOfVersion, portfolioCard } from './portfolio-card';
import { INSTAGRAM_CARD, NETWORKS_ORDER, instagramCard } from './instagram-card';

/** The PUBLICADO showcase of an ACTIVA creator with a public profile (BR-CRE-001/010). */
const visibleShowcase = (alias: string) =>
  ({
    estado: 'PUBLICADO',
    User: {
      NetworkProfile: { is: { alias, visibilidad: 'PUBLICO', estado: 'ACTIVO' } },
      UserCapability: { some: { tipo: 'CREADOR', estado: 'ACTIVA' } },
    },
  }) satisfies Prisma.CreatorProfileWhereInput;

/**
 * SSD-PRF-001 R-RED-009 — the read-only port for what crosses people: the public profile by
 * @alias and whether an alias is free on the platform. It runs with the system client (it must see
 * rows of other people, which their lock hides), so it is in system-client-allowlist.json, and it
 * selects ONLY the public columns (§7.2) of ACTIVO + PUBLICO profiles. It never writes.
 */
@Injectable()
export class PublicProfileReader {
  constructor(private readonly prisma: PrismaService) {}

  /** §7.2: alias, name, bio, area, active badges, month of joining (+ the published showcase). */
  async byAlias(alias: string) {
    const profile = await this.prisma.networkProfile.findFirst({
      where: { alias, visibilidad: 'PUBLICO', estado: 'ACTIVO' },
      select: {
        alias: true,
        nombreVisible: true,
        bio: true,
        zonaProvincia: true,
        zonaLocalidad: true,
        createdAt: true,
        User: {
          select: {
            UserCapability: { where: { estado: 'ACTIVA' }, select: { tipo: true } },
            CreatorProfile: {
              select: {
                estado: true,
                titular: true,
                presentacion: true,
                aceptaPropuestas: true,
                CreatorRubro: { select: { Rubro: { select: { id: true, nombre: true } } } },
                CreatorSocialLink: {
                  select: {
                    red: true,
                    url: true,
                    seguidoresDeclarados: true,
                    declaradoAt: true,
                    verificadoAt: true,
                  },
                  orderBy: NETWORKS_ORDER,
                },
                CreatorInstagram: { select: INSTAGRAM_CARD },
                CreatorService: {
                  where: { activo: true },
                  select: {
                    titulo: true,
                    descripcion: true,
                    formato: true,
                    precioDesde: true,
                    moneda: true,
                    plazoDias: true,
                  },
                  orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }],
                },
                CreatorPortfolioItem: {
                  select: PORTFOLIO_CARD,
                  orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }],
                },
              },
            },
          },
        },
      },
    });
    if (!profile) return null;
    const insignias = profile.User.UserCapability.map((c) => c.tipo);
    const showcase = profile.User.CreatorProfile;
    // SSD-CRE-001 BR-CRE-001/010: only a PUBLICADO showcase of an ACTIVA creator. Blocks, ids and
    // photo keys never leave; followers are shown as declared, or as Instagram gave them, with
    // their date (BR-CRE-003).
    const creador =
      showcase?.estado === 'PUBLICADO' && insignias.includes('CREADOR')
        ? {
            titular: showcase.titular,
            presentacion: showcase.presentacion,
            aceptaPropuestas: showcase.aceptaPropuestas,
            rubros: showcase.CreatorRubro.map((r) => r.Rubro),
            redes: showcase.CreatorSocialLink,
            instagram: showcase.CreatorInstagram && instagramCard(showcase.CreatorInstagram),
            servicios: showcase.CreatorService.map((x) => ({
              ...x,
              precioDesde: x.precioDesde?.toFixed(2) ?? null,
            })),
            portfolio: showcase.CreatorPortfolioItem.map(portfolioCard),
          }
        : null;
    return {
      alias: profile.alias,
      nombreVisible: profile.nombreVisible,
      bio: profile.bio,
      zona:
        profile.zonaProvincia || profile.zonaLocalidad
          ? { provincia: profile.zonaProvincia, localidad: profile.zonaLocalidad }
          : null,
      insignias: insignias.sort((a, b) => a.localeCompare(b)),
      miembroDesde: profile.createdAt.toISOString().slice(0, 7),
      creador,
    };
  }

  /**
   * Who holds an alias, if anyone: a profile, a reservation still running (D-PRF-03), or a store
   * slug (D-PRF-04, allowed only to an owner of that store). Only the owner's userId is returned
   * to the service, never to the client.
   */
  async aliasHolder(alias: string, now: Date) {
    const [profile, reserved, store] = await Promise.all([
      this.prisma.networkProfile.findUnique({ where: { alias }, select: { userId: true } }),
      this.prisma.aliasHistorial.findUnique({
        where: { alias },
        select: { userId: true, liberaAt: true },
      }),
      this.prisma.empresa.findFirst({
        where: { slug: { equals: alias, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);
    return {
      profileUserId: profile?.userId ?? null,
      reservedFor: reserved && reserved.liberaAt > now ? reserved.userId : null,
      storeId: store?.id ?? null,
    };
  }

  /** The photo of the Instagram connected to a showcase that anyone can see (same rule as above). */
  async instagramPhoto(alias: string) {
    const found = await this.prisma.creatorInstagram.findFirst({
      where: { CreatorProfile: visibleShowcase(alias) },
      select: { fotoKey: true },
    });
    return found?.fotoKey ?? null;
  }

  /** D-CRE-08: a photo of the portfolio of a showcase that anyone can see, by its version. */
  async portfolioPhoto(alias: string, version: string) {
    const items = await this.prisma.creatorPortfolioItem.findMany({
      where: { tipo: 'FOTO', CreatorProfile: visibleShowcase(alias) },
      select: { fotoKey: true },
    });
    return photoOfVersion(items, version);
  }

  /** Who connected this Instagram, by either of Meta's two ids: only for Meta's own notices. */
  async instagramOwner(metaId: string) {
    const found = await this.prisma.creatorInstagram.findFirst({
      where: { OR: [{ instagramId: metaId }, { appUserId: metaId }] },
      select: { userId: true },
    });
    return found?.userId ?? null;
  }

  /** Whose Instagram was last read before `before` and can still be read, the oldest first. */
  async instagramDue(before: Date, now: Date) {
    const rows = await this.prisma.creatorInstagram.findMany({
      where: {
        actualizadoAt: { lt: before },
        tokenVenceAt: { gt: now },
        CreatorProfile: {
          User: { UserCapability: { some: { tipo: 'CREADOR', estado: 'ACTIVA' } } },
        },
      },
      select: { userId: true },
      orderBy: { actualizadoAt: 'asc' },
    });
    return rows.map((r) => r.userId);
  }

  /** D-PRF-04 A: the store slug can be the alias of one of that store's owners. */
  async ownsStore(userId: string, businessId: string): Promise<boolean> {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, businessId, role: 'OWNER', status: 'ACTIVE' },
      select: { id: true },
    });
    return Boolean(membership);
  }
}
