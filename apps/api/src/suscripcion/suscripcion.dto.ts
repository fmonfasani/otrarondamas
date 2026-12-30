import { IsString, MaxLength } from 'class-validator';

/** OR-B4-072: the plan the Owner pays for, and the email of the Mercado Pago account that pays. */
export class SubscribeDto {
  @IsString()
  @MaxLength(20)
  plan!: string;

  @IsString()
  @MaxLength(254)
  email!: string;
}
