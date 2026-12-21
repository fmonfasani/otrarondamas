import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

/* eslint-disable indent -- same false positive with property decorators as the other DTOs */

export class CreateInventorySessionDto {
  // Optional note: what is being counted («góndola de bebidas», «cierre de mes»).
  @IsOptional()
  @IsString()
  @MaxLength(160)
  nota?: string;
}

export const READ_SOURCES = ['CAMARA', 'LECTOR', 'TECLADO'] as const;

/**
 * SSD-INV-QR-001 §10.3: one read. Without `cantidad` a read counts one (one per scan); with it the
 * person counted many at once (§7.1: scan once and type 24). A box's barcode counts its factor.
 */
export class ScanDto {
  @IsString()
  @MaxLength(512)
  codigo: string;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 })
  @Min(0.001)
  cantidad?: number;

  @IsIn(READ_SOURCES)
  fuente: (typeof READ_SOURCES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  dispositivoId?: string;

  // The client's key for this read: a retried request counts once (§13 idempotencia).
  @IsUUID()
  claveIdempotencia: string;
}

/** §7.1: the person fixes a count before closing; the read history keeps the correction. */
export class CorrectCountDto {
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 })
  @Min(0)
  cantidad: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  motivo: string;

  @IsUUID()
  claveIdempotencia: string;
}
