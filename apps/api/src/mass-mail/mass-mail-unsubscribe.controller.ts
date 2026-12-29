import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { MassMailService } from './mass-mail.service';

/* eslint-disable indent */
export class UnsubscribeDto {
  @IsString()
  @MaxLength(700)
  e: string;

  @IsString()
  @MaxLength(64)
  t: string;
}
/* eslint-enable indent */

/**
 * SSD-MAIL-001 v0.8 (D-MAIL-11 A) — «Darme de baja». Public: whoever got the mail has no session.
 * The link's signature is the only key, and it can only unsubscribe the address it was made for.
 * The customers' site (/baja) calls this, for its page and for the one-click POST of mail apps.
 */
@ApiExcludeController()
@Controller('correo-masivo')
export class MassMailUnsubscribeController {
  constructor(private readonly mass: MassMailService) {}

  @Public()
  @Post('baja')
  @HttpCode(200)
  unsubscribe(@Body() dto: UnsubscribeDto) {
    return this.mass.unsubscribe(dto.e, dto.t);
  }
}
