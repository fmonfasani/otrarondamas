import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const TIPOS = ['CAMBIO_ROL', 'ROL_NUEVO', 'OTRO'] as const;
const ESTADOS = ['EN_CURSO', 'RESUELTO', 'RECHAZADO'] as const;

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class CreatePedidoWapsellDto {
  @IsIn(TIPOS)
  tipo: (typeof TIPOS)[number];

  @IsString()
  @MinLength(5)
  @MaxLength(120)
  asunto: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  detalle: string;
}

export class AnswerPedidoWapsellDto {
  @IsIn(ESTADOS)
  estado: (typeof ESTADOS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  respuesta?: string;
}
