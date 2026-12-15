import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

// D-CASH-05 (Owner, 2026-12-15): each person sets their own 4-digit PIN to receive the cash.
// Whoever has a password confirms it; an account that only signs in with Google has none.
/* eslint-disable indent */
export class SetCashPinDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'El PIN tiene que tener 4 números' })
  pin: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;
}
