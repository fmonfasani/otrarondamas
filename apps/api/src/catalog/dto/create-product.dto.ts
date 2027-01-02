import { AlicuotaIva, UnidadBase } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  ValidateNested,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ATTRIBUTE_NAME_MAX, ATTRIBUTE_VALUE_MAX, MAX_ATTRIBUTES } from '../product-attributes';

export class ProductAttributeDto {
  @IsString()
  @MaxLength(ATTRIBUTE_NAME_MAX)
  nombre: string;

  @IsString()
  @MaxLength(ATTRIBUTE_VALUE_MAX)
  valor: string;
}

/* eslint-disable indent */
export class CreateProductDto {
  // SSD-CAT-ALTA-001 (D-ALTA-05 A): «Contenido: 750 cc», «Color: bordó».
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeDto)
  atributos?: ProductAttributeDto[];
  @IsString()
  @MinLength(1)
  nombre: string;

  // OR-B4-028: optional. When omitted the API generates <Familia prefix>-NNNN.
  @IsOptional()
  @IsString()
  @MinLength(1)
  codigoInterno?: string;

  @IsOptional()
  @IsString()
  codigoBarras?: string;

  @IsOptional()
  @IsString()
  marca?: string;

  // The 4 catalog hierarchy levels are always required (see schema.prisma
  // model Producto) — the "GEN" node of Tipo/Subtipo is used when the
  // category needs no more detail than Family/Subfamily. There is no
  // "partial" hierarchy: a product without an explicit Tipo/Subtipo still
  // points to a real Tipo/Subtipo (the GEN of its Subfamily), never to null.
  @IsUUID()
  familiaId: string;

  @IsUUID()
  subfamiliaId: string;

  @IsUUID()
  tipoId: string;

  @IsUUID()
  subtipoId: string;

  @IsEnum(UnidadBase)
  unidadBase: UnidadBase;

  @IsNumber()
  @IsPositive()
  costo: number;

  @IsNumber()
  @IsPositive()
  precioMinorista: number;

  // D-01: nullable until the wholesale pricing rule is defined — it is
  // accepted if sent, but never computed by assumption.
  @IsOptional()
  @IsNumber()
  @IsPositive()
  precioMayorista?: number;

  // Online Store Phase 6 (RF-06/RF-04): single, global discount as a
  // percentage over precioMinorista. 0-100, no business cap of its own —
  // see the comment in schema.prisma.
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  descuentoPorcentaje?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  // OR-B4-046: published in the store (the Catálogo) and featured first. A new product stays
  // outside the store unless it is published; only an active product is published.
  @IsOptional()
  @IsBoolean()
  publicado?: boolean;

  @IsOptional()
  @IsBoolean()
  destacado?: boolean;

  // OR-B4-046 rule 9 (D9): whether its lots carry an expiry date (FEFO) or not (FIFO).
  @IsOptional()
  @IsBoolean()
  controlaVencimiento?: boolean;

  // D-CAT-01 A: the IVA rate it is invoiced with. Sending it marks it as reviewed by the business.
  @IsOptional()
  @IsEnum(AlicuotaIva)
  alicuotaIva?: AlicuotaIva;

  // Rule 12: what the customer reads on the product page.
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  descripcion?: string;

  // INV-AL-01: threshold for the low-stock alert; 0 (the default) never alerts.
  @IsOptional()
  @IsNumber()
  @Min(0)
  stockMinimo?: number;
}
