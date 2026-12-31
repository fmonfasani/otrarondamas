import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PLAN_FREQUENCIES, type PlanFrequency } from '../../customers/payment-plan';
import { COUNTER_METHODS, CounterMethod } from '../../payments/payment-methods';

/* eslint-disable indent -- false positive of the base rule with decorated properties */

/** Same limit for a debt and a collection: a slip of the finger, not a corner shop's debt. */
const MAX_AMOUNT = 999_999_999;

/** POST /cuenta-corriente/:clienteId/deudas — what the customer already owed. */
export class CreatePriorDebtDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_AMOUNT)
  monto: number;

  /** Since when, YYYY-MM-DD; today when missing. */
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

/** POST /cuenta-corriente/:clienteId/deudas/:deudaId/anular — it was written by mistake. */
export class VoidPriorDebtDto {
  @IsString()
  @Length(3, 300)
  motivo: string;
}

/** PUT /cuenta-corriente/configuracion — whether the automatic rules stop a sale (OR-B4-082). */
export class CreditSettingsDto {
  @IsBoolean()
  reglas: boolean;
}

/** PUT /cuenta-corriente/:clienteId/credito — what the Owner decides for one customer. */
export class SetCreditDto {
  @IsBoolean()
  suspendido: boolean;

  /** The most they may owe; null leaves it to the rules. */
  @ValidateIf((dto: SetCreditDto) => dto.limite !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_AMOUNT)
  limite: number | null;

  /** Required to suspend. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

/** POST /cuenta-corriente/:clienteId/acuerdos — paying in installments. */
export class CreatePlanDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_AMOUNT)
  total: number;

  @IsInt()
  @Min(1)
  @Max(60)
  cuotas: number;

  @IsIn(PLAN_FREQUENCIES)
  frecuencia: PlanFrequency;

  /** YYYY-MM-DD, today or later. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  primerVencimiento: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nota?: string;
}

/** POST /cuenta-corriente/:clienteId/cobros — the customer pays all or part of what they owe. */
export class CollectDebtDto {
  @IsIn(COUNTER_METHODS)
  medio: CounterMethod;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_AMOUNT)
  monto: number;

  /** Cash only: what the customer hands over (the change is computed). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_AMOUNT)
  montoRecibido?: number;

  /** Operation number, or the terminal's receipt number for a card (BR-PAY-029). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referencia?: string;

  /** The same key again (double click, retry) answers the first collection. */
  @IsOptional()
  @IsString()
  @Length(8, 80)
  idempotencyKey?: string;
}
