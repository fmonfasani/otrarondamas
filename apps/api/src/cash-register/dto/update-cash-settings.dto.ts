import { IsNumber, Max, Min } from 'class-validator';

/* eslint-disable indent */
export class UpdateCashSettingsDto {
  // D-CASH-02: the business's own difference threshold, in pesos.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  umbralDiferencia: number;
}
