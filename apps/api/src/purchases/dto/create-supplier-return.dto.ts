import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateReturnItemDto {
  @IsString()
  @IsNotEmpty()
  productoId: string;

  // PROC-V13: without a lot, the service takes this purchase's lot that expires first and has stock.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  loteId?: string;

  @IsNumber()
  @Min(1)
  cantidad: number;

  @IsNumber()
  @Min(0)
  costoUnitario: number;
}

export class CreateSupplierReturnDto {
  @IsString()
  @IsNotEmpty()
  motivo: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateReturnItemDto)
  items: CreateReturnItemDto[];

  // D-PROC-13: the same key again (double click, retry) returns the first return.
  @IsOptional()
  @IsString()
  @Length(8, 100)
  idempotencyKey?: string;
}
