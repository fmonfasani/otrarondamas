import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import 'multer';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { SupplierDocumentsService } from './supplier-documents.service';
import { CreateSupplierDocumentDto } from './dto/create-supplier-document.dto';
import { DocumentLoadingService } from './document-loading.service';
import {
  MAX_SHEETS,
  SHEET_MAX_BYTES,
  SupplierDocumentFilesService,
} from './supplier-document-files.service';
import { DocumentReadingService } from './document-reading.service';
import {
  LoadSupplierDocumentDto,
  MatchLinesDto,
  ReadQrDto,
  ScanArrivalDto,
  SupplierFromDocumentDto,
  SupplierComboDto,
  SupplierQuantityFormatDto,
} from './dto/load-supplier-document.dto';
import { SupplierCombosService } from './supplier-combos.service';
import { SupplierQuantityFormatService } from './supplier-quantity-format.service';
import { SupplierStandingService } from './supplier-standing.service';
import { SupplierDocumentArcaService } from './supplier-document-arca.service';

/**
 * D-PROC-05 / D-PROC-20 — the documents of each supplier (PROC-V11) and what is owed and when
 * (PROC-V14). Reading needs PURCHASES_VIEW and loading needs PURCHASES_MANAGE, like the rest of
 * purchases. Registered before PurchasesController so `compras/a-pagar` is not read as an order id.
 */
