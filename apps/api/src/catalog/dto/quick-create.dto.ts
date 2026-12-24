import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CreateProductDto } from './create-product.dto';

/** SSD-CAT-ALTA-001 §24: the body of the quick create. */
export class QuickCreateDto extends CreateProductDto {
  // A retry with the same key answers with the product already made (BR-ALTA-010).
  @IsUUID()
  claveIdempotencia: string;

  // What the camera or the scanner read: a manufacturer barcode or the business's own code.
  @IsOptional()
  @IsString()
  @MaxLength(80)
  codigo?: string;

  @IsBoolean()
  crearQr: boolean;

  // The base item whose suggestion filled the form: the product stays linked to it (F1e E4).
  @IsOptional()
  @IsUUID()
  catalogoBaseItemId?: string;
}
