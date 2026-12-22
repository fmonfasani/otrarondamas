import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/* eslint-disable indent -- same false positive with property decorators as the other DTOs */

/** SSD-INV-QR-001 §4.3 rule 2: the external codes a person may attach (the QR is generated). */
export const EXTERNAL_TYPES = ['EAN13', 'EAN8', 'UPC', 'GTIN14', 'PROVEEDOR', 'OTRO'] as const;
export type ExternalType = (typeof EXTERNAL_TYPES)[number];

export class AddIdentifierDto {
  // D-INVQR-09: left out when the code comes from a scan in the count; the API deduces it.
  @IsOptional()
  @IsIn(EXTERNAL_TYPES)
  tipo?: ExternalType;

  @IsString()
  @MaxLength(80)
  valor: string;

  // Only for a supplier code: whose code it is (§4.3 rule 3, keep the origin).
  @IsOptional()
  @IsUUID()
  proveedorId?: string;
}

export class ResolveCodeDto {
  // What the camera or the scanner read, or what the person typed (a URL fits).
  @IsString()
  @MaxLength(512)
  codigo: string;
}

/** Most products and copies in one print job (§16: big batches go in several jobs). */
export const MAX_PRINT_PRODUCTS = 500;
export const MAX_COPIES = 50;
export const MAX_LABELS_PER_JOB = 2000;

export class PrintItemDto {
  @IsUUID()
  productoId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_COPIES)
  copias: number;
}

export class CreatePrintJobDto {
  @IsIn([58, 80])
  anchoPapel: 58 | 80;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  impresora?: string;

  // The client's key: sending the same job twice (a retried request) creates it once.
  @IsUUID()
  claveIdempotencia: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PRINT_PRODUCTS)
  @ValidateNested({ each: true })
  @Type(() => PrintItemDto)
  items: PrintItemDto[];
}

/** What the printer side reports (§8.4): sent, accepted by the agent, confirmed, or failed. */
export const PRINT_RESULTS = ['ENVIADO', 'ACEPTADO', 'COMPLETADO', 'FALLIDO'] as const;
export type PrintResult = (typeof PRINT_RESULTS)[number];

export class PrintResultDto {
  @IsIn(PRINT_RESULTS)
  estado: PrintResult;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  error?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  etiquetasConfirmadas?: number;
}
