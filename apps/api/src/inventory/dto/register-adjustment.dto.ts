import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  NotEquals,
} from 'class-validator';
import { ADJUSTMENT_CAUSES, type AdjustmentCause } from '../movement-causes';

/* eslint-disable indent -- known false positive of the base ESLint
   `indent` rule with TypeScript decorators on class properties (it does
   not understand `@Decorator()` before a property) — same pattern already
   used in the rest of the project DTOs (see cash-register/dto,
   sales/dto/create-sale.dto.ts, auth/dto/login.dto.ts). */

// INV-AJ-01: the adjustment is on a specific batch, chosen by the user
// (not a batch the system resolves automatically, unlike
// SalesService.deductStock(), which does resolve it via FIFO — here the
// use case is 'I physically counted and this specific batch has a
// difference', so the batch is an input, not something to infer).
export class RegisterAdjustmentDto {
  @IsUUID()
  loteId: string;

  // Variation, not resulting total: positive adds stock, negative
  // subtracts it. 0 is explicitly rejected (@NotEquals): an adjustment that
  // changes nothing makes no sense as an operation.
  // SSD-INV-001 D-INV-05 A (Owner, 2026-12-21): up to 3 decimals here; the service then
  // applies the product's unit (quantities.ts): kilo, litre and metre take decimals,
  // everything else stays whole.
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 })
  @NotEquals(0)
  cantidad: number;

  // D-INV-04 A (Owner 2027-01-01): the cause is chosen from a fixed list, so shrinkage can be
  // measured by cause. The reason in words is optional, except for «Otro».
  @IsIn(ADJUSTMENT_CAUSES)
  causa: AdjustmentCause;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;
}
