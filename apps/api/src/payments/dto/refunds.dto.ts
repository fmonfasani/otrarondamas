import { IsIn, IsOptional, IsString, Length } from 'class-validator';

/** GET /cobros/reembolsos (D-PAY-05 A): which part of the tray. */
export class ListRefundsDto {
  /** `pendientes`: to do by hand or failed; `hechos`: done. Defaults to `pendientes`. */
  @IsOptional()
  @IsIn(['pendientes', 'hechos'])
  vista?: 'pendientes' | 'hechos';
}

/** POST …/confirmar (D-PAY-13 A): the money was given back outside Wapsell. */
export class ConfirmRefundDto {
  /** Transfer or operation number of the refund made by hand. */
  @IsString()
  @Length(3, 100)
  referencia!: string;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  nota?: string;
}
