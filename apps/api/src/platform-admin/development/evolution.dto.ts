import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  CICLO_ESTADOS,
  ENTREGABLE_ESTADOS,
  PROGRAMA_ESTADOS,
  PROYECTO_ESTADOS,
  PROYECTO_TIPOS,
} from './evolution-states';
import { TICKET_PRIORIDADES } from './ticket-states';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */

/** '' clears an optional date. */
const OptionalDate = () => (target: object, key: string) => {
  IsOptional()(target, key);
  ValidateIf((_, value) => value !== '')(target, key);
  IsDateString()(target, key);
};

export class CreateDevCicloDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  nombre: string;

  @IsOptional() @IsString() @MaxLength(4000) diagnostico?: string;
  @IsOptional() @IsString() @MaxLength(4000) objetivos?: string;
  @IsOptional() @IsString() @MaxLength(4000) alcance?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
  @OptionalDate() inicio?: string;
  @OptionalDate() cierrePrevisto?: string;
}

export class UpdateDevCicloDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) nombre?: string;
  @IsOptional() @IsString() @MaxLength(4000) diagnostico?: string;
  @IsOptional() @IsString() @MaxLength(4000) objetivos?: string;
  @IsOptional() @IsString() @MaxLength(4000) alcance?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
  @OptionalDate() inicio?: string;
  @OptionalDate() cierrePrevisto?: string;
  @IsOptional() @IsString() @MaxLength(4000) resultados?: string;
  @IsOptional() @IsString() @MaxLength(4000) evaluacion?: string;
}

export class MoveDevCicloDto {
  @IsIn(CICLO_ESTADOS)
  estado: (typeof CICLO_ESTADOS)[number];
}

export class CreateDevProgramaDto {
  @IsString()
  @Matches(/^[A-Z0-9-]{2,20}$/, { message: 'El código va en mayúsculas, números o guiones' })
  codigo: string;

  @IsString() @MinLength(3) @MaxLength(120) nombre: string;
  @IsOptional() @IsString() @MaxLength(2000) descripcion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
}

export class UpdateDevProgramaDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) nombre?: string;
  @IsOptional() @IsString() @MaxLength(2000) descripcion?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
  @IsOptional() @IsIn(PROGRAMA_ESTADOS) estado?: (typeof PROGRAMA_ESTADOS)[number];
}

export class CreateDevProyectoDto {
  @IsString() @MinLength(5) @MaxLength(160) nombre: string;
  @IsIn(PROYECTO_TIPOS) tipo: (typeof PROYECTO_TIPOS)[number];
  @IsOptional() @IsString() programaId?: string;
  @IsOptional() @IsString() @MaxLength(4000) objetivo?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
  @IsOptional() @IsIn(TICKET_PRIORIDADES) prioridad?: (typeof TICKET_PRIORIDADES)[number];
}

export class UpdateDevProyectoDto {
  @IsOptional() @IsString() @MinLength(5) @MaxLength(160) nombre?: string;
  @IsOptional() @IsIn(PROYECTO_TIPOS) tipo?: (typeof PROYECTO_TIPOS)[number];
  /** '' unlinks the program. */
  @IsOptional() @IsString() programaId?: string;
  @IsOptional() @IsString() @MaxLength(4000) objetivo?: string;
  @IsOptional() @IsString() @MaxLength(4000) justificacion?: string;
  @IsOptional() @IsString() @MaxLength(4000) alcance?: string;
  @IsOptional() @IsString() @MaxLength(4000) exclusiones?: string;
  @IsOptional() @IsString() @MaxLength(120) responsable?: string;
  @IsOptional() @IsIn(TICKET_PRIORIDADES) prioridad?: (typeof TICKET_PRIORIDADES)[number];
  @OptionalDate() inicio?: string;
  @OptionalDate() fechaObjetivo?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) avance?: number;
  @IsOptional() @IsString() @MaxLength(4000) criteriosAceptacion?: string;
  @IsOptional() @IsString() @MaxLength(4000) resultado?: string;
}

export class MoveDevProyectoDto {
  @IsIn(PROYECTO_ESTADOS) estado: (typeof PROYECTO_ESTADOS)[number];
  /** Why (required to suspend or cancel). */
  @IsOptional() @IsString() @MaxLength(2000) motivo?: string;
}

export class LinkDevCicloDto {
  @IsOptional() @IsString() @MaxLength(2000) alcanceEnCiclo?: string;
}

export class CreateDevHitoDto {
  @IsString() @MinLength(3) @MaxLength(160) nombre: string;
  @IsOptional() @IsString() @MaxLength(1000) criterio?: string;
  @OptionalDate() fechaPrevista?: string;
}

export class UpdateDevHitoDto {
  @OptionalDate() fechaPrevista?: string;
  @OptionalDate() fechaReal?: string;
}

export class CreateDevEntregableDto {
  @IsString() @MinLength(3) @MaxLength(160) nombre: string;
  @IsOptional() @IsString() hitoId?: string;
}

export class MoveDevEntregableDto {
  @IsIn(ENTREGABLE_ESTADOS) estado: (typeof ENTREGABLE_ESTADOS)[number];
  @IsOptional() @IsString() @MaxLength(500) evidencia?: string;
}
