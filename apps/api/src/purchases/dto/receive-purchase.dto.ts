import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { ReceivePurchaseItemDto } from './receive-purchase-item.dto';

/* eslint-disable indent */
export class ReceivePurchaseDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseItemDto)
  items: ReceivePurchaseItemDto[];

  @IsOptional()
  @IsString()
  observaciones?: string;

  /** Plan v2 stage H: the day the goods arrived (YYYY-MM-DD), when it was not today. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaRecepcion?: string;

  // D-PROC-13: the same key again (double click, retry) returns the first receipt.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
