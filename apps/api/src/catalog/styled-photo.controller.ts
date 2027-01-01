import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { sendPhoto } from './product-photos.service';
import { StyledPhotoService } from './styled-photo.service';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-05 — the styled file of a photo, for the panel: to see it, download it
 * and share it. Drawn when asked for if it is missing or out of date (D-FOTO-05). The Business
 * always comes from the actor's membership, never from the request.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo')
@UseGuards(ApprovedDossierGuard)
export class StyledPhotoController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly styled: StyledPhotoService,
  ) {}

  @CanonicalPermission('CATALOG_VIEW')
  @Get('productos/:id/fotos/:fotoId/estilo')
  async file(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    // Same URL, a new drawing when the style changes: the browser asks again every time.
    sendPhoto(
      res,
      await this.styled.file(companyId, id, photoId, { publishedOnly: false }),
      'revalidate',
    );
  }
}
