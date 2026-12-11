import { IsNumber, IsOptional, IsPositive, IsUUID } from 'class-validator';

/* eslint-disable indent */
export class CreatePurchaseItemDto {
  @IsUUID()
  productoId: string;

  /**
   * Mercadería F1c: bought in this presentation (caja x12…); then `cantidadPedida` counts boxes
   * and `costoUnitario` is the cost of one box. Stored in base units.
   */
  @IsOptional()
  @IsUUID()
  presentacionId?: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  cantidadPedida: number;

  @IsNumber()
  @IsPositive()
  costoUnitario: number;
}
