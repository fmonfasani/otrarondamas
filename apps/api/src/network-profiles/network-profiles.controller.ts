import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { NetworkProfilesService } from './network-profiles.service';
import { PublishProfileDto, UpdateProfileDto } from './network-profiles.dto';
import { CAPABILITY_TYPES, type CapabilityType } from './profile-rules';

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

const capability = (raw: string): CapabilityType => {
  const tipo = raw.toUpperCase();
  if (!(CAPABILITY_TYPES as readonly string[]).includes(tipo)) throw new NotFoundException();
  return tipo as CapabilityType;
};

/**
 * SSD-PRF-001 §8 — the person's network profile, from the App Cliente. The person comes from the
 * buyer session (joined to its User, SSD-IAM-002), never from the request: these endpoints are
 * @Public for the staff guard and read the buyer token themselves, like /auth/comprador.
 *   GET  /red/perfil                         own profile + capabilities
 *   PUT  /red/perfil                         create or edit
 *   POST /red/perfil/publicar | /ocultar     visibility (publishing needs consent)
 *   POST /red/capacidades/:tipo/activar | /pausar
 *   GET  /red/alias/:alias/disponible
 *   GET  /red/@/:alias                       public profile (no session)
 */
@ApiTags('red-perfiles')
@Controller('red')
export class NetworkProfilesController {
  constructor(
    private readonly profiles: NetworkProfilesService,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get('perfil')
  async mine(@Headers('authorization') authorization?: string) {
    return this.profiles.mine(await this.person(authorization));
  }

  @Public()
  @Put('perfil')
  async update(@Body() dto: UpdateProfileDto, @Headers('authorization') authorization?: string) {
    return this.profiles.update(await this.person(authorization), dto);
  }

  @Public()
  @Post('perfil/publicar')
  @HttpCode(HttpStatus.OK)
  async publish(@Body() dto: PublishProfileDto, @Headers('authorization') authorization?: string) {
    return this.profiles.publish(await this.person(authorization), dto.consentimiento);
  }

  @Public()
  @Post('perfil/ocultar')
  @HttpCode(HttpStatus.OK)
  async hide(@Headers('authorization') authorization?: string) {
    return this.profiles.hide(await this.person(authorization));
  }

  @Public()
  @Post('capacidades/:tipo/activar')
  @HttpCode(HttpStatus.OK)
  async activate(@Param('tipo') tipo: string, @Headers('authorization') authorization?: string) {
    return this.profiles.activate(await this.person(authorization), capability(tipo));
  }

  @Public()
  @Post('capacidades/:tipo/pausar')
  @HttpCode(HttpStatus.OK)
  async pause(@Param('tipo') tipo: string, @Headers('authorization') authorization?: string) {
    return this.profiles.pause(await this.person(authorization), capability(tipo));
  }

  @Public()
  @Get('alias/:alias/disponible')
  async aliasAvailable(
    @Param('alias') alias: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.profiles.aliasAvailable(await this.person(authorization), alias);
  }

  /** BR-PRF-007: the same 404 for private, suspended, anonymized or missing. */
  @Public()
  @Get('@/:alias')
  publicProfile(@Param('alias') alias: string) {
    return this.profiles.publicProfile(alias);
  }
}
