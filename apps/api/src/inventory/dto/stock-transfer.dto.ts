import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/* eslint-disable indent -- same false positive with property decorators as the other DTOs */

const QUANTITY = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 };

export class RequestedProductDto {
  @IsUUID()
  productoId: string;

  @IsNumber(QUANTITY)
  @Min(0.001)
  cantidad: number;
}

/** SSD-SUC-001 P-SUC-07: what one branch asks another for. */
export class CreateStockTransferDto {
  @IsUUID()
  origenSucursalId: string;

  @IsUUID()
  destinoSucursalId: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => RequestedProductDto)
  items: RequestedProductDto[];

  // The client's key: a retried request does not ask twice.
  @IsUUID()
  idempotencyKey: string;
}

/** Every step says which version of the transfer the person was looking at (§30). */
export class TransferStepDto {
  @IsInt()
  @Min(1)
  version: number;

  @IsUUID()
  idempotencyKey: string;
}

export class TransferReasonDto extends TransferStepDto {
  @IsString()
  @IsNotEmpty({ message: 'Escribí el motivo.' })
  @MaxLength(300)
  motivo: string;
}

export class CancelTransferDto extends TransferStepDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

export class ApprovedItemDto {
  @IsUUID()
  itemId: string;

  @IsNumber(QUANTITY)
  @Min(0)
  aprobado: number;
}

/** Without `items`, everything that was asked for is approved. */
export class ApproveTransferDto extends TransferStepDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ApprovedItemDto)
  items?: ApprovedItemDto[];
}

/** What came of one lot. What is not named here is still on the way. */
export class ReceivedLotDto {
  @IsUUID()
  loteId: string;

  @IsNumber(QUANTITY)
  @Min(0)
  recibido: number;

  @IsOptional()
  @IsNumber(QUANTITY)
  @Min(0)
  daniado?: number;

  @IsOptional()
  @IsNumber(QUANTITY)
  @Min(0)
  faltante?: number;
}

export class ReceiveTransferDto extends CancelTransferDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ReceivedLotDto)
  lotes: ReceivedLotDto[];
}

/** BR-SUC-038: where each unit of the difference ended. */
export class SolvedLotDto {
  @IsUUID()
  loteId: string;

  @IsOptional()
  @IsNumber(QUANTITY)
  @Min(0)
  perdido?: number;

  @IsOptional()
  @IsNumber(QUANTITY)
  @Min(0)
  aparecido?: number;

  @IsOptional()
  @IsNumber(QUANTITY)
  @Min(0)
  devuelto?: number;
}

export class ResolveTransferDto extends TransferReasonDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SolvedLotDto)
  lotes: SolvedLotDto[];
}
