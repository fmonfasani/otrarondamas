import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Platform · Catálogos base: what Wapsell sends to load the base catalogs and decide proposals. */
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

export class ListBaseProposalsDto {
  @IsOptional()
  @IsIn(['PENDIENTE', 'APROBADA', 'RECHAZADA'])
  estado?: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
}

export class ApproveBaseProposalDto {
  @IsUUID()
  catalogoId!: string;
}

export class RejectBaseProposalDto {
  @Transform(trimmed)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  motivo!: string;
}
