import { Transform, Type } from 'class-transformer';
import { SupplierDocumentTaxesDto } from './create-supplier-document.dto';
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
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/* eslint-disable indent */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One line of the document, already matched to a product of the business (D-DOC-06). */
export class LoadDocumentLineDto {
  @IsString()
  @IsNotEmpty()
  productoId: string;

  /** The supplier's code as printed; remembered for the next load (BR-DOC-009). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  codigoProveedor?: string;

  /** Plan v2 stage D: the description as printed; learned to match a document without codes. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  descripcionProveedor?: string;

  /** Invoiced, in base units. */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  cantidad: number;

  /** Per base unit, as printed: with IVA, or without it when the document says so (D-DOC-03). */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  costoUnitario: number;

  /** The line's IVA rate in percent (21 when not said); it converts the printed price. */
  @IsOptional()
  @IsIn([0, 2.5, 5, 10.5, 21, 27])
  alicuotaIva?: number;

  /** What arrived; the rest is a shortage (D-DOC-08). */
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  recibido: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  vencimiento?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  numeroLote?: string;

  /** The line's internal taxes per base unit (impuestos internos): added to its cost. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  impuestoInterno?: number;

  /** D-DOC-07: the quantity as printed («0.003»), to learn how the supplier writes it. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 30)
  cantidadTexto?: string;

  /** D-DOC-07: the units in the supplier's box the reading used, when it knew it. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  porBulto?: number;
}

/**
 * SSD-PROC-DOC-001 E1 (DOC-V03 «Confirmar»): an invoice or delivery note with its lines, loaded in
 * one step. With `compraId` it completes that order; without it, the order is created already
 * issued (D-DOC-09).
 */
export class LoadSupplierDocumentDto extends SupplierDocumentTaxesDto {
  /** D-DOC-03: the line prices are printed without IVA (an «A» invoice usually). */
  @IsOptional()
  @IsBoolean()
  preciosSinIva?: boolean;

  @IsOptional()
  @IsString()
  compraId?: string;

  /** Plan v2 stage G: the «Por revisar» document this load comes from; its photos go with it. */
  @IsOptional()
  @IsUUID()
  bandejaId?: string;

  /**
   * Plan v2 stage I: how many lines the person corrected from the AI reading. Absent when the
   * document was not read with AI. It feeds the supplier's standing («ya entra solo»).
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  correccionesLectura?: number;

  @IsIn(['FACTURA', 'REMITO'])
  tipo: 'FACTURA' | 'REMITO';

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

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  vencimiento?: string;

  /** Plan v2 stage H: the day the goods arrived, apart from the document's date; today if absent. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaRecepcion?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  importe: number;

  @IsOptional()
  @Transform(trim)
  @Matches(/^\d{14}$/, { message: 'El CAE tiene 14 números.' })
  cae?: string;

  @IsOptional()
  @IsBoolean()
  sinAutorizacion?: boolean;

  /** Plan v2 stage A: the receiver's CUIT printed on the document; another CUIT is kept as the reason. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
  @Matches(/^\d{11}$/, { message: 'El CUIT del receptor tiene 11 números.' })
  cuitReceptor?: string;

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
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LoadDocumentLineDto)
  renglones: LoadDocumentLineDto[];
}

export class MatchLineDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 60)
  codigo?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 200)
  descripcion?: string;
}

/** D-DOC-06: lines to match, by the supplier's code (or a barcode) and the description. */
export class MatchLinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => MatchLineDto)
  renglones: MatchLineDto[];
}

/**
 * Plan v2 stage B: the supplier of a first invoice, made from what it prints. The name comes from
 * ARCA's register when it answers; the name read on the document is the fallback.
 */
export class SupplierFromDocumentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
  @Matches(/^\d{11}$/, { message: 'El CUIT tiene 11 números.' })
  cuit: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 120)
  nombre?: string;
}

/** D-DOC-05: the text the camera or a scanner read from the ARCA QR. */
export class ReadQrDto {
  @IsString()
  @Length(10, 2000)
  texto: string;
}

/** Plan v2 stage H: a code scanned on a box as the goods are unloaded. */
export class ScanArrivalDto {
  @IsString()
  @Length(1, 200)
  codigo: string;
}

/** D-DOC-11: one product of a supplier's combo and how many base units one combo brings. */
export class ComboComponentDto {
  @IsString()
  @IsNotEmpty()
  productoId: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(100000)
  cantidad: number;
}

/** D-DOC-11: a supplier's combo, by the code printed on its documents. */
export class SupplierComboDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Length(1, 60)
  codigo: string;

  @Transform(trim)
  @IsString()
  @Length(1, 200)
  descripcion: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ComboComponentDto)
  componentes: ComboComponentDto[];
}

/** DOC-V06: how the supplier writes the quantities, set by hand; null learns it again. */
export class SupplierQuantityFormatDto {
  @IsOptional()
  @IsIn(['UNIDADES', 'BULTOS_PUNTO_UNIDADES', 'COLUMNA_UNIDAD', null])
  cantidad: 'UNIDADES' | 'BULTOS_PUNTO_UNIDADES' | 'COLUMNA_UNIDAD' | null;
}
