import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CreateOrderItemDto } from './create-order-item.dto';

/* eslint-disable indent */
/** OR-B4-054, fase 2b — how the customer receives the order. */
export class DeliveryChoiceDto {
  @IsIn(['RETIRO', 'ENVIO'])
  tipo: 'RETIRO' | 'ENVIO';

  @ValidateIf((o: DeliveryChoiceDto) => o.tipo === 'ENVIO')
  @IsString()
  @MinLength(3, { message: 'Escribí la dirección de entrega.' })
  @MaxLength(200)
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  indicaciones?: string;

  @ValidateIf((o: DeliveryChoiceDto) => o.tipo === 'ENVIO')
  @IsNumber()
  lat?: number;

  @ValidateIf((o: DeliveryChoiceDto) => o.tipo === 'ENVIO')
  @IsNumber()
  lng?: number;
}

/**
 * STORE-V1-03 — order of a signed-in store customer. Only the items and how to receive it: the
 * name, email and phone come from the customer's account, never from the request.
 */
export class CustomerOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryChoiceDto)
  entrega?: DeliveryChoiceDto;

  /** P04-V03: notes for the store («sin hielo, tocar timbre 2B»). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observaciones?: string;

  /** D-PAY-22: how the customer pays it; Mercado Pago unless they chose transfer. */
  @IsOptional()
  @IsIn(['MERCADOPAGO', 'transferencia'])
  medio?: 'MERCADOPAGO' | 'transferencia';

  /** SSD-ATR-001: the creator's code, typed or kept from their link. A bad one never stops the order. */
  @IsOptional()
  @IsString()
  codigoAtribucion?: string;

  /** Where the code came from; typed unless it says LINK. */
  @IsOptional()
  @IsIn(['LINK', 'CODIGO_CHECKOUT'])
  codigoVia?: 'LINK' | 'CODIGO_CHECKOUT';

  /** When the customer opened the creator's link (it counts for 7 days, D-RED-06). */
  @IsOptional()
  @IsISO8601()
  linkVistoAt?: string;
}

/** D-PAY-23: «Ya transferí», with the operation number if the customer has it. */
export class DeclareTransferDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  referencia?: string;
}

/** A buyer's saved address (OR-B4-054, fase 2b). */
export class SaveAddressDto {
  @IsString()
  @MinLength(1, { message: 'Poné un nombre a la dirección, por ejemplo «Casa».' })
  @MaxLength(40)
  etiqueta: string;

  @IsString()
  @MinLength(3, { message: 'Escribí la dirección.' })
  @MaxLength(200)
  direccion: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  indicaciones?: string;

  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;
}
