import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { SupplierDocumentsService } from './supplier-documents.service';
import { CreateSupplierDocumentDto } from './dto/create-supplier-document.dto';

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

  @RequirePermission('compras.gestionar')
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
}
