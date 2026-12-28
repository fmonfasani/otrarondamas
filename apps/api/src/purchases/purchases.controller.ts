import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PurchasesService } from './purchases.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { UpdatePurchaseDto } from './dto/update-purchase.dto';
import { PurchaseReasonDto } from './dto/purchase-reason.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';
import { CreateSupplierPaymentDto } from './dto/create-supplier-payment.dto';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';

/**
 * RF-12, Phase 1: suppliers, purchase order, receipt. No supplier
 * payments, invoice attachments or returns yet (see
 * docs/scaffolding-notas.md for the agreed scope).
 *
 * Permission: 'compras.gestionar', new in this phase (see seed.ts) —
 * 'productos.gestionar' was not reused because managing the catalog does
 * not imply being able to commit money with a supplier, they are different
 * business authorizations.
 */
@ApiTags('compras')
@ApiBearerAuth()
@Controller()
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class PurchasesController {
  constructor(
    private readonly purchasesService: PurchasesService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('proveedores')
  async listSuppliers(@CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.listSuppliers(await this.resolveCompanyIdFromContext(user));
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores')
  async createSupplier(@Body() dto: CreateSupplierDto, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.createSupplier(
      await this.resolveCompanyIdFromContext(user),
      dto,
      user.id,
    );
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Patch('proveedores/:id')
  async updateSupplier(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.updateSupplier(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  /** D-PROC-15 / BR-PROC-005: soft delete, with its reason. */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/baja')
  @HttpCode(HttpStatus.OK)
  async deactivateSupplier(
    @Param('id') id: string,
    @Body() dto: PurchaseReasonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.deactivateSupplier(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto.motivo,
      user.id,
    );
  }

  /** D-PROC-15: back to active. */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('proveedores/:id/reactivar')
  @HttpCode(HttpStatus.OK)
  async reactivateSupplier(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.reactivateSupplier(
      await this.resolveCompanyIdFromContext(user),
      id,
      user.id,
    );
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras')
  async listPurchases(@CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.listPurchases(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/:id')
  async getPurchase(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.getPurchase(await this.resolveCompanyIdFromContext(user), id);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras')
  async createPurchase(@Body() dto: CreatePurchaseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.createPurchase(
      await this.resolveCompanyIdFromContext(user),
      dto,
      user.id,
    );
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/emitir')
  @HttpCode(HttpStatus.OK)
  async issuePurchase(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.issuePurchase(
      await this.resolveCompanyIdFromContext(user),
      id,
      user.id,
    );
  }

  /** D-PROC-09 / BR-PROC-016: corrects a draft; `items` replaces every line. */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Patch('compras/:id')
  async updatePurchase(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.updatePurchase(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  /** D-PROC-09 / BR-PROC-017: a draft or an issued order with nothing received. */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/cancelar')
  @HttpCode(HttpStatus.OK)
  async cancelPurchase(
    @Param('id') id: string,
    @Body() dto: PurchaseReasonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.cancelPurchase(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto.motivo,
      user.id,
    );
  }

  /** D-PROC-09 / BR-PROC-018: a partly received order whose rest is no longer expected. */
  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/cerrar')
  @HttpCode(HttpStatus.OK)
  async closePurchase(
    @Param('id') id: string,
    @Body() dto: PurchaseReasonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.closePurchase(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto.motivo,
      user.id,
    );
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/recepciones')
  @HttpCode(HttpStatus.CREATED)
  async receivePurchase(
    @Param('id') id: string,
    @Body() dto: ReceivePurchaseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.receivePurchase(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/:id/pagos')
  async listPayments(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.listPayments(await this.resolveCompanyIdFromContext(user), id);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/pagos')
  @HttpCode(HttpStatus.CREATED)
  async createPayment(
    @Param('id') id: string,
    @Body() dto: CreateSupplierPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.createPayment(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  @CanonicalPermission('PURCHASES_VIEW')
  @Get('compras/:id/devoluciones')
  async listReturns(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.purchasesService.listReturns(await this.resolveCompanyIdFromContext(user), id);
  }

  @RequirePermission('compras.gestionar')
  @CanonicalPermission('PURCHASES_MANAGE')
  @Post('compras/:id/devoluciones')
  @HttpCode(HttpStatus.CREATED)
  async createReturn(
    @Param('id') id: string,
    @Body() dto: CreateSupplierReturnDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.purchasesService.createReturn(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }
}
