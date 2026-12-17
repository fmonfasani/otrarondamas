import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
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
import { ListPaymentsDto } from './dto/list-payments.dto';
import { PaymentsQueryService } from './payments-query.service';

/** D-PAY-11: the panel's read-only Cobros screen. */
@ApiTags('cobros')
@ApiBearerAuth()
@Controller('cobros/movimientos')
@UseGuards(ApprovedDossierGuard)
export class PaymentsListController {
  constructor(
    private readonly payments: PaymentsQueryService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /**
   * PAYMENTS_VIEW is also checked here against the role matrix, so it holds in every
   * authorization mode (in `shadow` the legacy guard would let any staff user through).
   */
  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, 'PAYMENTS_VIEW')) {
      throw new ForbiddenException('Tu rol no puede ver los cobros');
    }
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('PAYMENTS_VIEW')
  @Get()
  async list(@Query() query: ListPaymentsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.list(await this.companyOf(user), query);
  }

  @CanonicalPermission('PAYMENTS_VIEW')
  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.findOne(await this.companyOf(user), id);
  }
}
