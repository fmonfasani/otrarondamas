import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { BusinessContextService } from '../business-context/business-context.service';
import {
  AUTHENTICATED,
  CanonicalPermission,
} from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { PHOTO_MAX_BYTES } from '../catalog/product-photos';
import { sendPhoto } from '../catalog/product-photos.service';
import { LOGO_MAX_BYTES, NegocioService } from './negocio.service';
import { LOGO_BRIEF_MAX, LOGO_STYLES, type LogoStyle } from './logo-ia';
import { LogoAiService } from './logo-ia.service';
import {
  FOOTER_MAX,
  LOGO_FILLS,
  LOGO_LETTERS,
  LOGO_SHAPES,
  LOGO_TEXT_MAX,
  type LogoFill,
  type LogoLetters,
  type LogoShape,
} from './marca';
import {
  ATTRIBUTE_LAYOUTS,
  BACKDROPS,
  DEPTHS,
  DESCRIPTION_LAYOUTS,
  LIGHTS,
  PHOTO_FITS,
  SHADOWS,
  type ProductStyle,
} from './publicacion';

/* eslint-disable indent */
export class GeneratedLogoDto {
  @IsString()
  @MinLength(1)
  @MaxLength(LOGO_TEXT_MAX * 4)
  texto: string;

  @IsIn(LOGO_SHAPES as unknown as string[])
  forma: LogoShape;

  @IsOptional()
  @IsIn(LOGO_FILLS as unknown as string[])
  relleno?: LogoFill;

  @IsOptional()
  @IsIn(LOGO_LETTERS as unknown as string[])
  letra?: LogoLetters;

  /** A palette id or #RRGGBB; null follows the store. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string | null;
}

export class ProductStyleDto {
  @IsOptional()
  @IsIn(PHOTO_FITS as unknown as string[])
  foto?: ProductStyle['foto'];

  @IsOptional()
  @IsIn(BACKDROPS as unknown as string[])
  fondo?: ProductStyle['fondo'];

  @IsOptional()
  @IsIn(LIGHTS as unknown as string[])
  luz?: ProductStyle['luz'];

  @IsOptional()
  @IsIn(SHADOWS as unknown as string[])
  sombra?: ProductStyle['sombra'];

  @IsOptional()
  @IsIn(DEPTHS as unknown as string[])
  efecto3d?: ProductStyle['efecto3d'];

  @IsOptional()
  @IsIn(ATTRIBUTE_LAYOUTS as unknown as string[])
  atributos?: ProductStyle['atributos'];

  @IsOptional()
  @IsIn(DESCRIPTION_LAYOUTS as unknown as string[])
  descripcion?: ProductStyle['descripcion'];

  /** A palette id or #RRGGBB; null follows the store. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  intensidad?: number;
}

export class UpdateBrandDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  paleta?: string;

  /** A generated logo; null removes the logo. */
  @IsOptional()
  @ValidateNested()
  @Type(() => GeneratedLogoDto)
  logoGenerado?: GeneratedLogoDto | null;

  @IsOptional()
  @IsBoolean()
  logoEnComprobantes?: boolean;

  @IsOptional()
  @IsBoolean()
  contactoEnComprobantes?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(FOOTER_MAX)
  pie?: string;

  /** OR-B4-072: how the store shows its products. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductStyleDto)
  publicacion?: ProductStyleDto;
}

export class LogoAiDto {
  /** What the Business sells, in the Owner's words. */
  @IsString()
  @MaxLength(LOGO_BRIEF_MAX)
  descripcion: string;

  @IsIn(LOGO_STYLES as unknown as string[])
  estilo: LogoStyle;

  /** OR-B4-071 «Mejorar con IA»: keep the shape and the fill of the logo the Owner put together. */
  @IsOptional()
  @IsIn(LOGO_SHAPES as unknown as string[])
  forma?: LogoShape;

  @IsOptional()
  @IsIn(LOGO_FILLS as unknown as string[])
  relleno?: LogoFill;
}
/* eslint-enable indent */

/**
 * Tu marca (Owner decision 2026-12-01). GET: any member of the Business's team (the panel and the
 * receipts use it). Changes: the Owner (BRAND_MANAGE, the Business's identity), checked against the
 * role matrix here so it holds in every authorization mode.
 */
@ApiTags('negocio')
@ApiBearerAuth()
@Controller('negocio/marca')
export class MarcaController {
  constructor(
    private readonly negocio: NegocioService,
    private readonly logoAi: LogoAiService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async context(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!context.role) throw new ForbiddenException('Solo el equipo del negocio');
    return {
      holder: context,
      companyId: await this.businessContext.resolveCompanyId(context.businessId),
    };
  }

