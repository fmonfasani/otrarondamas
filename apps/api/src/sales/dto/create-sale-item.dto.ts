import { IsNumber, IsPositive, IsUUID, IsOptional, Min } from 'class-validator';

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

  @IsOptional()
  @IsNumber()
  @Min(0)
  descuentoItem?: number;
}
