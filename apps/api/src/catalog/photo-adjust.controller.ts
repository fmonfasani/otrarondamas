import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { PhotoAdjustService } from './photo-adjust.service';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-04 — the adjustment of a photo suggested by AI. The Business always
 * comes from the actor's membership, never from the request. Saving it is the PATCH of the photo.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo')
@UseGuards(ApprovedDossierGuard)
export class PhotoAdjustController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly adjust: PhotoAdjustService,
  ) {}

  private async companyOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  /** Whether there is AI, and how many suggestions of the month are left (D-FOTO-06). */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('fotos/ia')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return this.adjust.status(await this.companyOf(user));
  }

  /** BR-FOTO-009/010: a suggestion; nothing is saved until a person accepts it. */
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('productos/:id/fotos/:fotoId/ajuste-ia')
  async suggest(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.adjust.suggest(await this.companyOf(user), user.id, id, photoId);
  }
}
