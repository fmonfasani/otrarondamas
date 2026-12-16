import { IsString, Length } from 'class-validator';

/** D-SAL-02: why the sale is voided (required, it stays on the sale and in the audit trail). */
export class AnnulSaleDto {
  @IsString()
  @Length(3, 300)
  motivo: string;
}
