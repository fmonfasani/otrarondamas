import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { DETAIL_MAX } from './report-rules';

/** A team reports a person from their chat by its own door. */
const BUYER_KINDS = ['TIENDA', 'PRODUCTO', 'CHAT', 'CREADOR', 'OPINION'] as const;

/* eslint-disable indent */
/** Every report: why, and what the person wants to add. */
export class ReportDto {
  @IsString({ message: 'Elegí un motivo.' }) @MaxLength(20) motivo!: string;
  @IsOptional()
  @IsString()
  @MaxLength(DETAIL_MAX, { message: `Contalo en menos de ${DETAIL_MAX} letras.` })
  detalle?: string;
}

/** What a buyer reports, named as the pages name it. */
export class BuyerReportDto extends ReportDto {
  @IsIn(BUYER_KINDS) tipo!: (typeof BUYER_KINDS)[number];
  /** The store's address, for a store, a product or a comment. */
  @IsOptional() @IsString() @MaxLength(80) tienda?: string;
  @IsOptional() @IsString() @MaxLength(60) productoId?: string;
  /** A customer's comment in «Opiniones». */
  @IsOptional() @IsString() @MaxLength(60) opinionId?: string;
  /** The creator's alias. */
  @IsOptional() @IsString() @MaxLength(60) creador?: string;
  /** A chat of the creator who reports. */
  @IsOptional() @IsString() @MaxLength(60) conversacionId?: string;
}

const STORE_KINDS = ['TIENDA', 'PRODUCTO', 'CHAT', 'OPINION'] as const;

/** What a store's customer reports, always about that store. */
export class StoreReportDto extends ReportDto {
  @IsIn(STORE_KINDS) tipo!: (typeof STORE_KINDS)[number];
  @IsOptional() @IsString() @MaxLength(60) productoId?: string;
  @IsOptional() @IsString() @MaxLength(60) opinionId?: string;
}

export class SuspendDto {
  @IsString() @MaxLength(500, { message: 'El motivo va en menos de 500 letras.' }) motivo!: string;
}

export class DismissReportsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids!: string[];
}
/* eslint-enable indent */
