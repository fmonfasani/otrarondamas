import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/* eslint-disable indent */
export class OpenCashRegisterDto {
  // D-CASH-06 (Owner, 2026-12-15): a register may open with no change ($0).
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  montoInicial: number;

  // BR-CASH-043 / D-CASH-25: required by the service only when the amount differs from the last
  // closing (3 to 200 characters).
  @IsOptional()
  @IsString()
  @MaxLength(200)
  motivoMontoInicial?: string;
}
