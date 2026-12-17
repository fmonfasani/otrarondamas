import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { COUNTER_METHODS, CounterMethod } from '../../payments/payment-methods';
import { CreateSaleItemDto } from './create-sale-item.dto';

// D-SAL-10: no «mayorista» channel — the wholesale price comes from the customer (esMayorista).
// Sales already recorded with it keep it.
const VALID_CHANNELS = ['presencial', 'online'] as const;

/* eslint-disable indent */
export class QuoteSaleDto {
  @IsIn(VALID_CHANNELS)
  canal: (typeof VALID_CHANNELS)[number];

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  /** OR-B4-051 rule 1: the method the whole sale is paid with, which may carry a discount. */
  @IsOptional()
  @IsIn(COUNTER_METHODS)
  medioPago?: CounterMethod;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateSaleItemDto)
  items: CreateSaleItemDto[];
}
