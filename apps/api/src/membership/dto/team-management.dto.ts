import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { INVITABLE_ROLES } from '../../invitations/dto/create-invitation.dto';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class ChangeRoleDto {
  @IsIn(INVITABLE_ROLES)
  rol: (typeof INVITABLE_ROLES)[number];
}

export class HandOverDto {
  @IsUUID()
  aMembershipId: string;
}

export class RemoveMemberDto {
  @IsOptional()
  @IsUUID()
  aMembershipId?: string;
}

export class RoleDelegationDto {
  @IsBoolean()
  asignaRoles: boolean;
}
