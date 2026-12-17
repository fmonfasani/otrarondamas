import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { ConfirmRefundDto, ListRefundsDto } from './dto/refunds.dto';
import { RefundsTrayService } from './refunds-tray.service';

/** D-PAY-05 A + D-PAY-13 A: the refunds tray (Owner and Admin, PAYMENTS_REFUND). */
@ApiTags('cobros')
@ApiBearerAuth()
@Controller('cobros/reembolsos')
@UseGuards(ApprovedDossierGuard)
export class RefundsTrayController {
  constructor(
    private readonly refunds: RefundsTrayService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /**
   * PAYMENTS_REFUND is also checked here against the role matrix, so it holds in every
   * authorization mode (in `shadow` the legacy guard would let any staff user through).
   */
  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, 'PAYMENTS_REFUND')) {
      throw new ForbiddenException('Tu rol no puede gestionar reembolsos');
    }
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PAYMENTS_REFUND')
  @Get()
  async list(@Query() query: ListRefundsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.refunds.list(await this.companyOf(user), query.vista);
  }

  @CanonicalPermission('PAYMENTS_REFUND')
  @Post('devolucion/:id/confirmar')
  @HttpCode(200)
  async confirmReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmRefundDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.refunds.confirmReturn(
      await this.companyOf(user),
      user.id,
      id,
      dto.referencia.trim(),
      dto.nota?.trim() || undefined,
    );
  }

  @CanonicalPermission('PAYMENTS_REFUND')
  @Post('pedido/:id/confirmar')
  @HttpCode(200)
  async confirmOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmRefundDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.refunds.confirmOrder(
      await this.companyOf(user),
      user.id,
      id,
      dto.referencia.trim(),
      dto.nota?.trim() || undefined,
    );
  }

  @CanonicalPermission('PAYMENTS_REFUND')
  @Post('pedido/:id/reintentar')
  @HttpCode(200)
  async retryOrder(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.refunds.retryOrder(await this.companyOf(user), user.id, id);
  }
}
