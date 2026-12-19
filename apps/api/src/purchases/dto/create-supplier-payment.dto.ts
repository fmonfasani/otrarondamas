import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Length, Min } from 'class-validator';

/** D-PROC-07 / BR-PROC-033: how a supplier is paid. */
export const SUPPLIER_PAYMENT_METHODS = ['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'OTRO'] as const;
export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export class CreateSupplierPaymentDto {
  @IsNumber()
  @Min(0.01)
  monto: number;

  // D-PROC-07: one of four values. When it is missing, medioPago (the old free text) is read.
  @IsOptional()
  @IsIn(SUPPLIER_PAYMENT_METHODS)
  medio?: SupplierPaymentMethod;

  // Kept for clients that still send the text; mapped to `medio` (SSD-PROC-001 §36).
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  medioPago?: string;

  // BR-PROC-033: required for CHEQUE and TRANSFERENCIA (the cheque or transfer number).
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
