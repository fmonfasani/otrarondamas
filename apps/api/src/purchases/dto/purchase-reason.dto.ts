import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

/** D-PROC-09 / BR-PROC-017, BR-PROC-018: why an order is cancelled or closed. */
/* eslint-disable indent */
export class PurchaseReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 200)
  motivo: string;
}
