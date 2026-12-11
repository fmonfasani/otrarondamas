import { IsNumber, IsOptional, IsPositive, IsUUID } from 'class-validator';

/* eslint-disable indent */
export class CreateOrderItemDto {
  @IsUUID()
  productoId: string;

  /** F1c: the presentation (pack x6…); omitted = the base unit. */
  @IsOptional()
  @IsUUID()
  presentacionId?: string;

  /** In presentations when there is one («2» packs), otherwise in base units. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  cantidad: number;
}
