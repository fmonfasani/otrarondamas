import {
  Body,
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
import 'multer';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { sendInvoice } from '../suscripcion/send-invoice';
import { INVOICE_MAX_BYTES, WapsellInvoicesService } from '../suscripcion/wapsell-invoices.service';
import { UploadWapsellInvoiceDto } from './dto/wapsell-invoice.dto';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformAdminService } from './platform-admin.service';

/** OR-B4-086 — Wapsell's own team uploads the invoices of a Business's plan, and takes one back. */
@Controller('platform-admin/businesses/:businessId/facturas')
@UseGuards(PlatformAdminGuard)
export class WapsellInvoicesController {
  constructor(
    private readonly platform: PlatformAdminService,
    private readonly invoices: WapsellInvoicesService,
  ) {}

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post()
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: INVOICE_MAX_BYTES, files: 1 } }),
  )
  async upload(
    @Param('businessId') businessId: string,
    @Body() dto: UploadWapsellInvoiceDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.platform.requireBusiness(businessId);
    return this.invoices.add(businessId, user.id, dto, archivo);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get(':id')
  async file(
    @Param('businessId') businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    await this.platform.requireBusiness(businessId);
    sendInvoice(res, await this.invoices.file(businessId, id));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post(':id/quitar')
  @HttpCode(200)
  async remove(
    @Param('businessId') businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.platform.requireBusiness(businessId);
    return this.invoices.remove(businessId, user.id, id);
  }
}
