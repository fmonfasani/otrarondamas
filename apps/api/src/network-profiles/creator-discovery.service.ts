import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MessagingService } from '../messaging/messaging.service';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  CreatorDirectoryReader,
  PAGE_SIZE,
  type DirectoryFilters,
} from './creator-directory.reader';
import { PublicProfileReader } from './public-profile.reader';
import { normalizeAlias } from './profile-rules';

/**
 * SSD-CRE-001 §8.2 — what a business sees of the creators: the discovery list, a showcase and
 * its own favorites. Who may be seen comes from CreatorDirectoryReader (BR-CRE-010, D-CRE-07);
 * the favorites are the business's own rows, under its lock (BR-CRE-012: the creator never
 * learns who saved them). No person id leaves this service: businesses address creators by alias.
 */
@Injectable()
export class CreatorDiscoveryService {
  constructor(
    private readonly directory: CreatorDirectoryReader,
    private readonly profiles: PublicProfileReader,
    private readonly companies: CompanyScopedPrismaService,
    private readonly messaging: MessagingService,
  ) {}

  private async favoriteIds(businessId: string): Promise<Set<string>> {
    const rows = await this.companies
      .forCompany(businessId)
      .creatorBookmark.findMany({ select: { creadorUserId: true } });
    return new Set(rows.map((r) => r.creadorUserId));
  }

  async search(
    businessId: string,
    filters: Omit<DirectoryFilters, 'soloUserIds'>,
    onlyFavorites = false,
  ) {
    const favorites = await this.favoriteIds(businessId);
    const { total, rows } = await this.directory.search(businessId, {
      ...filters,
      ...(onlyFavorites ? { soloUserIds: [...favorites] } : {}),
    });
    return {
      total,
      pagina: filters.page,
      porPagina: PAGE_SIZE,
      creadores: rows.map(({ userId, ...row }) => ({ ...row, favorito: favorites.has(userId) })),
    };
  }

  /** A blocked, hidden or missing creator is the same 404 (D-CRE-07: the block is never told). */
  private async creatorOf(businessId: string, rawAlias: string) {
    const alias = normalizeAlias(rawAlias);
    const userId = await this.directory.visibleCreator(businessId, alias);
    if (!userId) throw new NotFoundException('Este creador no existe o no está visible.');
    return { alias, userId };
  }

  async showcase(businessId: string, rawAlias: string) {
    const { alias, userId } = await this.creatorOf(businessId, rawAlias);
    const [profile, favorites] = await Promise.all([
      this.profiles.byAlias(alias),
      this.favoriteIds(businessId),
    ]);
    if (!profile?.creador) throw new NotFoundException('Este creador no existe o no está visible.');
    return { ...profile, favorito: favorites.has(userId) };
  }

  /**
   * §7 «Contactar» (D-CRE-03 B): opens or reuses the business's chat with the creator. A blocked,
   * hidden or missing creator is the same 404 (D-CRE-07); one not taking proposals is 409
   * (BR-CRE-008); more than 20 new creators a day is 429 (D-CRE-04, in MessagingService).
   */
  async contact(user: AuthenticatedUser, businessId: string, rawAlias: string) {
    const creator = await this.directory.visible(businessId, normalizeAlias(rawAlias));
    if (!creator) throw new NotFoundException('Este creador no existe o no está visible.');
    if (!creator.aceptaPropuestas) {
      throw new ConflictException({
        code: 'NO_ACEPTA_PROPUESTAS',
        message: 'Este creador no está tomando propuestas por ahora.',
      });
    }
    return this.messaging.openCreatorConversation(user, creator.userId);
  }

  async addFavorite(businessId: string, rawAlias: string) {
    const { userId } = await this.creatorOf(businessId, rawAlias);
    try {
      // The company-scope extension writes this business's id; the client never sends it.
      await this.companies
        .forCompany(businessId)
        .creatorBookmark.create({ data: { businessId, creadorUserId: userId } });
    } catch (error) {
      const repeated =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!repeated) throw error;
    }
    return { favorito: true };
  }

  /** Removing works even if the creator is no longer visible (it is the business's own row). */
  async removeFavorite(businessId: string, rawAlias: string) {
    const alias = normalizeAlias(rawAlias);
    const db = this.companies.forCompany(businessId);
    const owner = await this.directory.aliasOwner(alias);
    if (owner) await db.creatorBookmark.deleteMany({ where: { creadorUserId: owner } });
    return { favorito: false };
  }
}
