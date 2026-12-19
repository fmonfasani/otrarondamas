import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Length,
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

  // D-PROC-13: the same key again (double click, retry) returns the first receipt.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
