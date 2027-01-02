import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FEES, KINDS, REASONS } from './collaboration-rules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = { message: 'La fecha va como AAAA-MM-DD.' };
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CampaignDto {
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'El nombre tiene entre 3 y 80 caracteres.' })
  nombre: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500, { message: 'El objetivo tiene hasta 500 caracteres.' })
  objetivo?: string;

  @Matches(DAY, DAY_MESSAGE)
  desde: string;

  @Matches(DAY, DAY_MESSAGE)
  hasta: string;
}

/** Only what changes. An empty objective clears it. */
export class EditCampaignDto {
  @ValidateIf((o: EditCampaignDto) => o.nombre !== undefined)
  @Transform(trim)
  @IsString()
  @Length(3, 80, { message: 'El nombre tiene entre 3 y 80 caracteres.' })
  nombre?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500, { message: 'El objetivo tiene hasta 500 caracteres.' })
  objetivo?: string;

  @ValidateIf((o: EditCampaignDto) => o.desde !== undefined)
  @Matches(DAY, DAY_MESSAGE)
  desde?: string;

  @ValidateIf((o: EditCampaignDto) => o.hasta !== undefined)
  @Matches(DAY, DAY_MESSAGE)
  hasta?: string;
}

export class ListCampaignsDto {
  @IsOptional()
  @IsIn(['BORRADOR', 'ABIERTA', 'POR_CERRAR', 'CERRADA', 'CANCELADA'])
  estado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  page?: number;
}

export class CancelCampaignDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

export class TermsDto {
  @Matches(DAY, DAY_MESSAGE)
  desde: string;

  @Matches(DAY, DAY_MESSAGE)
  hasta: string;

  @IsIn(FEES)
  honorarioTipo: (typeof FEES)[number];

  /** «15000.00», in ARS. Information only (D-RED-02 A). */
  @ValidateIf((o: TermsDto) => o.honorarioMonto !== undefined)
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'El monto va en pesos, con hasta 2 decimales.' })
  honorarioMonto?: string;

  @ValidateIf((o: TermsDto) => o.honorarioPorcentaje !== undefined)
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'El porcentaje va de 0 a 100.' })
  honorarioPorcentaje?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'Las notas tienen hasta 1000 caracteres.' })
  notas?: string;
}

export class DeliverableDto {
  @IsIn(KINDS)
  tipo: (typeof KINDS)[number];

  @Transform(trim)
  @IsString()
  @Length(3, 300, { message: 'La descripción tiene entre 3 y 300 caracteres.' })
  descripcion: string;

  @Matches(DAY, DAY_MESSAGE)
  fechaLimite: string;
}

export class ProposeAgreementDto {
  /** With or without the «@». */
  @IsString()
  @MaxLength(40)
  creadorAlias: string;

  @IsDefined({ message: 'Faltan los términos del acuerdo.' })
  @ValidateNested()
  @Type(() => TermsDto)
  terminos: TermsDto;

  @IsArray()
  @ArrayMinSize(1, { message: 'Agregá al menos una publicación.' })
  @ArrayMaxSize(20, { message: 'Un acuerdo tiene hasta 20 publicaciones.' })
  @ValidateNested({ each: true })
  @Type(() => DeliverableDto)
  entregables: DeliverableDto[];
}

export class AcceptDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

export class CounterDto extends AcceptDto {
  @IsDefined({ message: 'Faltan los términos del acuerdo.' })
  @ValidateNested()
  @Type(() => TermsDto)
  terminos: TermsDto;
}

/** Turning a proposal down may say why. */
export class RejectDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

/** BR-COL-011. */
export class EndDto {
  @IsIn(REASONS, { message: 'Elegí un motivo.' })
  motivoCodigo: (typeof REASONS)[number];

  @ValidateIf((o: EndDto) => o.motivoCodigo === 'OTRO' || o.motivoTexto !== undefined)
  @Transform(trim)
  @IsString({ message: 'Contá el motivo.' })
  @Length(3, 300, { message: 'El motivo tiene entre 3 y 300 caracteres.' })
  motivoTexto?: string;
}

export class SendDto {
  @IsString()
  @MaxLength(600)
  evidenciaUrl: string;
}

export class ChangesDto {
  @Transform(trim)
  @IsString()
  @Length(3, 500, { message: 'Contá qué cambiar, entre 3 y 500 caracteres.' })
  comentario: string;
}

export class ExtendDto {
  @Matches(DAY, DAY_MESSAGE)
  nuevaFecha: string;
}
