import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

/** D-CASH-11 (Owner, 2026-12-15): one line of the optional count by denomination. */
/* eslint-disable indent */
export class BillCountDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  denominacion: number;

  @IsInt()
  @Min(0)
  cantidad: number;
}
/* eslint-enable indent */

// RF-09: 'cash count confirmed by outgoing and incoming seller' — the user
// who makes the request (usuarioSaliente, see auth) plus an explicit
// usuarioEntranteId in the body. The current schema (ArqueoCaja) has NO
// separate field for 'incoming' — see the limitation documented in
// cash-register.service.ts about this real gap in the model.
/* eslint-disable indent */
export class RegisterCashCountDto {
  @IsUUID()
  usuarioEntranteId: string;

  @IsNumber()
  @Min(0)
  efectivoContado: number;

  // D-CASH-05: the 4-digit PIN of whoever receives the cash, typed by them.
  @IsString()
  @Matches(/^\d{4}$/, { message: 'El PIN tiene que tener 4 números' })
  pinEntrante: string;

  // D-CASH-11: optional; when sent, it has to add up to efectivoContado.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => BillCountDto)
  detalleBilletes?: BillCountDto[];
}
