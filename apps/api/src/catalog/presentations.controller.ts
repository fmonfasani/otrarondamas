import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  CanonicalPermission,
  PRESENTATION_WRITE,
} from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { CreatePresentationDto, UpdatePresentationDto } from './dto/presentation.dto';
import { PresentationsService } from './presentations.service';

/**
 * Mercadería F1b — presentations of a product (pack x6, caja x12). Same guards as editing a
 * product; fixing a price by hand also needs PRICING_CHANGE. The business comes from the actor's
 * membership, never from the request.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/productos/:productoId/presentaciones')
@UseGuards(ApprovedDossierGuard)
export class PresentationsController {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly presentations: PresentationsService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async list(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const db = this.prismaFactory.forCompany(await this.companyOf(user));
    return this.presentations.list(db, productoId);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission(PRESENTATION_WRITE)
  @Post()
  async create(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @Body() dto: CreatePresentationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.companyOf(user);
    return this.presentations.create(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      productoId,
      dto,
    );
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission(PRESENTATION_WRITE)
  @Patch(':presentacionId')
  async update(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @Param('presentacionId', ParseUUIDPipe) presentacionId: string,
    @Body() dto: UpdatePresentationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.companyOf(user);
    return this.presentations.update(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      productoId,
      presentacionId,
      dto,
    );
  }
}
