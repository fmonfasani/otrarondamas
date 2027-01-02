import { IsEmail, IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { ROLE_LIBRARY } from '../../authorization/role-library';

// Staff Membership Roles, without OWNER — the owner does not invite themselves, and it
// makes no sense to invite a second Owner through this flow (creating a
// second owner, if it is ever needed, is a separate decision).
// OR-B4-027: ASISTENTE_LOCAL is replaced by VENDEDOR; PROVEEDOR is not a Membership Role
// (OR-B4-006). Fase 5 (OR-B4-054 decision 1): REPARTIDOR is one again, to carry deliveries.
export const INVITABLE_ROLES = ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;

/* eslint-disable indent -- known false positive of the base `indent` rule
   with decorators on class properties, see the rest of the project DTOs
   (cash-register/dto, catalog/dto, purchases/dto, etc.) */
export class CreateInvitationDto {
  @IsEmail()
  email: string;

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
