import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SEARCH_ORDERS, type SearchOrder } from '../explorer-search';

/** `-32.95,-60.66` as a point; anything else stays as it came, for the validation to refuse it. */
function pointOf(value: unknown) {
  if (typeof value !== 'string') return value;
  const found = /^(-?\d{1,2}(?:\.\d{1,5})?),(-?\d{1,3}(?:\.\d{1,5})?)$/.exec(value);
  return found ? { lat: Number(found[1]), lng: Number(found[2]) } : value;
}

/* eslint-disable indent */
/**
 * Marketplace, step 3 — what the customer asks Wapsell's search. Everything is optional and
 * travels in the link, so a search with its filters can be shared.
 */
export class SearchExplorerDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  rubro?: string;

  /** A category by its name, in any store. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  categoria?: string;

  /** One or more brands (`marca=A&marca=B`). */
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  marca?: string[];

  /** Price range, in pesos, on the price the customer pays. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  max?: number;

  /** «En oferta»: an offer or the product's discount lowers its price today. */
  @IsOptional()
  @IsIn(['1', 'true'])
  oferta?: string;

  /** «Abierto ahora», by the store's opening hours. */
  @IsOptional()
  @IsIn(['1', 'true'])
  abierto?: string;

  @IsOptional()
  @IsIn(SEARCH_ORDERS)
  orden?: SearchOrder;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  pagina?: number;

  /** «Ver más» of Inicio: pages 1 to `pagina` in one answer. */
  @IsOptional()
  @IsIn(['1', 'true'])
  acumular?: string;

  /** The customer's zone, `lat,lng`: in the «variado» order its stores go first. */
  @IsOptional()
  @Transform(({ value }) => pointOf(value))
  @IsObject()
  cerca?: { lat: number; lng: number };
}
