import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

/** Confirming a bulk load. Replacing photos needs its own explicit yes. */
export class ConfirmImportDto {
  @ApiPropertyOptional({
    description: 'Sí a borrar las fotos actuales de los productos con REEMPLAZAR.',
  })
  @IsOptional()
  @IsBoolean()
  reemplazarFotos?: boolean;
}
