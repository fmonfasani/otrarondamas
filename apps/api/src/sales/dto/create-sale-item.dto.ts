import { IsNumber, IsPositive, IsString, IsUUID, IsOptional, Length, Min } from 'class-validator';

/* eslint-disable indent */
export class CreateSaleItemDto {
  @IsUUID()
  productoId: string;

  /** Mercadería F1c: the presentation sold (pack x6…); omitted = the base unit. */
  @IsOptional()
  @IsUUID()
  presentacionId?: string;

  /** In presentations when there is one («2» packs), otherwise in base units. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  cantidad: number;

  /** D-SAL-06: manual discount of the line, in pesos. Over the business's cap it needs SALES_ADJUST. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  descuentoItem?: number;

  /** D-SAL-06: why the line was discounted; required on the sale when descuentoItem > 0. */
  @IsOptional()
  @IsString()
  @Length(3, 200)
  motivoDescuento?: string;
}
