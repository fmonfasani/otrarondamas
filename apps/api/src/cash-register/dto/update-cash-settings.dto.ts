import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

/* eslint-disable indent */
export class UpdateCashSettingsDto {
  // D-CASH-02: the business's own difference threshold, in pesos.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  umbralDiferencia?: number;

  // The fixed float the register usually opens with (suggested amount when opening), in pesos.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  fondoFijo?: number;

  // D-CASH-21: hour (0-23, Argentina) at which the business day starts.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  inicioDiaHora?: number;
}
