import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { CreatePurchaseItemDto } from './create-purchase-item.dto';

/**
 * D-PROC-09 / BR-PROC-016: a draft order can be corrected before it is issued. Every field is
 * optional; `items`, when sent, replaces all the lines of the draft.
 */
/* eslint-disable indent */
export class UpdatePurchaseDto {
  @IsOptional()
  @IsUUID()
  proveedorId?: string;

  @IsOptional()
  @IsDateString()
  fechaRecepcionEsperada?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items?: CreatePurchaseItemDto[];
}
