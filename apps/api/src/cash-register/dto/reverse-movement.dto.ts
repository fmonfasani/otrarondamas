import { IsString, Length } from 'class-validator';

// D-CASH-08 (Owner, 2026-12-15): a reversal always says why.
/* eslint-disable indent */
export class ReverseMovementDto {
  @IsString()
  @Length(3, 200)
  motivo: string;
}
