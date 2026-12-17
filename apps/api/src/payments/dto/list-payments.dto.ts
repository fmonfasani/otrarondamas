import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { COUNTER_METHODS } from '../payment-methods';

export const PAYMENT_STATES = [
  'PENDIENTE',
  'EN_PROCESO',
  'APROBADO',
  'RECHAZADO',
  'CANCELADO',
  'REEMBOLSADO_PARCIAL',
  'REEMBOLSADO_TOTAL',
] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** GET /cobros/movimientos (D-PAY-11): read-only list of the business's payments. */
export class ListPaymentsDto {
  /** First day, YYYY-MM-DD, Argentina time. Defaults to today. */
  @IsOptional()
  @Matches(DAY)
  desde?: string;

  /** Last day (inclusive), YYYY-MM-DD, Argentina time. Defaults to `desde`. */
  @IsOptional()
  @Matches(DAY)
  hasta?: string;

  @IsOptional()
  @IsIn([...COUNTER_METHODS, 'MERCADOPAGO', 'cambio'])
  medio?: string;

  @IsOptional()
  @IsIn(PAYMENT_STATES)
  estado?: (typeof PAYMENT_STATES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}
