import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */

export const ENTIDADES = ['TICKET', 'PROYECTO', 'CICLO', 'PROGRAMA'] as const;
export type TipoEntidad = (typeof ENTIDADES)[number];
export const NIVELES = ['ALTO', 'MEDIO', 'BAJO'] as const;
export const DECISION_ESTADOS = ['PROPUESTA', 'APROBADA', 'RECHAZADA', 'REEMPLAZADA'] as const;
export const RIESGO_TIPOS = ['RIESGO', 'BLOQUEO'] as const;
export const RIESGO_ESTADOS = ['ABIERTO', 'MITIGANDO', 'MATERIALIZADO', 'CERRADO'] as const;
export const DEPENDENCIA_TIPOS = ['BLOQUEA', 'REQUIERE', 'RELACIONADO', 'DUPLICA'] as const;

export class EntidadRefDto {
  @IsIn(ENTIDADES) tipoEntidad: TipoEntidad;
  @IsUUID() entidadId: string;
}

export class CreateDevDecisionDto {
  @IsString() @MinLength(5) @MaxLength(200) titulo: string;
  @IsOptional() @IsString() @MaxLength(4000) contexto?: string;
  @IsOptional() @IsString() @MaxLength(4000) alternativas?: string;
  @IsOptional() @IsString() @MaxLength(4000) decision?: string;
  @IsOptional() @IsString() @MaxLength(4000) justificacion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EntidadRefDto)
  afecta?: EntidadRefDto[];
}

export class UpdateDevDecisionDto {
  @IsOptional() @IsString() @MinLength(5) @MaxLength(200) titulo?: string;
  @IsOptional() @IsString() @MaxLength(4000) contexto?: string;
  @IsOptional() @IsString() @MaxLength(4000) alternativas?: string;
  @IsOptional() @IsString() @MaxLength(4000) decision?: string;
  @IsOptional() @IsString() @MaxLength(4000) justificacion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class MoveDevDecisionDto {
  @IsIn(DECISION_ESTADOS) estado: (typeof DECISION_ESTADOS)[number];
  /** The decision that replaces this one (required for REEMPLAZADA). */
  @IsOptional() @IsUUID() reemplazadaPorId?: string;
}

export class CreateDevRiesgoDto {
  @IsIn(RIESGO_TIPOS) tipo: (typeof RIESGO_TIPOS)[number];
  @IsIn(ENTIDADES) tipoEntidad: TipoEntidad;
  @IsUUID() entidadId: string;
  @IsString() @MinLength(5) @MaxLength(2000) descripcion: string;
  @IsIn(NIVELES) probabilidad: (typeof NIVELES)[number];
  @IsIn(NIVELES) impacto: (typeof NIVELES)[number];
  @IsOptional() @IsString() @MaxLength(2000) mitigacion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class UpdateDevRiesgoDto {
  @IsOptional() @IsIn(RIESGO_ESTADOS) estado?: (typeof RIESGO_ESTADOS)[number];
  @IsOptional() @IsIn(NIVELES) probabilidad?: (typeof NIVELES)[number];
  @IsOptional() @IsIn(NIVELES) impacto?: (typeof NIVELES)[number];
  @IsOptional() @IsString() @MaxLength(2000) mitigacion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class CreateDevDependenciaDto {
  @IsIn(ENTIDADES) tipoOrigen: TipoEntidad;
  @IsUUID() origenId: string;
  @IsIn(ENTIDADES) tipoDestino: TipoEntidad;
  @IsUUID() destinoId: string;
  @IsIn(DEPENDENCIA_TIPOS) tipo: (typeof DEPENDENCIA_TIPOS)[number];
  @IsOptional() @IsString() @MaxLength(2000) descripcion?: string;
}
