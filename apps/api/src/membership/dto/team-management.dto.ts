import { IsBoolean, IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { ROLE_LIBRARY } from '../../authorization/role-library';
import { INVITABLE_ROLES } from '../../invitations/dto/create-invitation.dto';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class ChangeRoleDto {
  /** One of the fixed roles. Exactly one of `rol`, `rolNegocioId` and `perfil` (role-assignment.ts). */
  @ValidateIf((dto: { rolNegocioId?: string; perfil?: string }) => !dto.rolNegocioId && !dto.perfil)
  @IsIn(INVITABLE_ROLES)
  rol?: (typeof INVITABLE_ROLES)[number];

  /** OR-B4-084: a role stored for the Business. */
  @IsOptional()
  @IsUUID()
  rolNegocioId?: string;

  /** OR-B4-086: a ready-made profile the Business has not used yet, by its code. */
  @IsOptional()
  @IsIn(ROLE_LIBRARY.map((p) => p.codigo))
  perfil?: string;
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
