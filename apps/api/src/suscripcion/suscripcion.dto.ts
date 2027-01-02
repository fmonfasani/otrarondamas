import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** OR-B4-074: the plan the Owner pays for, and the email of the Mercado Pago account that pays. */
export class SubscribeDto {
  @IsString()
  @MaxLength(20)
  plan!: string;

  @IsString()
  @MaxLength(254)
  email!: string;
}

/** OR-B4-076: the plan the Owner chooses, from its next debit. */
export class ChangePlanDto {
  @IsString()
  @MaxLength(20)
  plan!: string;

  /** SSD-SUC-001 §36.4: the branches that go on, when not all of them fit in the plan. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  sucursales?: string[];
}
