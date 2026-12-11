import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * P2-3: Order Cancellation Request DTO
 *
 * Accepts optional reason for audit trail. Implementation details:
 * - Only RECIBIDO, CONFIRMADO, ENTREGA_FALLIDA states are cancellable
 * - CONFIRMADO cancellations trigger stock reversal (ENTRADA creation)
 * - All cancellations create audit log entries
 */
export class CancelOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}

/** P04-V03 — what the store asks the customer to change; they read it in the chat and the order. */
export class RequestOrderChangeDto {
  @IsString()
  @MinLength(3, { message: 'Contale al cliente qué hay que cambiar.' })
  @MaxLength(500)
  motivo: string;
}
