import { IsNumber, Min } from 'class-validator';

/* eslint-disable indent */
export class OpenCashRegisterDto {
  // D-CASH-06 (Owner, 2026-12-15): a register may open with no change ($0).
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoInicial: number;
}
