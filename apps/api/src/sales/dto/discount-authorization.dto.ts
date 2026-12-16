import { IsEmail, IsString, MinLength } from 'class-validator';

/** D-SAL-06: whoever authorizes a discount over the cap (see authorizations.service.ts). */
/* eslint-disable indent */
export class DiscountAuthorizationDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  password: string;
}
