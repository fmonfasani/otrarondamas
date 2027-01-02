import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { ChangePlanDto, SubscribeDto } from './suscripcion.dto';
import { SuscripcionService } from './suscripcion.service';
import { sendInvoice } from './send-invoice';
import { WapsellInvoicesService } from './wapsell-invoices.service';

/**
 * OR-B4-074 — the Wapsell plan and its monthly payment (Owner only: PAYMENTS_CONFIGURE, where the
 * Business's money goes, OR-B4-033).
 *   GET    /suscripcion           plans, the current one and how its payment goes
 *   POST   /suscripcion           subscribe to a plan: the URL to enter the card in Mercado Pago
 *   POST   /suscripcion/plan      another plan, from the next debit (OR-B4-076)
 *   DELETE /suscripcion           end the monthly debit
 *   GET    /suscripcion/facturas/:id   the PDF of one of Wapsell's invoices (OR-B4-086)
 *   POST   /suscripcion/webhook   Mercado Pago's notices (no session: its signature)
 */
@ApiTags('suscripcion')
@Controller('suscripcion')
export class SuscripcionController {
  constructor(
    private readonly subscriptions: SuscripcionService,
    private readonly businessContext: BusinessContextService,
    private readonly invoices: WapsellInvoicesService,
  ) {}

  /** The Owner's Business, from the session; the role is checked against the matrix here too. */
  private async ownerBusiness(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context, 'PAYMENTS_CONFIGURE')) {
      throw new ForbiddenException('Solo el Owner del negocio puede ver y pagar el plan');
    }
    return context;
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Get()
  async status(@CurrentUser() user: AuthenticatedUser) {
    const context = await this.ownerBusiness(user);
    const [status, facturas] = await Promise.all([
      this.subscriptions.status(context.businessId),
      this.invoices.list(context.businessId),
    ]);
    return { ...status, facturas };
  }

  /** OR-B4-086: one of the invoices Wapsell made to this Business. */
  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Get('facturas/:id')
  async invoice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const context = await this.ownerBusiness(user);
    sendInvoice(res, await this.invoices.file(context.businessId, id));
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Post()
  @HttpCode(200)
  async subscribe(@CurrentUser() user: AuthenticatedUser, @Body() body: SubscribeDto) {
    const context = await this.ownerBusiness(user);
    return this.subscriptions.subscribe(
      context.businessId,
      context.userId ?? null,
      body.plan,
      body.email,
    );
  }

  /** OR-B4-076: another plan, up or down, from the day of the next debit. */
  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Post('plan')
  @HttpCode(200)
  async changePlan(@CurrentUser() user: AuthenticatedUser, @Body() body: ChangePlanDto) {
    const context = await this.ownerBusiness(user);
    return this.subscriptions.changePlan(
      context.businessId,
      context.userId ?? null,
      body.plan,
      new Date(),
      body.sucursales,
    );
  }

  @CanonicalPermission('PAYMENTS_CONFIGURE')
  @Delete()
  @HttpCode(204)
  async cancel(@CurrentUser() user: AuthenticatedUser) {
    const context = await this.ownerBusiness(user);
    await this.subscriptions.cancel(context.businessId, context.userId ?? null);
  }

  /** Public: authenticated by Mercado Pago's x-signature with Wapsell's webhook secret. */
  @Public()
  @ApiExcludeEndpoint()
  @Post('webhook')
  @HttpCode(200)
  async webhook(
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Query() query: Record<string, string | undefined>,
    @Body() body: Record<string, unknown>,
  ) {
    return this.subscriptions.handleNotification({ signature, requestId, query, body });
  }
}
