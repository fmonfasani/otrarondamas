import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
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

  /** OR-B4-087: a ready-made profile the Business has not used yet, by its code. */
  @IsOptional()
  @IsIn(ROLE_LIBRARY.map((p) => p.codigo))
  perfil?: string;

  /** OR-B4-088 D-PRO-04: why, when it leaves the person with a risky combination. */
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo?: string;
}

/** OR-B4-088 D-PRO-03: a profile added to the main role. */
export class AddProfileDto extends ChangeRoleDto {
  /** Last day it counts (YYYY-MM-DD, Argentina); absent: no end. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  hasta?: string;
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
