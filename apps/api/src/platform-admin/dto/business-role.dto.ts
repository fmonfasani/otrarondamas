import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { DESIGN_BASES } from '../business-roles-design.service';

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class CreateBusinessRoleDto {
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  nombre: string;

  @IsIn(DESIGN_BASES)
  base: (typeof DESIGN_BASES)[number];

  @IsOptional()
  @IsUUID()
  copiarDe?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  permisos?: string[];
}

export class UpdateBusinessRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  nombre?: string;

  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  permisos: string[];
}
