import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PLANES } from '../../negocio/planes';

const IDS = PLANES.map((p) => p.id);

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
/** D-PLT-03 — the plan Wapsell gives a Business. */
export class ChangeBusinessPlanDto {
  @IsIn(IDS)
  plan: (typeof IDS)[number];
}

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
/** OR-B4-076 — Wapsell's share of the plan (0 removes it), for some months (6 by default). */
export class SetGratificationDto {
  @IsInt()
  @Min(0)
  @Max(100)
  porcentaje: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  meses?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  motivo?: string;
}
/* eslint-enable indent */
