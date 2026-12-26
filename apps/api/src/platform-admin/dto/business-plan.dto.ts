import { IsIn } from 'class-validator';
import { PLANES } from '../../negocio/planes';

const IDS = PLANES.map((p) => p.id);

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
/** D-PLT-03 — the plan Wapsell gives a Business. */
export class ChangeBusinessPlanDto {
  @IsIn(IDS)
  plan: (typeof IDS)[number];
}
