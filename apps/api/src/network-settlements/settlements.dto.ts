import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const AMOUNT_MESSAGE = { message: 'El monto va en pesos, con hasta 2 decimales.' };
const NOT_ZERO = /[1-9]/;

export class YearDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2026)
  @Max(2100)
  anio?: number;
}

export class ListSettlementsDto extends YearDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  mes?: number;

  @IsOptional()
  @IsIn(['ABIERTA', 'A_PAGAR', 'SIN_PAGO', 'PAGADA_INFORMADA', 'PAGADA_CONFIRMADA', 'EN_DISPUTA'])
  estado?: string;
}

/** «-500.00» takes off. */
export class AdjustDto {
  @Matches(/^-?\d{1,12}(\.\d{1,2})?$/, AMOUNT_MESSAGE)
  @Matches(NOT_ZERO, { message: 'El ajuste no puede ser cero.' })
  monto: string;

  @Transform(trim)
  @IsString()
  @Length(10, 300, { message: 'Contá el motivo, entre 10 y 300 caracteres.' })
  motivo: string;
}

/** What was agreed for a fee «a convenir»; it may have been nothing. */
export class PriceDto {
  @Matches(AMOUNT, AMOUNT_MESSAGE)
  monto: string;
}

export class PaymentDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha va como AAAA-MM-DD.' })
  fecha: string;

  @Matches(AMOUNT, AMOUNT_MESSAGE)
  @Matches(NOT_ZERO, { message: 'El pago tiene que ser mayor a cero.' })
  monto: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120, { message: 'La referencia tiene hasta 120 caracteres.' })
  referencia?: string;

  /** D-STL-05 A: the number of the creator's invoice. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40, { message: 'El número de comprobante tiene hasta 40 caracteres.' })
  comprobanteCreador?: string;
}

export class NotReceivedDto {
  @Transform(trim)
  @IsString()
  @Length(3, 300, { message: 'Contá qué pasó, entre 3 y 300 caracteres.' })
  motivo: string;
}
