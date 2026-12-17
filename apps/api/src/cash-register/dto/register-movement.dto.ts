import {
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

// RF-09: 'expenses and withdrawals only by the owner or authorized users'
// (protected with @RequirePermission('caja.gastos') in the controller, see
// cash-register.controller.ts). This endpoint is for MANUAL movements —
// 'Venta' type movements are generated automatically by the system from
// payments.service.ts, they are not entered by hand here.
const MANUAL_MOVEMENT_TYPES = ['Ingreso', 'Egreso', 'Gasto', 'Retiro'] as const;

/* eslint-disable indent */
export class RegisterMovementDto {
  @IsIn(MANUAL_MOVEMENT_TYPES)
  tipo: (typeof MANUAL_MOVEMENT_TYPES)[number];

  @IsNumber()
  @IsPositive()
  monto: number;

  // VAL-CASH-04: at most 200 characters. VAL-CASH-05 (required for Gasto, Egreso and Retiro)
  // is checked in the service, after the register state, so a closed register still says so.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  descripcion?: string;

  // BR-CASH-031: the same key again (double click, the phone retrying after a lost answer)
  // returns the first movement instead of recording a second one. Same length as Ventas' key.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
