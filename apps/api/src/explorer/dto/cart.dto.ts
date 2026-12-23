import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** A cart holds at most this many stores, and each store this many lines. */
export const MAX_CART_STORES = 20;
export const MAX_CART_LINES = 50;

/* eslint-disable indent */
export class CartLineDto {
  @IsUUID()
  productoId!: string;

  /** The presentation (pack x6…); omitted = the base unit. */
  @IsOptional()
  @IsUUID()
  presentacionId?: string | null;

  /** In presentations when there is one («2» packs), otherwise in base units. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(100_000)
  cantidad!: number;
}

export class CartStoreDto {
  @IsString()
  @MaxLength(120)
  slug!: string;

  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items!: CartLineDto[];
}

/** OR-B4-063 — the cart as the customer has it on the screen: the lines of each store. */
export class CartDto {
  @IsArray()
  @ArrayMaxSize(MAX_CART_STORES)
  @ValidateNested({ each: true })
  @Type(() => CartStoreDto)
  tiendas!: CartStoreDto[];
}
/* eslint-enable indent */
