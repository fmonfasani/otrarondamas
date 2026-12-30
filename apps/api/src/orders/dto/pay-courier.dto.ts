import { IsBoolean, IsOptional } from 'class-validator';

/** D-FUL-04 A — how a courier was paid. */
export class PayCourierDto {
  /** Paid with cash of the register (the default). False: a transfer or money kept elsewhere. */
  @IsOptional()
  @IsBoolean()
  deCaja?: boolean;
}
