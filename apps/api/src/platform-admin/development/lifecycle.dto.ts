import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */

export class UpsertDevTransicionDto {
  @IsOptional() @IsString() @MaxLength(4000) alcanzados?: string;
  @IsOptional() @IsString() @MaxLength(4000) parciales?: string;
  @IsOptional() @IsString() @MaxLength(4000) pendientes?: string;
  @IsOptional() @IsString() @MaxLength(4000) aprendizajes?: string;
  @IsOptional() @IsString() @MaxLength(4000) decisiones?: string;
  @IsOptional() @IsString() @MaxLength(4000) oportunidades?: string;
  @IsOptional() @IsString() @MaxLength(4000) propuestas?: string;
}

export class CreateSiguienteCicloDto {
  @IsString() @MinLength(3) @MaxLength(120) nombre: string;
  @IsOptional() @IsDateString() cierrePrevisto?: string;
}

const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;

export class CreateDevReleaseDto {
  @IsString()
  @Matches(VERSION, {
    message: 'La versión va con letras, números, puntos o guiones (ej. 2026.12.1)',
  })
  version: string;
  @IsOptional() @IsString() @MaxLength(120) nombre?: string;
  @IsOptional() @IsUUID() cicloId?: string;
  @IsOptional() @IsString() @MaxLength(4000) notas?: string;
}

export class UpdateDevReleaseDto {
  @IsOptional() @IsString() @MaxLength(120) nombre?: string;
  /** '' unlinks the cycle. */
  @IsOptional() @IsString() cicloId?: string;
  @IsOptional()
  @IsString()
  @Matches(/^$|^[0-9a-f]{7,40}$/i, { message: 'El commit es un SHA (7 a 40 caracteres)' })
  commit?: string;
  @IsOptional() @IsString() @MaxLength(300) pr?: string;
  @IsOptional() @IsString() @MaxLength(300) deploy?: string;
  @IsOptional() @IsString() @MaxLength(4000) notas?: string;
}

export class LinkReleaseDto {
  @IsIn(['TICKET', 'ENTREGABLE']) tipo: 'TICKET' | 'ENTREGABLE';
  @IsUUID() id: string;
}
