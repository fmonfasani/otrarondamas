import { IsNotEmpty, IsNumber, IsOptional, IsString, Length, Min } from 'class-validator';

export class CreateSupplierPaymentDto {
  @IsNumber()
  @Min(0.01)
  monto: number;

  @IsString()
  @IsNotEmpty()
  medioPago: string; // Transferencia, Efectivo, Cheque, etc.

  @IsString()
  @IsOptional()
  referencia?: string;

  @IsString()
  @IsOptional()
  notas?: string;

  // D-PROC-13: the same key again (double click, retry) returns the first payment.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
