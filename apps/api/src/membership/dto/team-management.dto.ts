import { IsBoolean, IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { INVITABLE_ROLES } from '../../invitations/dto/create-invitation.dto';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class ChangeRoleDto {
  /** One of the fixed roles. Exactly one of `rol` and `rolNegocioId` (role-assignment.ts). */
  @ValidateIf((dto: { rolNegocioId?: string }) => !dto.rolNegocioId)
  @IsIn(INVITABLE_ROLES)
  rol?: (typeof INVITABLE_ROLES)[number];

  /** OR-B4-084: a role stored for the Business. */
  @IsOptional()
  @IsUUID()
  rolNegocioId?: string;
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
