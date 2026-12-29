import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import 'multer';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { MAX_SHEETS, SHEET_MAX_BYTES } from './supplier-document-files.service';
import { SupplierDocumentInboxService } from './supplier-document-inbox.service';

/** Why a «Por revisar» document waits, without stock or debt. */
export class HoldInboxDocumentDto {
  @IsString()
  @MaxLength(300)
  nota: string;
}

/**
 * Plan v2 stage G: the «Por revisar» tray. Seeing it needs PURCHASES_VIEW; uploading and deciding
 * need PURCHASES_MANAGE, like the load. Registered before PurchasesController, so `compras/bandeja`
 * is not read as an order id.
 */
@ApiTags('compras')
@ApiBearerAuth()
@Controller('compras/bandeja')
@UseGuards(ApprovedDossierGuard)
export class SupplierDocumentInboxController {
  constructor(
    private readonly inbox: SupplierDocumentInboxService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    return this.inbox.list(await this.companyOf(user));
  }

  /** The photos are kept and read in the background: the answer comes back at once. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    FilesInterceptor('hojas', MAX_SHEETS + 1, {
      limits: { fileSize: SHEET_MAX_BYTES + 1024 * 1024 },
    }),
  )
  async add(@UploadedFiles() files: Express.Multer.File[], @CurrentUser() user: AuthenticatedUser) {
    return this.inbox.add(await this.companyOf(user), user.id, files);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.inbox.get(await this.companyOf(user), id);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Post(':id/leer')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.inbox.retry(await this.companyOf(user), user.id, id);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Post(':id/espera')
  @HttpCode(HttpStatus.OK)
  async hold(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HoldInboxDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inbox.hold(await this.companyOf(user), id, dto.nota);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Post(':id/descartar')
  @HttpCode(HttpStatus.OK)
  async discard(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.inbox.discard(await this.companyOf(user), id);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get(':id/hojas/:orden')
  async sheet(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('orden', ParseIntPipe) orden: number,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const file = await this.inbox.file(await this.companyOf(user), id, orden);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      file.mimeType === 'application/pdf' ? 'attachment; filename="documento.pdf"' : 'inline',
    );
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(file.path);
  }
}
