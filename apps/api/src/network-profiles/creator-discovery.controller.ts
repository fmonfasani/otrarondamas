import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  DefaultValuePipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { CreatorDiscoveryService } from './creator-discovery.service';
import { REDES } from './creator-rules';

const text = (raw: string | undefined, max = 80) => raw?.trim().slice(0, max) || undefined;

/**
 * SSD-CRE-001 §8.2 — the business side of the creators (panel, staff session). The business
 * comes from the user's active Membership, never from the request.
 *   GET    /red/creadores?rubro&provincia&localidad&red&q&favoritos&page   CREATORS_VIEW
 *   GET    /red/creadores/:alias                                           CREATORS_VIEW
 *   POST   /red/creadores/:alias/favorito · DELETE                          CREATORS_MANAGE
 *   POST   /red/creadores/:alias/contactar                                 CREATORS_MANAGE
 */
@ApiTags('red-creadores-panel')
@ApiBearerAuth()
@Controller('red/creadores')
export class CreatorDiscoveryController {
  constructor(
    private readonly discovery: CreatorDiscoveryService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async businessOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CREATORS_VIEW')
  @Get()
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('rubro') rubro?: string,
    @Query('provincia') provincia?: string,
    @Query('localidad') localidad?: string,
    @Query('red') red?: string,
    @Query('q') q?: string,
    @Query('favoritos') favoritos?: string,
  ) {
    const upperRed = red?.toUpperCase();
    return this.discovery.search(
      await this.businessOf(user),
      {
        page: Math.min(Math.max(page, 1), 500),
        rubro: text(rubro, 40),
        provincia: text(provincia),
        localidad: text(localidad),
        red: (REDES as readonly string[]).includes(upperRed ?? '') ? upperRed : undefined,
        q: text(q),
      },
      favoritos === '1' || favoritos === 'true',
    );
  }

  @CanonicalPermission('CREATORS_VIEW')
  @Get(':alias')
  async showcase(@CurrentUser() user: AuthenticatedUser, @Param('alias') alias: string) {
    return this.discovery.showcase(await this.businessOf(user), alias);
  }

  /** §7: opens or reuses the chat with the creator → { conversationId, nueva }. */
  @CanonicalPermission('CREATORS_MANAGE')
  @Post(':alias/contactar')
  @HttpCode(HttpStatus.OK)
  async contact(@CurrentUser() user: AuthenticatedUser, @Param('alias') alias: string) {
    return this.discovery.contact(user, await this.businessOf(user), alias);
  }

  @CanonicalPermission('CREATORS_MANAGE')
  @Post(':alias/favorito')
  @HttpCode(HttpStatus.OK)
  async addFavorite(@CurrentUser() user: AuthenticatedUser, @Param('alias') alias: string) {
    return this.discovery.addFavorite(await this.businessOf(user), alias);
  }

  @CanonicalPermission('CREATORS_MANAGE')
  @Delete(':alias/favorito')
  async removeFavorite(@CurrentUser() user: AuthenticatedUser, @Param('alias') alias: string) {
    return this.discovery.removeFavorite(await this.businessOf(user), alias);
  }
}
