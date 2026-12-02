import { IsString, MaxLength, MinLength } from 'class-validator';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class RejectDossierDto {
  /** What the person has to correct, in plain words (shown to them in Mi legajo). */
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo: string;
}
