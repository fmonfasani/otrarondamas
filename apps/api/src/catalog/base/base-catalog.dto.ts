import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  ArrayMinSize,
  IsNumber,
  IsUUID,
  Max,
  Min,
  ValidateNested,
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const rubros = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => String(v).trim().toLowerCase()).filter(Boolean) : value;

export class CreateBaseCatalogDto {
  @Transform(trimmed)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre!: string;

  @IsIn(['MARCA', 'PLANTILLA_RUBRO'])
  tipo!: 'MARCA' | 'PLANTILLA_RUBRO';

  @IsOptional()
  @Transform(rubros)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  rubros?: string[];

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(500)
  descripcion?: string;
}

export class UpdateBaseCatalogDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre?: string;

  @IsOptional()
  @Transform(rubros)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  rubros?: string[];

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(500)
  descripcion?: string;

  @IsOptional()
  @IsIn(['BORRADOR', 'PUBLICADO'])
  estado?: 'BORRADOR' | 'PUBLICADO';
}

export class AdoptBaseItemDto {
  @IsUUID()
  itemId!: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(999_999_999)
  costo!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999)
  precioMinorista!: number;
}

/** D-CATB-02 — the owner puts a Wapsell category in one of their own Familia + Subfamilia. */
export class AdoptEquivalenceDto {
  @Transform(trimmed)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  categoria!: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(80)
  subcategoria?: string;

  @IsUUID()
  familiaId!: string;

  @IsUUID()
  subfamiliaId!: string;
}

/** F1e E2 — the products to copy, each with the business's own cost and price. */
export class AdoptBaseItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AdoptBaseItemDto)
  items!: AdoptBaseItemDto[];

  /** D-CATB-01: the business's distributor for these products (one of its Proveedores). */
  @IsOptional()
  @IsUUID()
  proveedorId?: string;

  /** D-CATB-02: categories the owner chose; the rest use the saved one, or the name. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AdoptEquivalenceDto)
  equivalencias?: AdoptEquivalenceDto[];
}

/** F1e E4 — apply the base's update to a copied product, or keep the business's own. */
export class ResolveBaseUpdateDto {
  @IsBoolean()
  aplicar!: boolean;
}
