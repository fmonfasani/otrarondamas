import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import 'multer';
import { PHOTO_MAX_BYTES } from '../../catalog/product-photos';
import { sendPhoto } from '../../catalog/product-photos.service';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Public } from '../decorators/public.decorator';
import { BuyerGoogleStartGuard } from '../guards/store-google-start.guard';
import { CompradorService } from './comprador.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth.types';
import {
  AUTHENTICATED,
  CanonicalPermission,
} from '../../authorization/canonical-permission.decorator';

/* eslint-disable indent */
export class BuyerSignupDto {
  @IsString() @MinLength(2) @MaxLength(120) nombre: string;
  @IsEmail() @MaxLength(200) email: string;
  @IsString() @MinLength(8) @MaxLength(200) password: string;
}

export class BuyerLoginDto {
  @IsEmail() @MaxLength(200) email: string;
  @IsString() @MinLength(1) @MaxLength(200) password: string;
}

export class BuyerVerifyDto {
  @IsString() @MinLength(10) @MaxLength(200) token: string;
}

/** Login por rol: the customer account's password, to join it to the work account. */
export class LinkPasswordDto {
  @IsString() @MinLength(1) @MaxLength(200) password: string;
}
/** Google Play: deleting the buyer account. Password required when the account has one. */
export class DeleteAccountDto {
  @IsString() @MaxLength(20) confirmacion: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
}
/** OR-B4-063: `existente` opens only an account the buyer already has in the store. */
export class EnterBusinessDto {
  @IsOptional() @IsBoolean() existente?: boolean;
}
/* eslint-enable indent */

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * ADR-IDN-001/008 — the universal buyer account.
 *   POST /auth/comprador/registro            email + password; a verification email follows
 *   POST /auth/comprador/verificar           the email link → buyer session
 *   POST /auth/comprador/login               email + password of a verified buyer
 *   GET  /auth/comprador/google              «Continuar con Google» (shared callback)
 *   GET  /auth/comprador/me                  who the buyer session is
 *   GET  /auth/comprador/negocios            businesses on Wapsell (public store data)
 *   POST /auth/comprador/negocio/:slug       enter one store → that store's customer session
 *   POST /auth/comprador/eliminar-cuenta     delete the buyer account (Google Play requirement)
 *   GET  /auth/comprador/unir                SSD-IAM-002 C3: is there a work account to join?
 *   POST /auth/comprador/unir/{clave,mail,confirmar}   join it, from the buyer session
 * Buyer sessions are not accepted by the global JWT guard (they carry `typ`): these endpoints
 * are @Public and read the buyer token themselves.
 */
@ApiTags('auth-comprador')
@Controller('auth/comprador')
export class CompradorController {
  constructor(private readonly buyers: CompradorService) {}

