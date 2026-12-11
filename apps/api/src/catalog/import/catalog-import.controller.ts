import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import 'multer';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessContextService } from '../../business-context/business-context.service';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { CatalogImportService } from './catalog-import.service';
import { IMPORT_MAX_BYTES } from './product-import';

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

  @Post()
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: IMPORT_MAX_BYTES, files: 1 } }))
  async analyze(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthenticatedUser) {
    return this.imports.analyze(await this.companyOf(user), user.id, file);
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.imports.get(await this.companyOf(user), id);
  }

  @Post(':id/confirmar')
  @HttpCode(200)
  async confirm(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.imports.confirm(await this.companyOf(user), user.id, id);
  }
}
