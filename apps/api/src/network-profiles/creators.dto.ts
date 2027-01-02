import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { FORMATOS, MAX_PORTFOLIO, MAX_REDES, MAX_RUBROS, REDES } from './creator-rules';

/** SSD-CRE-001 §8.1 — PUT /red/creador/vidriera. */
export class UpdateShowcaseDto {
  @IsOptional() @IsString() @MaxLength(80) titular?: string;
  @IsOptional() @IsString() @MaxLength(1000) presentacion?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RUBROS)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  rubroIds?: string[];
  @IsOptional() @IsBoolean() aceptaPropuestas?: boolean;
}

export class SocialLinkDto {
  @IsIn(REDES) red!: (typeof REDES)[number];
  @IsString() @MaxLength(500) url!: string;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) seguidoresDeclarados?: number;
}

/** PUT /red/creador/redes — the full list replaces the current one. */
export class PutSocialLinksDto {
  @IsArray()
  @ArrayMaxSize(MAX_REDES)
  @ValidateNested({ each: true })
  @Type(() => SocialLinkDto)
  redes!: SocialLinkDto[];
}

/** POST /red/creador/servicios (all fields) and PUT /:id (any field). */
export class CreatorServiceDto {
  @IsOptional() @IsString() @Length(3, 80) titulo?: string;
  @IsOptional() @IsString() @MaxLength(500) descripcion?: string;
  @IsOptional() @IsIn(FORMATOS) formato?: (typeof FORMATOS)[number];
  /** BR-CRE-004: informative «from $», ARS; null = «a convenir». */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999)
  precioDesde?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(90) plazoDias?: number | null;
  @IsOptional() @IsBoolean() activo?: boolean;
}

/** POST /red/creador/portfolio/foto — what goes with the photo (field `archivo`). */
export class PortfolioPhotoDto {
  @IsOptional() @IsString() @MaxLength(80) titulo?: string;
  @IsOptional() @IsString() @MaxLength(80) marcaMencionada?: string;
}

/** POST /red/creador/portfolio — a link item. */
export class PortfolioLinkDto extends PortfolioPhotoDto {
  @IsString() @MaxLength(500) url!: string;
}

/** PUT /red/creador/portfolio/orden — every item id, in the new order. */
export class PortfolioOrderDto {
  @IsArray()
  @ArrayMaxSize(MAX_PORTFOLIO)
  @IsString({ each: true })
  ids!: string[];
}
