import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import type { Response } from 'express';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { Public } from '../auth/decorators/public.decorator';
import { sendPhoto } from '../catalog/product-photos.service';
import { CreatorInstagramService } from './creator-instagram.service';

export class InstagramCodeDto {
  @IsString() @Length(1, 2000) code!: string;
}

/**
 * OR-B4-061 — «Conectar mi Instagram» in the creator's showcase. As in the rest of /red, the
 * person comes from the buyer session, never from the request.
 *   GET    /red/creador/instagram/enlace?state=   Instagram's screen, for the web to go there
 *   POST   /red/creador/instagram                 connect with the code Instagram gave
 *   POST   /red/creador/instagram/actualizar      read it again now
 *   DELETE /red/creador/instagram                 disconnect and delete what it gave
 *   GET    /red/creador/instagram/foto · /red/@/:alias/instagram/foto
 *   POST   /red/instagram/baja                    Meta's signed notice: removed, or «delete my data»
 */
@ApiTags('red-creadores')
@Controller('red')
export class CreatorInstagramController {
  constructor(
    private readonly instagram: CreatorInstagramService,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get('creador/instagram/enlace')
  async link(@Query('state') state: unknown, @Headers('authorization') authorization?: string) {
    const person = await this.person(authorization);
    if (typeof state !== 'string' || !/^[\w-]{16,64}$/.test(state)) {
      throw new BadRequestException('Pedido inválido.');
    }
    return this.instagram.authorizeUrl(person, state);
  }

  @Public()
  @Post('creador/instagram')
  @HttpCode(HttpStatus.OK)
  async connect(@Body() dto: InstagramCodeDto, @Headers('authorization') authorization?: string) {
    return this.instagram.connect(await this.person(authorization), dto.code);
  }

  @Public()
  @Post('creador/instagram/actualizar')
  @HttpCode(HttpStatus.OK)
  async refresh(@Headers('authorization') authorization?: string) {
    return this.instagram.refresh(await this.person(authorization));
  }

  @Public()
  @Delete('creador/instagram')
  async disconnect(@Headers('authorization') authorization?: string) {
    return this.instagram.disconnect(await this.person(authorization));
  }

  @Public()
  @Get('creador/instagram/foto')
  async ownPhoto(
    @Res() res: Response,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    sendPhoto(res, await this.instagram.ownPhoto(await this.person(authorization)), 'private');
  }

  @Public()
  @Get('@/:alias/instagram/foto')
  async publicPhoto(@Param('alias') alias: string, @Res() res: Response): Promise<void> {
    // «private»: only the visitor's browser keeps it, so once disconnected it is gone everywhere.
    sendPhoto(res, await this.instagram.publicPhoto(alias), 'private');
  }

  /** Meta sends a form. Its signature is the only proof, so nobody else can use this. */
  @Public()
  @Post('instagram/baja')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  forget(@Body('signed_request') signedRequest: unknown) {
    return this.instagram.forget(signedRequest);
  }
}
