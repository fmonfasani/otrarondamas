import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CashRegisterService } from './cash-register.service';
import { OpenCashRegisterDto } from './dto/open-cash-register.dto';
import { RegisterMovementDto } from './dto/register-movement.dto';
import { RegisterCashCountDto } from './dto/register-cash-count.dto';
import { AuthorizeCashCountDto } from './dto/authorize-cash-count.dto';
import { RejectCashCountDto } from './dto/reject-cash-count.dto';
import { UpdateCashSettingsDto } from './dto/update-cash-settings.dto';
import { ReverseMovementDto } from './dto/reverse-movement.dto';
import { SetCashPinDto } from './dto/set-cash-pin.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import {
  CanonicalPermission,
  AUTHENTICATED,
  CASH_MANUAL_MOVEMENT,
} from '../authorization/canonical-permission.decorator';

/** A query value as given once (?desde=… twice comes as an array, which is refused as absent). */
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/**
 * RF-09 (cash register and cash counts). See cash-register.service.ts for
 * the detail of each rule (D-05 unconfirmed, double confirmation of the
 * cash count). D-06 (authorization mechanism) connected — see
 * authorizeCashCount() and authorizations.service.ts.
 *
 * Permissions (audit 21/09/2026, see docs/scaffolding-notas.md): the SDD
 * (RF-09) only explicitly restricts 'expenses and withdrawals' — covered
 * by @RequirePermission('caja.gastos') in registerMovement. It does not
 * ask to restrict viewing the status, opening a shift, viewing the
 * movements of one's own shift, nor counting cash: they are normal
 * operations of any logged-in seller during their shift, with no extra
 * permission (same criterion as users.controller.ts on GET /usuarios).
 * close() used to also require caja.gastos; D-CASH-07 (Owner, 2026-12-15)
 * dropped it: CASH_CLOSE alone closes the shift.
 */
@ApiTags('caja')
@ApiBearerAuth()
@Controller('caja')
// RF-17: the cash register is the most sensitive business operation of the
// panel (opens/closes a shift, handles cash) — an account with a PENDIENTE
// dossier cannot touch anything here, no exceptions. See
// ApprovedDossierGuard.
@UseGuards(ApprovedDossierGuard)
export class CashRegisterController {
  constructor(
    private readonly cashRegisterService: CashRegisterService,
    private readonly businessContext: BusinessContextService,
  ) {}

  // S-V1-13: the tenant comes from the ACTIVE Membership (BusinessContext),
  // not from the legacy `empresaId` claim of the JWT. user.id stays the
  // legacy Usuario id: the cash FKs (usuarioId, ...) point to Usuario.
  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CASH_VIEW')
  @Get('estado')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.status(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('CASH_OPEN')
  @Post('apertura')
  async open(@Body() dto: OpenCashRegisterDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.open(
      dto,
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  // RF-09: 'expenses and withdrawals only by the owner or authorized users'
  // — the already existing 'caja.gastos' permission in the seed's permission
  // catalog is reused for ALL manual movement types
  // (Ingreso/Egreso/Gasto/Retiro), not only expenses: the seed has no more
  // granular permission per type, and creating a new one without a decision
  // on which role holds it would be an unauthorized business rule.
  @CanonicalPermission(CASH_MANUAL_MOVEMENT)
  @RequirePermission('caja.gastos')
  @Post('movimientos')
  async registerMovement(@Body() dto: RegisterMovementDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.registerMovement(
      dto,
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  // D-CASH-05: each person's own PIN to receive the cash. Only about oneself, so no extra permission.
  @CanonicalPermission(AUTHENTICATED)
  @Get('pin')
  async pinStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.pinStatus(
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  @CanonicalPermission(AUTHENTICATED)
  @Put('pin')
  async setPin(@Body() dto: SetCashPinDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.setPin(
      await this.resolveCompanyIdFromContext(user),
      user.id,
      dto,
    );
  }

  // D-CASH-08: reversing a movement is a cash correction («Corregir diferencias de caja»).
  @CanonicalPermission('CASH_ADJUST')
  @Post('movimientos/:id/revertir')
  async reverseMovement(
    @Param('id') id: string,
    @Body() dto: ReverseMovementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cashRegisterService.reverseMovement(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  // Same permission as POST /caja/arqueo: whoever may count the cash may see who can receive it.
  @CanonicalPermission('CASH_CLOSE')
  @Get('turno/candidatos')
  async shiftCandidates(@CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.listShiftCandidates(
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  @CanonicalPermission('CASH_VIEW')
  @Get('movimientos')
  async listMovements(@CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.listMovements(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('CASH_CLOSE')
  @Post('arqueo')
  async countCash(@Body() dto: RegisterCashCountDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.countCash(
      dto,
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  // D-06: no @RequirePermission of its own — the real restriction is in the
  // credentials of the body (who authorizes), not in who requests. See
  // authorizations.service.ts.
  @CanonicalPermission(AUTHENTICATED)
  @Patch('arqueo/:id/autorizar')
  async authorizeCashCount(
    @Param('id') id: string,
    @Body() dto: AuthorizeCashCountDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cashRegisterService.authorizeCashCount(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  // D-CASH-04: same rule as autorizar — the credentials in the body decide (CASH_ADJUST).
  @CanonicalPermission(AUTHENTICATED)
  @Patch('arqueo/:id/rechazar')
  async rejectCashCount(
    @Param('id') id: string,
    @Body() dto: RejectCashCountDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cashRegisterService.rejectCashCount(
      await this.resolveCompanyIdFromContext(user),
      id,
      dto,
      user.id,
    );
  }

  // D-CASH-02: the business's difference threshold («Corregir diferencias de caja»).
  @CanonicalPermission('CASH_ADJUST')
  @Put('configuracion')
  async updateSettings(@Body() dto: UpdateCashSettingsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.updateSettings(
      await this.resolveCompanyIdFromContext(user),
      dto,
      user.id,
    );
  }

  // D-CASH-15: everyone with CASH_VIEW sees the history; only CASH_ADJUST sees every shift,
  // the rest only the shifts they took part in.
  @CanonicalPermission('CASH_VIEW')
  @Get('turnos')
  async history(
    @CurrentUser() user: AuthenticatedUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, 'CASH_VIEW')) {
      throw new ForbiddenException('Requiere el permiso CASH_VIEW');
    }
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return this.cashRegisterService.history(
      companyId,
      { usuarioId: user.id, todo: hasCanonicalPermission(context.role, 'CASH_ADJUST') },
      { desde: text(desde), hasta: text(hasta) },
    );
  }

  // One shift in detail, with the same visibility rule as GET /caja/turnos.
  @CanonicalPermission('CASH_VIEW')
  @Get('turnos/:id')
  async shiftDetail(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalPermission(context.role, 'CASH_VIEW')) {
      throw new ForbiddenException('Requiere el permiso CASH_VIEW');
    }
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return this.cashRegisterService.shiftDetail(companyId, id, {
      usuarioId: user.id,
      todo: hasCanonicalPermission(context.role, 'CASH_ADJUST'),
    });
  }

  // Closes the shift irreversibly (no reopen endpoint, D-CASH-14). D-CASH-07 (Owner,
  // 2026-12-15): CASH_CLOSE alone is enough — the strong control is the difference
  // authorization, not a second permission.
  @CanonicalPermission('CASH_CLOSE')
  @Post('cierre')
  async close(@CurrentUser() user: AuthenticatedUser) {
    return this.cashRegisterService.close(await this.resolveCompanyIdFromContext(user), user.id);
  }
}
