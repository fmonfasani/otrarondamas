import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/* eslint-disable indent */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SupplierDocumentApplicationDto {
  @IsString()
  @IsNotEmpty()
  compraId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  importeAplicado: number;
}

/** Plan v2 stage E: one IVA rate of the document's foot: the net it taxes and the IVA it charges. */
export class SupplierDocumentIvaDto {
  @IsIn([0, 2.5, 5, 10.5, 21, 27])
  alicuota: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  neto: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  iva: number;
}

export const PERCEPTION_KINDS = ['IVA', 'IIBB', 'GANANCIAS', 'OTRA'] as const;

/** Plan v2 stage E: one perception of the foot, by kind; IIBB says its jurisdiction when printed. */
export class SupplierDocumentPerceptionDto {
  @IsIn(PERCEPTION_KINDS)
  tipo: (typeof PERCEPTION_KINDS)[number];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 40)
  jurisdiccion?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  importe: number;
}

/** D-PROC-05 / PROC-V11: a document of the supplier, applied to one or more of its orders. */
/** What the document charges besides the goods, and when its CAE expires (D-DOC-05). */
export class SupplierDocumentTaxesDto {
  /** When the CAE expires, as printed (D-DOC-05). */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  caeVencimiento?: string;

  /** Internal taxes the document charges (impuestos internos): they go into the goods' cost. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  impuestosInternos?: number;

  /** IVA, IIBB and other perceptions: they are owed, but they are not the goods' cost. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  percepciones?: number;

  /** Plan v2 stage E (SPEC-ACC-001 §37.3): net and IVA by rate, as the foot prints them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => SupplierDocumentIvaDto)
  ivas?: SupplierDocumentIvaDto[];

  /** Plan v2 stage E: the untaxed amount («no gravado»). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  netoNoGravado?: number;

  /** Plan v2 stage E: the exempt amount («exento»). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  exento?: number;

  /** Plan v2 stage E: the perceptions one by one; their sum is «percepciones». */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => SupplierDocumentPerceptionDto)
  percepcionesDetalle?: SupplierDocumentPerceptionDto[];
}

export class CreateSupplierDocumentDto extends SupplierDocumentTaxesDto {
  @IsIn(['FACTURA', 'REMITO', 'NOTA_CREDITO', 'NOTA_DEBITO'])
  tipo: 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO';

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(['A', 'B', 'C', 'M', 'E', 'X'])
  letra: string;

  @IsInt()
  @Min(0)
  @Max(99999)
  puntoVenta: number;

  @IsInt()
  @Min(1)
  @Max(99999999)
  numero: number;

  /** YYYY-MM-DD, not after today. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  /** YYYY-MM-DD; without it, fecha + the supplier's days to pay (BR-PROC-029). */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  vencimiento?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  importe: number;

  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{14}$/, { message: 'El CAE tiene 14 números.' })
  cae?: string;

  /** D-DOC-15: printed «SIN CAE» or without the ARCA QR. */
  @IsOptional()
  @IsBoolean()
  sinAutorizacion?: boolean;

  /** Why the amount differs from what was received (D-PROC-05). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 200)
  motivo?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 500)
  notas?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SupplierDocumentApplicationDto)
  compras: SupplierDocumentApplicationDto[];
}
