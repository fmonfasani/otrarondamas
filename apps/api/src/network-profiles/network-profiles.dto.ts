import { IsBoolean, IsISO8601, IsOptional, IsString, Length, MaxLength } from 'class-validator';

/** SSD-PRF-001 §8 — PUT /red/perfil. The alias is normalized and checked in the service. */
export class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(31) alias?: string;
  @IsOptional() @IsString() @Length(1, 60) nombreVisible?: string;
  @IsOptional() @IsString() @MaxLength(280) bio?: string;
  @IsOptional() @IsString() @MaxLength(80) zonaProvincia?: string;
  @IsOptional() @IsString() @MaxLength(80) zonaLocalidad?: string;
  @IsOptional() @IsISO8601({ strict: true }) fechaNacimiento?: string;
}

export class PublishProfileDto {
  @IsBoolean() consentimiento!: boolean;
}