  private async owner(user: AuthenticatedUser) {
    const { companyId, holder } = await this.context(user);
    if (!hasCanonicalPermission(holder, 'BRAND_MANAGE')) {
      throw new ForbiddenException('Solo el Owner cambia la marca del negocio');
    }
    return companyId;
  }

  @CanonicalPermission(AUTHENTICATED)
  @Get()
  @ApiOperation({ summary: 'The store palette, logo and document settings' })
  async get(@CurrentUser() user: AuthenticatedUser) {
    const { companyId, holder } = await this.context(user);
    return {
      ...(await this.negocio.brand(companyId)),
      puedeEditar: hasCanonicalPermission(holder, 'BRAND_MANAGE'),
    };
  }

  @CanonicalPermission('BRAND_MANAGE')
  @Patch()
  @ApiOperation({
    summary: 'Change the palette, the generated logo, the documents or the publications (Owner)',
  })
  async update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateBrandDto) {
    const companyId = await this.owner(user);
    return { ...(await this.negocio.updateBrand(companyId, user.id, dto)), puedeEditar: true };
  }

  /** The Owner's own logo: JPG, PNG or WebP, up to 2 MB. */
  @CanonicalPermission('BRAND_MANAGE')
  @Post('logo')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: LOGO_MAX_BYTES + 1024 * 1024 } }),
  )
  @ApiOperation({ summary: 'Upload the Business logo (Owner)' })
  async upload(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: Express.Multer.File) {
    const companyId = await this.owner(user);
    return { ...(await this.negocio.setLogo(companyId, user.id, file)), puedeEditar: true };
  }

  @CanonicalPermission('BRAND_MANAGE')
  @Delete('logo')
  @ApiOperation({ summary: 'Remove the Business logo (Owner)' })
  async remove(@CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.owner(user);
    return { ...(await this.negocio.removeLogo(companyId, user.id)), puedeEditar: true };
  }

  /** The uploaded logo file, for the panel and the receipts. */
  @CanonicalPermission(AUTHENTICATED)
  @Get('logo')
  async logo(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    const { companyId } = await this.context(user);
    sendPhoto(res, await this.negocio.logoFile(companyId), 'private');
  }

  /** OR-B4-069: how many logos with AI are left this month in the plan. */
  @CanonicalPermission('BRAND_MANAGE')
  @Get('logo-ia')
  @ApiOperation({
    summary: 'Logos with AI: available, and the monthly requests of the plan (Owner)',
  })
  async logoAiStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.logoAi.status(await this.owner(user));
  }

  /** Up to four drawings to choose from. Nothing is saved: the chosen one is uploaded as a logo. */
  @CanonicalPermission('BRAND_MANAGE')
  @Post('logo-ia')
  @ApiOperation({ summary: 'Draw logos with AI (Owner)' })
  async createLogos(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogoAiDto) {
    const companyId = await this.owner(user);
    return this.logoAi.logos(companyId, user.id, dto);
  }

  /** OR-B4-070: up to four covers, with the same monthly requests; the chosen one is uploaded. */
  @CanonicalPermission('BRAND_MANAGE')
  @Post('portada-ia')
  @ApiOperation({ summary: 'Draw covers with AI (Owner)' })
  async createCovers(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogoAiDto) {
    const companyId = await this.owner(user);
    return this.logoAi.covers(companyId, user.id, dto.descripcion, dto.estilo);
  }

  /** The cover (Owner, 2026-12-29), the picture on top of Inicio: JPG, PNG or WebP, up to 5 MB. */
  @CanonicalPermission('BRAND_MANAGE')
  @Post('portada')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024 } }),
  )
  @ApiOperation({ summary: 'Upload the Business cover (Owner)' })
  async uploadCover(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const companyId = await this.owner(user);
    return { ...(await this.negocio.setCover(companyId, user.id, file)), puedeEditar: true };
  }

  @CanonicalPermission('BRAND_MANAGE')
  @Delete('portada')
  @ApiOperation({ summary: 'Remove the Business cover (Owner)' })
  async removeCover(@CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.owner(user);
    return { ...(await this.negocio.removeCover(companyId, user.id)), puedeEditar: true };
  }

  /** The cover file, for the team's Inicio. */
  @CanonicalPermission(AUTHENTICATED)
  @Get('portada')
  async cover(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    const { companyId } = await this.context(user);
    sendPhoto(res, await this.negocio.coverFile(companyId), 'private');
  }
}
