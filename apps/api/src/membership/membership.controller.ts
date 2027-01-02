import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MembershipRevocationService } from './membership-revocation.service';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { TeamManagementService } from './team-management.service';
import { TeamProfilesService } from './team-profiles.service';
import { roleCatalog } from '../authorization/role-catalog';
import {
  AddProfileDto,
  ChangeRoleDto,
  HandOverDto,
  RemoveMemberDto,
  RoleDelegationDto,
} from './dto/team-management.dto';

@ApiTags('memberships')
@ApiBearerAuth()
@Controller('memberships')
export class MembershipController {
  constructor(
    private readonly membershipRevocation: MembershipRevocationService,
    private readonly teamManagement: TeamManagementService,
    private readonly teamProfiles: TeamProfilesService,
  ) {}

  /** OR-B4-060 stage B: what each role can do, by area and level (read-only). */
  @CanonicalPermission('USERS_VIEW')
  @Get('roles')
  roles() {
    return roleCatalog();
  }

  /** OR-B4-084: the Business's stored roles that whoever asks may give. */
  @CanonicalPermission('USERS_MANAGE')
  @Get('roles-asignables')
  storedRoles(@CurrentUser() user: AuthenticatedUser) {
    return this.teamManagement.storedRoles(user);
  }

  /** The Business's team (Equipo screen). */
  @CanonicalPermission('USERS_VIEW')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.membershipRevocation.listTeam(user);
  }

  @CanonicalPermission('USERS_MANAGE')
  @Patch(':membershipId/suspend')
  suspend(@Param('membershipId') membershipId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.membershipRevocation.suspendMembership(user, membershipId);
  }

  @CanonicalPermission('USERS_MANAGE')
  @Patch(':membershipId/reactivate')
  reactivate(@Param('membershipId') membershipId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.membershipRevocation.reactivateMembership(user, membershipId);
  }

  /** OR-B4-060: changes a person's role (never to or from Owner). */
  @CanonicalPermission('USERS_MANAGE')
  @Patch(':membershipId/rol')
  changeRole(
    @Param('membershipId') membershipId: string,
    @Body() dto: ChangeRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamManagement.changeRole(user, membershipId, dto);
  }

  /** OR-B4-088 D-PRO-03: adds a profile to the person's main role; the permissions add up. */
  @CanonicalPermission('USERS_MANAGE')
  @Post(':membershipId/perfiles')
  addProfile(
    @Param('membershipId') membershipId: string,
    @Body() dto: AddProfileDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamProfiles.add(user, membershipId, dto);
  }

  /** OR-B4-088 D-PRO-03: takes an added profile back; it stops counting on the next request. */
  @CanonicalPermission('USERS_MANAGE')
  @Post(':membershipId/perfiles/:perfilId/baja')
  @HttpCode(HttpStatus.OK)
  removeProfile(
    @Param('membershipId') membershipId: string,
    @Param('perfilId') perfilId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamProfiles.remove(user, membershipId, perfilId);
  }

  /** OR-B4-060: what the person still has in their hands (chats and deliveries). */
  @CanonicalPermission('USERS_MANAGE')
  @Get(':membershipId/pendientes')
  pending(@Param('membershipId') membershipId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.teamManagement.pending(user, membershipId);
  }

  /** OR-B4-060: hands the person's chats and deliveries not yet on the way to someone else. */
  @CanonicalPermission('USERS_MANAGE')
  @Post(':membershipId/traspaso')
  @HttpCode(HttpStatus.OK)
  handOver(
    @Param('membershipId') membershipId: string,
    @Body() dto: HandOverDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamManagement.handOver(user, membershipId, dto.aMembershipId);
  }

  /** OR-B4-060: removes a person for good (logical), handing their pending work first. */
  @CanonicalPermission('USERS_MANAGE')
  @Post(':membershipId/baja')
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('membershipId') membershipId: string,
    @Body() dto: RemoveMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamManagement.remove(user, membershipId, dto.aMembershipId);
  }

  /** OR-B4-060 C2: the Owner lets an Administrador assign lesser roles (or takes it back). */
  @CanonicalPermission('USERS_MANAGE')
  @Patch(':membershipId/asigna-roles')
  setRoleDelegation(
    @Param('membershipId') membershipId: string,
    @Body() dto: RoleDelegationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.teamManagement.setRoleDelegation(user, membershipId, dto.asignaRoles);
  }
}
