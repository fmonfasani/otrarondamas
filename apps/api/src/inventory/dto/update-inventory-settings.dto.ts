import { IsInt, Max, Min } from 'class-validator';
import { MAX_EXPIRY_NOTICE_DAYS, MIN_EXPIRY_NOTICE_DAYS } from '../inventory-settings';

/* eslint-disable indent */
export class UpdateInventorySettingsDto {
  /** SSD-INV-001 D-INV-06: how many days ahead the expiry alert looks, for this business. */
  @IsInt()
  @Min(MIN_EXPIRY_NOTICE_DAYS)
  @Max(MAX_EXPIRY_NOTICE_DAYS)
  diasAvisoVencimiento: number;
}
