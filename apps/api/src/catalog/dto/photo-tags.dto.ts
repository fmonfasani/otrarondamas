import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MAX_BATCH, MAX_TAGS, TAG_MAX_LENGTH } from '../product-photos';

/* eslint-disable indent */
/** SSD-CAT-FOTO-001: what changes in one photo. The tags are checked again by tagsOf. */
export class UpdatePhotoDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TAGS)
  @IsString({ each: true })
  @MaxLength(TAG_MAX_LENGTH + 20, { each: true })
  etiquetas?: string[];

  /** Text for people who cannot see the photo; null or empty clears it. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  textoAlternativo?: string | null;

  /** BR-FOTO-005: whether the store shows the version without background when there is one. */
  @IsOptional()
  @IsBoolean()
  usarSinFondo?: boolean;

  /** The photo's updatedAt as the screen read it; a newer photo refuses the change (409). */
  @IsOptional()
  @IsISO8601()
  updatedAt?: string;
}

/** PR-FOTO-03: the form fields that come with the PNG without background. */
export class CutoutDto {
  @IsOptional()
  @IsISO8601()
  updatedAt?: string;
}

/** BR-FOTO-013: tags added to and taken from up to 100 photos at once. */
export class RetagPhotosDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH)
  @IsUUID(undefined, { each: true })
  ids: string[];

  @IsArray()
  @ArrayMaxSize(MAX_TAGS)
  @IsString({ each: true })
  @MaxLength(TAG_MAX_LENGTH + 20, { each: true })
  agregar: string[];

  @IsArray()
  @ArrayMaxSize(MAX_TAGS)
  @IsString({ each: true })
  @MaxLength(TAG_MAX_LENGTH + 20, { each: true })
  quitar: string[];
}
/* eslint-enable indent */
