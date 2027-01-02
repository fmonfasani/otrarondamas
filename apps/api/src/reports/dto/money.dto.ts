import {
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
} from 'class-validator';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '../money-flow';

/* eslint-disable indent -- false positive of the base rule with decorated properties */

/** POST /reportes/ingresos-y-gastos/gastos — paid outside purchases and the cash register. */
export class CreateExpenseDto {
  @IsIn(EXPENSE_CATEGORIES)
  categoria: ExpenseCategory;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999_999_999)
  monto: number;

  /** The day it was paid, YYYY-MM-DD; today when missing. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nota?: string;

  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}

/** POST /reportes/ingresos-y-gastos/gastos/:id/anular — it was written by mistake. */
export class VoidExpenseDto {
  @IsString()
  @Length(3, 300)
  motivo: string;
}
