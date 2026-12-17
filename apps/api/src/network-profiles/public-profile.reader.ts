import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * SSD-PRF-001 R-RED-009 — the read-only port for what crosses people: the public profile by
 * @alias and whether an alias is free on the platform. It runs with the system client (it must see
 * rows of other people, which their lock hides), so it is in system-client-allowlist.json, and it
 * selects ONLY the public columns (§7.2) of ACTIVO + PUBLICO profiles. It never writes.
 */
@Injectable()
export class PublicProfileReader {
  constructor(private readonly prisma: PrismaService) {}

  /** §7.2: alias, name, bio, area, active badges, month of joining. Null for anything else. */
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
          select: { UserCapability: { where: { estado: 'ACTIVA' }, select: { tipo: true } } },
        },
      },
    });
    if (!profile) return null;
    return {
      alias: profile.alias,
      nombreVisible: profile.nombreVisible,
      bio: profile.bio,
      zona:
        profile.zonaProvincia || profile.zonaLocalidad
          ? { provincia: profile.zonaProvincia, localidad: profile.zonaLocalidad }
          : null,
      insignias: profile.User.UserCapability.map((c) => c.tipo).sort((a, b) => a.localeCompare(b)),
      miembroDesde: profile.createdAt.toISOString().slice(0, 7),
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

  /** D-PRF-04 A: the store slug can be the alias of one of that store's owners. */
  async ownsStore(userId: string, businessId: string): Promise<boolean> {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, businessId, role: 'OWNER', status: 'ACTIVE' },
      select: { id: true },
    });
    return Boolean(membership);
  }
}
