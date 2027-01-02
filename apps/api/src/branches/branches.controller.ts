import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  AUTHENTICATED,
  CanonicalPermission,
} from '../authorization/canonical-permission.decorator';
import { BranchesService } from './branches.service';
import {
  CreateBranchDto,
  CreatePointOfSaleDto,
  SetMemberBranchesDto,
  UpdateBranchDto,
  UpdatePointOfSaleDto,
} from './dto/branches.dto';

/** SSD-SUC-001 stage E1 — the branches of the business. Only the Owner changes them. */
@ApiTags('sucursales')
@ApiBearerAuth()
@Controller('sucursales')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @CanonicalPermission(AUTHENTICATED)
  @Get('mi-contexto')
  @ApiOperation({ summary: 'The branches this person works in (the selector of the panel)' })
  myContext(@CurrentUser() user: AuthenticatedUser) {
    return this.branches.myContext(user);
  }

  @CanonicalPermission('BRANCHES_VIEW')
  @Get()
  @ApiOperation({ summary: 'The branches, their points of sale and the limit of the plan' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.branches.list(user);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBranchDto) {
    return this.branches.create(user, dto);
  }

  @CanonicalPermission('BRANCH_ACCESS_MANAGE')
  @Get('personas')
  @ApiOperation({ summary: 'Who works in each branch' })
  people(@CurrentUser() user: AuthenticatedUser) {
    return this.branches.people(user);
  }

  @CanonicalPermission('BRANCH_ACCESS_MANAGE')
  @Put('personas/:membershipId')
  setMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('membershipId') membershipId: string,
    @Body() dto: SetMemberBranchesDto,
  ) {
    return this.branches.setMemberBranches(user, membershipId, dto);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.branches.update(user, id, dto);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Post(':id/desactivar')
  @HttpCode(200)
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.branches.deactivate(user, id);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Post(':id/reactivar')
  @HttpCode(200)
  reactivate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.branches.reactivate(user, id);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Post(':id/tienda-online')
  @HttpCode(200)
  @ApiOperation({ summary: 'The orders of the online store go to this branch' })
  serveStore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.branches.serveStore(user, id);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Post(':id/puntos-de-venta')
  createPoint(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreatePointOfSaleDto,
  ) {
    return this.branches.createPoint(user, id, dto);
  }

  @CanonicalPermission('BRANCHES_MANAGE')
  @Patch(':id/puntos-de-venta/:pointId')
  updatePoint(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('pointId') pointId: string,
    @Body() dto: UpdatePointOfSaleDto,
  ) {
    return this.branches.updatePoint(user, id, pointId, dto);
  }
}
