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

/** F1e E2 — the products to copy, each with the business's own cost and price. */
export class AdoptBaseItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AdoptBaseItemDto)
  items!: AdoptBaseItemDto[];
}

/** F1e E4 — apply the base's update to a copied product, or keep the business's own. */
export class ResolveBaseUpdateDto {
  @IsBoolean()
  aplicar!: boolean;
}
