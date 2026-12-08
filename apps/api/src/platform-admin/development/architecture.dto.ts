import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */

export const PROCESO_MADUREZ = [
  'RELEVADO',
  'MODELADO_ASIS',
  'VERIFICADO',
  'TOBE_DISENADO',
  'IMPLEMENTADO',
  'AUTOMATIZADO',
] as const;
export const VERSION_TIPOS = ['ASIS', 'TOBE'] as const;
export const COMPONENTE_CAPAS = [
  'PLATAFORMA',
  'DATOS',
  'SEGURIDAD',
  'ERP',
  'BPMN',
  'INFRAESTRUCTURA',
  'FRONTEND',
  'TRANSVERSAL',
] as const;
export const COMPONENTE_MADUREZ = [
  'INEXISTENTE',
  'INICIAL',
  'OPERATIVO',
  'ESTABLE',
  'OPTIMIZADO',
] as const;
export const DEUDA_ESTADOS = ['ABIERTA', 'EN_CURSO', 'SALDADA'] as const;
export const IMPACTOS = ['ALTO', 'MEDIO', 'BAJO'] as const;
/** The default JSON body limit is 100 kB; a BPMN version stays under it. */
export const BPMN_MAX = 95_000;

const CODE = /^[A-Z0-9-]{2,20}$/;
const CODE_MSG = { message: 'El código va en mayúsculas, números o guiones' };

export class CreateDevProcesoDto {
  @IsString() @Matches(CODE, CODE_MSG) codigo: string;
  @IsString() @MinLength(3) @MaxLength(160) nombre: string;
  @IsOptional() @IsString() @MaxLength(120) dominio?: string;
  @IsOptional() @IsString() @MaxLength(2000) objetivo?: string;
}

export class UpdateDevProcesoDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) nombre?: string;
  @IsOptional() @IsString() @MaxLength(120) dominio?: string;
  @IsOptional() @IsString() @MaxLength(2000) objetivo?: string;
  @IsOptional() @IsString() @MaxLength(500) eventoInicio?: string;
  @IsOptional() @IsString() @MaxLength(500) actores?: string;
  @IsOptional() @IsString() @MaxLength(500) modulos?: string;
  @IsOptional() @IsIn(PROCESO_MADUREZ) madurez?: (typeof PROCESO_MADUREZ)[number];
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class CreateDevProcesoVersionDto {
  @IsIn(VERSION_TIPOS) tipo: (typeof VERSION_TIPOS)[number];
  @IsString() @MinLength(50) @MaxLength(BPMN_MAX) bpmnXml: string;
  @IsOptional() @IsString() @MaxLength(2000) notas?: string;
}

export class CreateDevComponenteDto {
  @IsString() @Matches(CODE, CODE_MSG) codigo: string;
  @IsString() @MinLength(3) @MaxLength(160) nombre: string;
  @IsIn(COMPONENTE_CAPAS) capa: (typeof COMPONENTE_CAPAS)[number];
  @IsOptional() @IsIn(COMPONENTE_MADUREZ) madurez?: (typeof COMPONENTE_MADUREZ)[number];
  @IsOptional() @IsString() @MaxLength(2000) descripcion?: string;
}

export class UpdateDevComponenteDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) nombre?: string;
  @IsOptional() @IsIn(COMPONENTE_CAPAS) capa?: (typeof COMPONENTE_CAPAS)[number];
  @IsOptional() @IsIn(COMPONENTE_MADUREZ) madurez?: (typeof COMPONENTE_MADUREZ)[number];
  @IsOptional() @IsString() @MaxLength(2000) descripcion?: string;
  @IsOptional() @IsString() @MaxLength(500) modulos?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class CreateDevDeudaDto {
  @IsString() @MinLength(5) @MaxLength(2000) descripcion: string;
  @IsIn(IMPACTOS) impacto: (typeof IMPACTOS)[number];
}

export class UpdateDevDeudaDto {
  @IsIn(DEUDA_ESTADOS) estado: (typeof DEUDA_ESTADOS)[number];
}
