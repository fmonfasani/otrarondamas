import { CondicionIvaReceptor, TipoDocumentoReceptor } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/* eslint-disable indent -- known false positive of the base `indent` rule
   with decorators on class properties, see the rest of the project DTOs
   (cash-register/dto, catalog/dto, purchases/dto, etc.) */
export class CreateCustomerDto {
  @IsString()
  @MinLength(1)
  nombre: string;

  // Optional in the model (Cliente.email: String?) — unlike Proveedor, a
  // counter customer may have no email. When it IS sent, it must be a valid
  // email.
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsOptional()
  @IsString()
  direccion?: string;

  /** OR-B4-046 D6 (stage C4): pays the wholesale price. Only who changes prices sets it. */
  @IsOptional()
  @IsBoolean()
  esMayorista?: boolean;

  /** D-CUS-03 A: who receives the invoice. Type and number go together (see receiver.ts). */
  @IsOptional()
  @IsEnum(TipoDocumentoReceptor)
  tipoDocumento?: TipoDocumentoReceptor | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  numeroDocumento?: string | null;

  @IsOptional()
  @IsEnum(CondicionIvaReceptor)
  condicionIvaReceptor?: CondicionIvaReceptor | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  razonSocial?: string | null;
}
