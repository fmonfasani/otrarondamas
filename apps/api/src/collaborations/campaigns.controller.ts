import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { AgreementsService } from './agreements.service';
import { CampaignsService } from './campaigns.service';
import {
  AcceptDto,
  CampaignDto,
  CancelCampaignDto,
  ChangesDto,
  CounterDto,
  EditCampaignDto,
  EndDto,
  ExtendDto,
  ListCampaignsDto,
  ProposeAgreementDto,
} from './collaborations.dto';
import { DeliverablesService } from './deliverables.service';

/**
 * SSD-COL-001 §24 — the business side (panel, staff session). The business comes from the user's
 * active Membership, never from the request.
 *   GET   /red/campanas?estado&q&page · /red/campanas/:id · /red/acuerdos/:id    CAMPAIGNS_VIEW
 *   POST  /red/campanas · PATCH /red/campanas/:id                                CAMPAIGNS_MANAGE
 *   POST  /red/campanas/:id/{abrir,cerrar,cancelar,acuerdos}                     CAMPAIGNS_MANAGE
 *   POST  /red/acuerdos/:id/{contrapropuesta,aceptar,retirar,cancelar,incumplido,chat} CAMPAIGNS_MANAGE
 *   POST  /red/entregables/:id/{aprobar,pedir-cambios,extender}   CAMPAIGNS_APPROVE_DELIVERABLES
 */
@ApiTags('red-campanas-panel')
@ApiBearerAuth()
@Controller('red')
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly agreements: AgreementsService,
    private readonly deliverables: DeliverablesService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async businessOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CAMPAIGNS_VIEW')
  @Get('campanas')
  async list(@CurrentUser() user: AuthenticatedUser, @Query() dto: ListCampaignsDto) {
    return this.campaigns.list(await this.businessOf(user), dto);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('campanas')
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CampaignDto) {
    return this.campaigns.create(await this.businessOf(user), user.id, dto);
  }

  @CanonicalPermission('CAMPAIGNS_VIEW')
  @Get('campanas/:id')
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.detail(await this.businessOf(user), id);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Patch('campanas/:id')
  async edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditCampaignDto,
  ) {
    return this.campaigns.edit(await this.businessOf(user), user.id, id, dto);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('campanas/:id/abrir')
  @HttpCode(HttpStatus.OK)
  async open(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.open(await this.businessOf(user), user.id, id);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('campanas/:id/cerrar')
  @HttpCode(HttpStatus.OK)
  async close(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.close(await this.businessOf(user), user.id, id);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('campanas/:id/cancelar')
  @HttpCode(HttpStatus.OK)
  async cancelCampaign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelCampaignDto,
  ) {
    return this.campaigns.cancel(await this.businessOf(user), user.id, id, dto.motivo);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('campanas/:id/acuerdos')
  async propose(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeAgreementDto,
  ) {
    return this.agreements.propose(await this.businessOf(user), user.id, id, dto);
  }

  @CanonicalPermission('CAMPAIGNS_VIEW')
  @Get('acuerdos/:id')
  async agreement(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.detail(await this.businessOf(user), id);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/contrapropuesta')
  @HttpCode(HttpStatus.OK)
  async counter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CounterDto,
  ) {
    const by = { party: 'COMERCIO', usuarioId: user.id } as const;
    const businessId = await this.businessOf(user);
    return this.agreements.counter(businessId, id, by, dto.expectedVersion, dto.terminos);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/aceptar')
  @HttpCode(HttpStatus.OK)
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptDto,
  ) {
    const by = { party: 'COMERCIO', usuarioId: user.id } as const;
    return this.agreements.accept(await this.businessOf(user), id, by, dto.expectedVersion);
  }

  /** BR-COL-015: the agreement's own chat → { conversationId }. */
  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/chat')
  @HttpCode(HttpStatus.OK)
  async chat(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    const by = { party: 'COMERCIO', usuarioId: user.id } as const;
    return this.agreements.chat(await this.businessOf(user), id, by);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/retirar')
  @HttpCode(HttpStatus.OK)
  async withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.withdraw(await this.businessOf(user), id, user.id);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/cancelar')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndDto,
  ) {
    const by = { party: 'COMERCIO', usuarioId: user.id } as const;
    return this.agreements.cancel(await this.businessOf(user), id, by, dto);
  }

  @CanonicalPermission('CAMPAIGNS_MANAGE')
  @Post('acuerdos/:id/incumplido')
  @HttpCode(HttpStatus.OK)
  async breach(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndDto,
  ) {
    return this.agreements.breach(await this.businessOf(user), id, user.id, dto);
  }

  @CanonicalPermission('CAMPAIGNS_APPROVE_DELIVERABLES')
  @Post('entregables/:id/aprobar')
  @HttpCode(HttpStatus.OK)
  async approve(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.deliverables.approve(await this.businessOf(user), user.id, id);
  }

  @CanonicalPermission('CAMPAIGNS_APPROVE_DELIVERABLES')
  @Post('entregables/:id/pedir-cambios')
  @HttpCode(HttpStatus.OK)
  async askChanges(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangesDto,
  ) {
    const businessId = await this.businessOf(user);
    return this.deliverables.askChanges(businessId, user.id, id, dto.comentario);
  }

  @CanonicalPermission('CAMPAIGNS_APPROVE_DELIVERABLES')
  @Post('entregables/:id/extender')
  @HttpCode(HttpStatus.OK)
  async extend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendDto,
  ) {
    return this.deliverables.extend(await this.businessOf(user), user.id, id, dto.nuevaFecha);
  }
}
