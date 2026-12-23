import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { Public } from '../decorators/public.decorator';
import {
  bindBrowser,
  STORE_GOOGLE_COOKIE,
  StoreGoogleService,
  webAppUrl,
} from '../store-google.service';
import { FacebookLoginService } from './facebook-login.service';

/* eslint-disable indent */
export class FacebookCodeDto {
  @IsString() @MaxLength(4000) alta: string;
  @IsOptional() @IsEmail() @MaxLength(200) email?: string;
}

export class FacebookConfirmDto {
  @IsString() @MaxLength(4000) alta: string;
  @Matches(/^\d{6}$/, { message: 'El código tiene 6 números.' }) codigo: string;
}
/* eslint-enable indent */

/**
 * «Continuar con Facebook» for the universal buyer (OR-B4-061).
 *   GET  /auth/comprador/facebook             hands the browser to Facebook
 *   GET  /auth/facebook/callback              Facebook's answer → a session, or the ticket of the
 *                                             first time, back to /registro/facebook in the web
 *   POST /auth/comprador/facebook/codigo      first time: a code to the email
 *   POST /auth/comprador/facebook/confirmar   first time: the code → buyer session
 */
@ApiTags('auth-comprador')
@Controller('auth')
export class FacebookLoginController {
  private readonly logger = new Logger('FacebookSignIn');

  constructor(
    private readonly facebook: FacebookLoginService,
    private readonly flows: StoreGoogleService,
  ) {}

  @Public()
  @Get('comprador/facebook')
  @ApiExcludeEndpoint()
  async start(@Query('web') web: string | undefined, @Res() res: Response) {
    const { state, nonce } = await this.flows.issue({ kind: 'facebook', web });
    const dialog = this.facebook.dialogUrl(state);
    if (dialog) bindBrowser(res, nonce);
    res.redirect(dialog ?? webAppUrl('/registro', { error: 'facebook' }));
  }

  @Public()
  @Get('facebook/callback')
  @ApiExcludeEndpoint()
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Headers('cookie') cookie: string | undefined,
    @Res() res: Response,
  ) {
    res.clearCookie(STORE_GOOGLE_COOKIE, { path: '/auth' });
    try {
      const flow = typeof state === 'string' ? await this.flows.read(state, cookie) : null;
      if (flow?.kind !== 'facebook') throw new Error('not started in this browser, or too old');
      // No code: the person said no in Facebook.
      if (typeof code !== 'string' || !code) throw new Error('no code (declined)');
      const result = await this.facebook.finish(code);
      res.redirect(webAppUrl('/registro/facebook', { ...result, web: flow.web }));
    } catch (error) {
      // For the team: the reason, never the person's email, name or token.
      this.logger.warn(
        JSON.stringify({ event: 'facebook.signin.failed', reason: (error as Error).message }),
      );
      res.redirect(webAppUrl('/registro', { error: 'facebook' }));
    }
  }

  @Public()
  @Post('comprador/facebook/codigo')
  @HttpCode(HttpStatus.OK)
  sendCode(@Body() dto: FacebookCodeDto) {
    return this.facebook.sendCode(dto.alta, dto.email);
  }

  @Public()
  @Post('comprador/facebook/confirmar')
  @HttpCode(HttpStatus.OK)
  confirm(@Body() dto: FacebookConfirmDto) {
    return this.facebook.confirm(dto.alta, dto.codigo);
  }
}
