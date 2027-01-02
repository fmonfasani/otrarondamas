import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { RetagPhotosDto } from './dto/photo-tags.dto';
import { PhotoGalleryService } from './photo-gallery.service';
import { ProductPhotosService } from './product-photos.service';

/**
 * SSD-CAT-FOTO-001 — the Fotos screen of Gestión de Inventario: every photo of the Business's
 * products and the actions over several of them. The Business always comes from the actor's
 * membership, never from the request, as in CatalogController.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/fotos')
@UseGuards(ApprovedDossierGuard)
export class PhotoGalleryController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly gallery: PhotoGalleryService,
    private readonly photos: ProductPhotosService,
  ) {}

  private async resolveActor(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return { companyId, holder: context };
  }

  /** PR-FOTO-01: one page of photos, with the filters of Productos plus tags. */
  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: Record<string, unknown>) {
    const { companyId, holder } = await this.resolveActor(user);
    return this.gallery.list(companyId, holder, query);
  }

  /** PR-FOTO-02 / BR-FOTO-013: adds and takes away tags in up to 100 photos. */
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('etiquetas')
  async retag(@CurrentUser() user: AuthenticatedUser, @Body() dto: RetagPhotosDto) {
    const { companyId } = await this.resolveActor(user);
    return this.photos.retagMany(companyId, user.id, dto.ids, dto.agregar, dto.quitar);
  }
}