  @Public()
  @Post('registro')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() dto: BuyerSignupDto) {
    return this.buyers.register(dto);
  }

  @Public()
  @Post('verificar')
  @HttpCode(HttpStatus.OK)
  verify(@Body() dto: BuyerVerifyDto) {
    return this.buyers.verify(dto.token);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: BuyerLoginDto) {
    return this.buyers.login(dto.email, dto.password);
  }

  @Public()
  @UseGuards(BuyerGoogleStartGuard)
  @Get('google')
  @ApiExcludeEndpoint()
  google() {
    // BuyerGoogleStartGuard redirects to Google before this runs.
  }

  @Public()
  @Get('me')
  me(@Headers('authorization') authorization?: string) {
    return this.buyers.fromSession(bearer(authorization));
  }

  /** Profile photo (Owner, 2026-12-11): the buyer's stored copy. */
  @Public()
  @Get('foto')
  async photo(@Headers('authorization') authorization: string | undefined, @Res() res: Response) {
    sendPhoto(res, await this.buyers.photoFile(bearer(authorization)), 'private');
  }

  /** Upload the buyer's own photo (JPG, PNG or WebP, up to 5 MB). */
  @Public()
  @Put('foto')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024, files: 1 } }),
  )
  uploadPhoto(
    @Headers('authorization') authorization: string | undefined,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.buyers.uploadPhoto(bearer(authorization), file);
  }

  /** Remove the buyer's photo. */
  @Public()
  @Delete('foto')
  removePhoto(@Headers('authorization') authorization?: string) {
    return this.buyers.removePhoto(bearer(authorization));
  }

  /**
   * Login por rol (Owner, 2026-11-26) — the work account and the customer account of the same
   * person: how they stand, and joining them once (password, one click, or an emailed link).
   * Work sessions only (the global guard checks the staff token; the service refuses others).
   */
  @CanonicalPermission(AUTHENTICATED)
  @Get('vinculo')
  linkStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.buyers.linkStatus(user);
  }

  @CanonicalPermission(AUTHENTICATED)
  @Post('vinculo/entrar')
  @HttpCode(HttpStatus.OK)
  enterAsBuyer(@CurrentUser() user: AuthenticatedUser) {
    return this.buyers.enterAsBuyer(user);
  }

  @CanonicalPermission(AUTHENTICATED)
  @Post('vinculo/clave')
  @HttpCode(HttpStatus.OK)
  linkWithPassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: LinkPasswordDto) {
    return this.buyers.linkWithPassword(user, dto.password);
  }

  @CanonicalPermission(AUTHENTICATED)
  @Post('vinculo/crear')
  @HttpCode(HttpStatus.OK)
  linkCreate(@CurrentUser() user: AuthenticatedUser) {
    return this.buyers.linkCreate(user);
  }

  @CanonicalPermission(AUTHENTICATED)
  @Post('vinculo/mail')
  @HttpCode(HttpStatus.OK)
  linkByEmail(@CurrentUser() user: AuthenticatedUser) {
    return this.buyers.linkByEmail(user);
  }

  @CanonicalPermission(AUTHENTICATED)
  @Post('vinculo/confirmar')
  @HttpCode(HttpStatus.OK)
  linkWithToken(@CurrentUser() user: AuthenticatedUser, @Body() dto: BuyerVerifyDto) {
    return this.buyers.linkWithToken(user, dto.token);
  }

  /**
   * SSD-IAM-002 C3 (D-IAM2-02) — the same joining, started from the buyer session: the buyer
   * proves the work account with its password, or (Google-only work accounts) a fresh email link.
   */
  @Public()
  @Get('unir')
  joinStatus(@Headers('authorization') authorization?: string) {
    return this.buyers.joinStatus(bearer(authorization));
  }

  @Public()
  @Post('unir/clave')
  @HttpCode(HttpStatus.OK)
  joinWithWorkPassword(
    @Body() dto: LinkPasswordDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.buyers.joinWithWorkPassword(bearer(authorization), dto.password);
  }

  @Public()
  @Post('unir/mail')
  @HttpCode(HttpStatus.OK)
  joinByEmail(@Headers('authorization') authorization?: string) {
    return this.buyers.joinByEmail(bearer(authorization));
  }

  @Public()
  @Post('unir/confirmar')
  @HttpCode(HttpStatus.OK)
  joinWithToken(@Body() dto: BuyerVerifyDto, @Headers('authorization') authorization?: string) {
    return this.buyers.joinWithToken(bearer(authorization), dto.token);
  }

  @Public()
  @Get('negocios')
  businesses() {
    return this.buyers.businesses();
  }

  @Public()
  @Post('negocio/:businessSlug')
  @HttpCode(HttpStatus.OK)
  enter(
    @Param('businessSlug') businessSlug: string,
    @Body() dto: EnterBusinessDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.buyers.enterBusiness(bearer(authorization), businessSlug, dto.existente === true);
  }

  @Public()
  @Post('eliminar-cuenta')
  @HttpCode(HttpStatus.OK)
  deleteAccount(@Body() dto: DeleteAccountDto, @Headers('authorization') authorization?: string) {
    return this.buyers.deleteAccount(bearer(authorization), dto);
  }
}
