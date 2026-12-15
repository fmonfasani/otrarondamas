import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

// D-CASH-04: like the authorization (D-06), the credentials belong to whoever decides, not to
// the active session. A rejection always carries a reason.
/* eslint-disable indent */
export class RejectCashCountDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  password: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  motivo: string;
}
