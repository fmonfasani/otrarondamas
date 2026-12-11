import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** F1b — a presentation of a product: «Pack x6» holds 6 base units. */
export class CreatePresentationDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  nombre!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(100000)
  factorConversion!: number;

  /** GTIN; an empty string clears it. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  codigoBarras?: string;

  /** Null = calculated from the unit price. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999)
  precioManual?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  orden?: number;
}

export class UpdatePresentationDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  nombre?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(100000)
  factorConversion?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  codigoBarras?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999)
  precioManual?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  orden?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
