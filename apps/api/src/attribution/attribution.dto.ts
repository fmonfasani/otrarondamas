import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** POST /red/atribucion/codigos. The code's shape is checked by the service (CODIGO_INVALIDO). */
export class ProposeCodeDto {
  /** With or without the «@». */
  @IsString()
  @MaxLength(40)
  creadorAlias: string;

  @IsString()
  @MaxLength(40)
  codigo: string;
}

/** GET /red/atribucion/consulta: any text is fine, a bad code is just not valid. */
export class CheckCodeDto {
  @IsString()
  @MaxLength(40)
  codigo: string;
}

/** Argentina calendar days, both included. Defaults to the last 30 days. */
export class AttributionPeriodDto {
  @IsOptional()
  @Matches(DAY, { message: 'PERIODO_INVALIDO' })
  desde?: string;

  @IsOptional()
  @Matches(DAY, { message: 'PERIODO_INVALIDO' })
  hasta?: string;
}

export class AttributedSalesDto extends AttributionPeriodDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  codigo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  page?: number;
}
