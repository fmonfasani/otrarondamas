import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { BuyerReportDto, ReportDto, StoreReportDto } from './moderation.dto';
import { ReportsService, type Reported } from './reports.service';

/**
 * OR-B4-065 «Reportar» — the doors, by kind of session. The answer is always the same
 * («received»), and the reported one never hears of it.
 *   POST /auth/comprador/reportes         a buyer: a store, a product, a comment, a creator or a creator's chat
 *   POST /:slug/tienda/reportes           a store's customer: that store, its products and comments, their chat
 *   POST /red/creadores/:alias/reportes   a team: a creator
 *   POST /messaging/conversations/:id/personas/:participantId/reportes
 *                                         a team: a customer or a creator, from their chat (OR-B4-067)
 */
@ApiTags('reportes')
@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly buyers: CompradorService,
    private readonly businessContext: BusinessContextService,
  ) {}

  @Public()
  @Post('auth/comprador/reportes')
  @HttpCode(HttpStatus.OK)
  async asBuyer(@Body() dto: BuyerReportDto, @Headers('authorization') authorization?: string) {
    const token = bearer(authorization);
    const { id: compradorId } = await this.buyers.fromSession(token);
    return this.reports.report({ compradorId }, await this.namedBy(dto, token), dto);
  }

  private async namedBy(dto: BuyerReportDto, token: string): Promise<Reported> {
    if (dto.tipo === 'CREADOR') return { tipo: 'CREADOR', alias: dto.creador ?? '' };
    if (dto.tipo === 'CHAT') {
      const externalUserId = await this.buyers.personOf(token);
      return {
        tipo: 'CHAT',
        persona: { externalUserId, conversationId: dto.conversacionId ?? '' },
      };
    }
    const { businessId } = await this.businessContext.resolveForAnonymous(dto.tienda ?? '');
    if (dto.tipo === 'OPINION')
      return { tipo: 'OPINION', businessId, opinionId: dto.opinionId ?? '' };
    return dto.tipo === 'TIENDA'
      ? { tipo: 'TIENDA', businessId }
      : { tipo: 'PRODUCTO', businessId, productoId: dto.productoId ?? '' };
  }

  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post(':businessSlug/tienda/reportes')
  @HttpCode(HttpStatus.OK)
  async asCustomer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: StoreReportDto,
  ) {
    const { businessId } = await this.businessContext.resolveForAnonymous(businessSlug);
    const context = await this.businessContext.resolveForCustomer(user);
    if (context.businessId !== businessId)
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    const customerId = context.customerId as string;
    const reported: Record<StoreReportDto['tipo'], Reported> = {
      TIENDA: { tipo: 'TIENDA', businessId },
      PRODUCTO: { tipo: 'PRODUCTO', businessId, productoId: dto.productoId ?? '' },
      CHAT: { tipo: 'CHAT', persona: { customerId, businessId } },
      OPINION: { tipo: 'OPINION', businessId, opinionId: dto.opinionId ?? '' },
    };
    return this.reports.report({ clienteId: customerId }, reported[dto.tipo], dto);
  }

  @CanonicalPermission('CREATORS_VIEW')
  @Post('red/creadores/:alias/reportes')
  @HttpCode(HttpStatus.OK)
  asTeam(
    @CurrentUser() user: AuthenticatedUser,
    @Param('alias') alias: string,
    @Body() dto: ReportDto,
  ) {
    return this.reports.report({ usuarioId: user.id }, { tipo: 'CREADOR', alias }, dto);
  }

  @CanonicalPermission('MESSAGING_USE')
  @Post('messaging/conversations/:id/personas/:participantId/reportes')
  @HttpCode(HttpStatus.OK)
  async personInChat(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) conversationId: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
    @Body() dto: ReportDto,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const { businessId, userId, role } = context;
    if (!userId) throw new ForbiddenException('Solo para el equipo');
    const team = {
      businessId,
      userId,
      readsAll: hasCanonicalPermission(role, 'MESSAGING_MANAGE'),
    };
    return this.reports.report(
      { usuarioId: user.id },
      { tipo: 'PERSONA', team, conversationId, participantId },
      dto,
    );
  }
}
