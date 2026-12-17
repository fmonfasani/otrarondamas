import { IsIn, IsNumber, IsOptional, IsPositive, IsString, Length } from 'class-validator';
import { COUNTER_METHODS, CounterMethod } from '../../payments/payment-methods';

/* eslint-disable indent */
export class CreateSalePaymentDto {
  @IsIn(COUNTER_METHODS)
  medio: CounterMethod;

  @IsNumber()
  @IsPositive()
  monto: number;

  // Cash only: what the customer hands over. It may be > amount (change is
  // computed).
  @IsOptional()
  @IsNumber()
  @IsPositive()
  montoRecibido?: number;

  // Transfer / QR: operation number, origin CBU, etc. Card: the terminal's receipt number (cupón),
  // required (BR-PAY-029).
  @IsOptional()
  @IsString()
  referencia?: string;

  // Same key again (double click, network retry) → the first payment is returned, not a new one.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
