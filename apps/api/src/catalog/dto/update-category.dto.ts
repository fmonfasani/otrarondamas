import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** F2a — rename and/or (de)activate a category (Familia). */
export class UpdateCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

/** F2a — rename, (de)activate and/or move a subcategory (Subfamilia) to another category. */
export class UpdateSubcategoryDto extends UpdateCategoryDto {
  @IsOptional()
  @IsUUID()
  familiaId?: string;
}

/** F2a — move products of a subcategory to another one (all of them, or the ones listed). */
export class MoveProductsDto {
  @IsUUID()
  destinoSubfamiliaId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsUUID('all', { each: true })
  productoIds?: string[];
}
