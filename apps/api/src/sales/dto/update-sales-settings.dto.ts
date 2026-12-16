import { IsNumber, Max, Min } from 'class-validator';

/* eslint-disable indent */
export class UpdateSalesSettingsDto {
  /** D-SAL-06: highest manual discount a seller may give on a line without authorization, in %. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  topeDescuentoManual: number;
}
