import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

const trimmed = Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** An optional text: blank clears it. */
const blankToNull = Transform(({ value }) =>
  typeof value === 'string' ? value.trim() || null : value,
);
const code = Transform(({ value }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value,
);
const CODE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const CODE_MESSAGE = 'El código lleva de 1 a 10 letras, números o guiones.';

/* eslint-disable indent */
class BranchDetailsDto {
  @IsOptional()
  @blankToNull
  @IsString()
  @MaxLength(200)
  direccion?: string | null;

  @IsOptional()
  @blankToNull
  @IsString()
  @MaxLength(40)
  telefono?: string | null;

  @IsOptional()
  @blankToNull
  @IsEmail({}, { message: 'Ese email no es válido.' })
  @MaxLength(200)
  email?: string | null;

  /** The person in charge: a `Usuario` of the business. */
  @IsOptional()
  @blankToNull
  @IsString()
  @MaxLength(64)
  responsableId?: string | null;
}

export class CreateBranchDto extends BranchDetailsDto {
  @code
  @Matches(CODE, { message: CODE_MESSAGE })
  codigo: string;

  @trimmed
  @IsString()
  @Length(2, 60, { message: 'El nombre lleva de 2 a 60 letras.' })
  nombre: string;
}

/** The code is not here: BR-SUC-002, it never changes. */
export class UpdateBranchDto extends BranchDetailsDto {
  @IsOptional()
  @trimmed
  @IsString()
  @Length(2, 60, { message: 'El nombre lleva de 2 a 60 letras.' })
  nombre?: string;
}

export class CreatePointOfSaleDto {
  @code
  @Matches(CODE, { message: CODE_MESSAGE })
  codigo: string;

  @trimmed
  @IsString()
  @Length(2, 60, { message: 'El nombre lleva de 2 a 60 letras.' })
  nombre: string;
}

export class UpdatePointOfSaleDto {
  @IsOptional()
  @trimmed
  @IsString()
  @Length(2, 60, { message: 'El nombre lleva de 2 a 60 letras.' })
  nombre?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class SetMemberBranchesDto {
  /** true: every branch, also the ones opened later. */
  @IsBoolean()
  todas: boolean;

  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  sucursalIds: string[];
}
/* eslint-enable indent */
