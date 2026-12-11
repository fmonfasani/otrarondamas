import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBaseProposalDto {
  @IsUUID()
  productoId!: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(500)
  comentario?: string;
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
