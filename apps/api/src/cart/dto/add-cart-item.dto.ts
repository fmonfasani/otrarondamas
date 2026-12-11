import { IsNumber, IsOptional, IsPositive, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';

export class AddCartItemDto {
  @IsUUID()
  productoId!: string;

  /** F1c: the presentation (pack x6…); omitted = the base unit. */
  @IsOptional()
  @IsUUID()
  presentacionId?: string;

  /** In presentations when there is one, otherwise in base units. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Type(() => Number)
  cantidad!: number;
}
