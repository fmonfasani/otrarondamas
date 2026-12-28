import { IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

/** D-PROC-11 / PROC-V08: a person's decision on one row of a list in review. */
export class DecidePriceListRowDto {
  @IsOptional()
  @IsUUID()
  productoId?: string;

  @IsOptional()
  @IsBoolean()
  ignorar?: boolean;
}

/** The multipart fields that come with the file. */
export class CreatePriceListFields {
  /** The chosen columns as JSON (`{"codigo":0,"costo":3,...}`); detected from the headers when missing. */
  @IsOptional()
  @IsString()
  columnas?: string;

  /** The day the list is valid from, YYYY-MM-DD; today when missing. */
  @IsOptional()
  @IsString()
  listaFecha?: string;
}
