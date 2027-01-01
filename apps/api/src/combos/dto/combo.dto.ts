import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Most products one combo may have (SSD-CAT-COMBO-001 §33). */
export const COMBO_MAX_PRODUCTS = 20;

/* eslint-disable indent */
/** One product of the combo and how many of its base units one combo brings. */
export class ComboComponentDto {
  @IsUUID()
  productoId: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(10000)
  cantidad: number;
}

/**
 * SSD-CAT-COMBO-001 §24 — a combo as the panel sends it: a total price or a percent off
 * (D-COMBO-05), optional days (D-COMBO-07) and its products.
 */
export class ComboDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  descripcion?: string | null;

  @IsIn(['PRECIO', 'PORCENTAJE'])
  tipo: 'PRECIO' | 'PORCENTAJE';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  precio?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(90)
  descuentoPorcentaje?: number;

  @IsOptional()
  @Matches(DAY, { message: 'desde tiene que ser una fecha AAAA-MM-DD' })
  desde?: string | null;

  @IsOptional()
  @Matches(DAY, { message: 'hasta tiene que ser una fecha AAAA-MM-DD' })
  hasta?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(COMBO_MAX_PRODUCTS)
  @ValidateNested({ each: true })
  @Type(() => ComboComponentDto)
  componentes: ComboComponentDto[];

  /** BR-COMBO-018: in the store. Left out on a change, it stays as it was. */
  @IsOptional()
  @IsBoolean()
  publicado?: boolean;

  /** PUT only: when the panel read the combo; a change made since is refused (§30). */
  @IsOptional()
  @IsISO8601()
  leidoEn?: string;
}