@ApiTags('compras')
@ApiBearerAuth()
@Controller()
@UseGuards(ApprovedDossierGuard)
export class SupplierDocumentsController {
  constructor(
    private readonly documents: SupplierDocumentsService,
    private readonly loading: DocumentLoadingService,
    private readonly files: SupplierDocumentFilesService,
    private readonly reading: DocumentReadingService,
    private readonly combos: SupplierCombosService,
    private readonly formats: SupplierQuantityFormatService,
    private readonly standing: SupplierStandingService,
    private readonly arca: SupplierDocumentArcaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/a-pagar')
  async payables(
    @CurrentUser() user: AuthenticatedUser,
    @Query('proveedorId') supplierId?: string,
  ) {
    return this.documents.payables(await this.companyOf(user), supplierId || undefined);
  }

  /** DOC-V01: the latest documents of every supplier. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/documentos')
  async listAll(@CurrentUser() user: AuthenticatedUser) {
    return this.documents.listAll(await this.companyOf(user));
  }

  /** D-DOC-03: how this business keeps costs (with IVA or net), for the load form. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/documentos/configuracion')
  async loadSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.loading.settings(await this.companyOf(user));
  }

  /** DOC-V02 (D-DOC-05): the header from the ARCA QR, its supplier and whether it was loaded. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/documentos/qr')
  @HttpCode(HttpStatus.OK)
  async readQr(@Body() dto: ReadQrDto, @CurrentUser() user: AuthenticatedUser) {
    return this.loading.readQr(await this.companyOf(user), dto.texto);
  }

  /** Plan v2 stage H: a box scanned while the goods are unloaded, ticked against the document. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/documentos/escanear')
  @HttpCode(HttpStatus.OK)
  async scanArrival(@Body() dto: ScanArrivalDto, @CurrentUser() user: AuthenticatedUser) {
    return this.loading.scanArrival(await this.companyOf(user), dto.codigo);
  }

  /** Plan v2 stage B: the supplier of a first invoice, by the issuer's CUIT and ARCA's register. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/documentos/proveedor')
  @HttpCode(HttpStatus.OK)
  async supplierFromDocument(
    @Body() dto: SupplierFromDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.loading.supplierFromDocument(await this.companyOf(user), dto, user.id);
  }

  /** DOC-V03 (D-DOC-06): each line's product, by supplier code, barcode or name suggestion. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos/emparejar')
  @HttpCode(HttpStatus.OK)
  async match(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MatchLinesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.loading.match(await this.companyOf(user), id, dto.renglones);
  }

  /**
   * DOC-V03 with «Sugerencias con IA» (E2, D-DOC-05): the lines read from the photos, each with
   * its product or suggestions. Saves nothing but the reading's log; the quota applies (D-ALTA-07).
   */
  /**
   * D-DOC-05: the whole document from its photos, without choosing the supplier first (the ARCA QR
   * is not always readable): header, supplier by the issuer's CUIT, and lines.
   */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/documentos/leer')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FilesInterceptor('hojas', MAX_SHEETS + 1, {
      limits: { fileSize: SHEET_MAX_BYTES + 1024 * 1024 },
    }),
  )
  async readAny(
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reading.read(await this.companyOf(user), user.id, null, files);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos/leer')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FilesInterceptor('hojas', MAX_SHEETS + 1, {
      limits: { fileSize: SHEET_MAX_BYTES + 1024 * 1024 },
    }),
  )
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reading.read(await this.companyOf(user), user.id, id, files);
  }

  /** D-DOC-11: the supplier's combos and their components. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/combos')
  async listCombos(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.combos.list(await this.companyOf(user), id);
  }

  /** D-DOC-11: maps a combo code once to its components (same code: replaces them). */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/combos')
  @HttpCode(HttpStatus.OK)
  async saveCombo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupplierComboDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.combos.save(await this.companyOf(user), user.id, id, dto);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Delete('proveedores/:id/combos/:comboId')
  async removeCombo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('comboId', ParseUUIDPipe) comboId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.combos.remove(await this.companyOf(user), user.id, id, comboId);
  }

  /** Plan v2 stage I: the supplier's standing — documents, readings as read, what was learned. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/estado')
  async supplierStanding(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.standing.get(await this.companyOf(user), id);
  }

  /** DOC-V06 (D-DOC-07): how the supplier writes the quantities, or null while not known. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/formato')
  async quantityFormat(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { formato: await this.formats.get(await this.companyOf(user), id) };
  }

  /** DOC-V06: set it by hand, or `null` so the next confirmed load learns it again. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Put('proveedores/:id/formato')
  async setQuantityFormat(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupplierQuantityFormatDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const formato = await this.formats.set(
      await this.companyOf(user),
      user.id,
      id,
      dto.cantidad ?? null,
    );
    return { formato };
  }

  /** DOC-V03 «Confirmar» (E1): order, reception, supplier codes and document in one step. */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos/cargar')
  @HttpCode(HttpStatus.CREATED)
  async load(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LoadSupplierDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.loading.load(await this.companyOf(user), id, dto, user.id);
  }

  /** Plan v2 stage F: «Consultar en ARCA» again (it ran alone after the load). */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos/:documentoId/arca')
  @HttpCode(HttpStatus.OK)
  async checkWithArca(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { arca: await this.arca.check(await this.companyOf(user), documentId, id) };
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/:id/documentos')
  async listForPurchase(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documents.listForPurchase(await this.companyOf(user), id);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/documentos')
  async listForSupplier(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documents.listForSupplier(await this.companyOf(user), id);
  }

  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documents.create(await this.companyOf(user), id, dto, user.id);
  }

  /** D-DOC-12: the sheets of a document, private to the Business. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/documentos/:documentoId/hojas')
  async listSheets(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.files.list(await this.companyOf(user), id, documentId);
  }

  /** Adds a sheet (JPG, PNG, WebP or PDF, up to 10 MB, up to 5 per document). */
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/documentos/:documentoId/hojas')
  // A little above the limit, so a slightly bigger file gets the Business's own message.
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: SHEET_MAX_BYTES + 1024 * 1024, files: 1 } }),
  )
  async addSheet(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.files.add(await this.companyOf(user), user.id, id, documentId, file);
  }

  /** The file of a sheet: a photo is shown, a PDF is downloaded. Never cached by others. */
  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores/:id/documentos/:documentoId/hojas/:hojaId')
  async sheetFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentId: string,
    @Param('hojaId', ParseUUIDPipe) sheetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const file = await this.files.file(await this.companyOf(user), id, documentId, sheetId);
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
