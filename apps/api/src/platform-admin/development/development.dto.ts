import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  ACTIVIDAD_ESTADOS,
  COMENTARIO_VISIBILIDADES,
  TICKET_ALCANCES,
  TICKET_ESTADOS,
  TICKET_NATURALEZAS,
  TICKET_PRIORIDADES,
  TICKET_SEVERIDADES,
} from './ticket-states';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */

/** A new INTERNO ticket (CLIENTE tickets are born from the Owner's PedidoWapsell). */
export class CreateDevTicketDto {
  @IsString()
  @MinLength(5)
  @MaxLength(160)
  titulo: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  descripcion?: string;

  @IsIn(TICKET_NATURALEZAS)
  naturaleza: (typeof TICKET_NATURALEZAS)[number];

  @IsIn(TICKET_ALCANCES)
  alcance: (typeof TICKET_ALCANCES)[number];

  @IsOptional()
  @IsIn(TICKET_PRIORIDADES)
  prioridad?: (typeof TICKET_PRIORIDADES)[number];

  @IsOptional()
  @IsIn(TICKET_SEVERIDADES)
  severidad?: (typeof TICKET_SEVERIDADES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  responsable?: string;
}

/** Fields the platform admin edits in the Canvas (state moves have their own endpoint). */
export class UpdateDevTicketDto {
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(160)
  titulo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  descripcion?: string;

  @IsOptional()
  @IsIn(TICKET_NATURALEZAS)
  naturaleza?: (typeof TICKET_NATURALEZAS)[number];

  @IsOptional()
  @IsIn(TICKET_ALCANCES)
  alcance?: (typeof TICKET_ALCANCES)[number];

  @IsOptional()
  @IsIn(TICKET_PRIORIDADES)
  prioridad?: (typeof TICKET_PRIORIDADES)[number];

  @IsOptional()
  @IsIn(TICKET_SEVERIDADES)
  severidad?: (typeof TICKET_SEVERIDADES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  responsable?: string;

  /** '' clears the date. */
  @IsOptional()
  @ValidateIf((_, value) => value !== '')
  @IsDateString()
  fechaObjetivo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  criteriosAceptacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  proximaAccion?: string;
  /** Corte 2: the project of this ticket; '' unlinks it. */
  @IsOptional()
  @IsString()
  proyectoId?: string;
}

export class MoveDevTicketDto {
  @IsIn(TICKET_ESTADOS)
  estado: (typeof TICKET_ESTADOS)[number];

  /** Why (required to block or reject). */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  motivo?: string;

  /** What was done (required to resolve). */
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  resolucion?: string;

  /** The answer the Owner reads (required to resolve or reject a CLIENTE ticket). */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  respuestaCliente?: string;
}

export class CreateDevComentarioDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  texto: string;

  @IsOptional()
  @IsIn(COMENTARIO_VISIBILIDADES)
  visibilidad?: (typeof COMENTARIO_VISIBILIDADES)[number];
}

export class CreateDevActividadDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  titulo: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  responsable?: string;

  @IsOptional()
  @IsDateString()
  vence?: string;
}

export class UpdateDevActividadDto {
  @IsIn(ACTIVIDAD_ESTADOS)
  estado: (typeof ACTIVIDAD_ESTADOS)[number];
}
