import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import 'multer';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessContextService } from '../../business-context/business-context.service';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { sendPhoto } from '../product-photos.service';
import { ConfirmImportDto } from '../dto/confirm-import.dto';
import { CatalogImportService } from './catalog-import.service';
import { PHOTO_ZIP_MAX_BYTES } from './photo-import';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Bulk load of goods from a spreadsheet (Owner, 2026-12-10). Same guards as creating a product:
 * whoever can create and price products one by one can load them in bulk. The business comes from
 * the actor's membership, never from the request (S-V1-04).
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/importaciones')
@UseGuards(ApprovedDossierGuard)
@RequirePermission('productos.gestionar')
@CanonicalPermission(['CATALOG_MANAGE', 'PRICING_CHANGE'])
export class CatalogImportController {
  constructor(
    private readonly imports: CatalogImportService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @Get('plantilla')
  async template(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    const file = await this.imports.template(await this.companyOf(user));
    res.setHeader('Content-Type', XLSX_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="plantilla-mercaderia.xlsx"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(file);
  }

  /** Every product in the template layout, to edit in Excel and load back (read only). */
  @Get('exportar')
  async exportProducts(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    const file = await this.imports.exportProducts(await this.companyOf(user));
    res.setHeader('Content-Type', XLSX_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="mercaderia.xlsx"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(file);
  }

  /** The Excel (`archivo`) and, optionally, a ZIP of photos (`fotos`). Each has its own limit. */
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'archivo', maxCount: 1 },
        { name: 'fotos', maxCount: 1 },
      ],
      { limits: { fileSize: PHOTO_ZIP_MAX_BYTES, files: 2 } },
    ),
  )
  async analyze(
    @UploadedFiles() files: { archivo?: Express.Multer.File[]; fotos?: Express.Multer.File[] },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.imports.analyze(
      await this.companyOf(user),
      user.id,
      files?.archivo?.[0] as Express.Multer.File,
      files?.fotos?.[0],
    );
  }

  /** A photo of an import, for the preview (only the ones this import planned). */
  @Get(':id/fotos/:clave')
  async photo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave') key: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    sendPhoto(res, await this.imports.photoFile(await this.companyOf(user), id, key), 'private');
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.imports.get(await this.companyOf(user), id);
  }

  @Post(':id/confirmar')
  @HttpCode(200)
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmImportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.imports.confirm(await this.companyOf(user), user.id, id, dto);
  }
}
