import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import {
  CreateDevReleaseDto,
  CreateSiguienteCicloDto,
  LinkReleaseDto,
  UpdateDevReleaseDto,
  UpsertDevTransicionDto,
} from './lifecycle.dto';
import { LifecycleService } from './lifecycle.service';

const uuid = () => new ParseUUIDPipe();
const VIEW = 'PLATFORM_BUSINESSES_VIEW';
const MANAGE = 'PLATFORM_BUSINESSES_MANAGE';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 6 — cycle transitions, the next cycle, comparison and
 * releases. Same guard and permissions as the rest of Gestión de Desarrollo.
 */
@Controller('platform-admin/desarrollo')
@UseGuards(PlatformAdminGuard)
export class LifecycleController {
  constructor(private readonly lifecycle: LifecycleService) {}

  private actor(user: AuthenticatedUser) {
    return { id: user.id, nombre: user.nombre ?? user.email ?? 'Wapsell' };
  }

  @CanonicalPermission(VIEW)
  @Get('ciclos/:id/transicion')
  getTransicion(@Param('id', uuid()) id: string) {
    return this.lifecycle.getTransicion(id);
  }

  @CanonicalPermission(MANAGE)
  @Put('ciclos/:id/transicion')
  upsertTransicion(
    @Param('id', uuid()) id: string,
    @Body() dto: UpsertDevTransicionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lifecycle.upsertTransicion(id, dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Post('ciclos/:id/siguiente')
  abrirSiguiente(
    @Param('id', uuid()) id: string,
    @Body() dto: CreateSiguienteCicloDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lifecycle.abrirSiguiente(id, dto, this.actor(user));
  }

  @CanonicalPermission(VIEW)
  @Get('comparacion-ciclos')
  comparacion() {
    return this.lifecycle.comparacion();
  }

  @CanonicalPermission(VIEW)
  @Get('releases')
  listReleases() {
    return this.lifecycle.listReleases();
  }

  @CanonicalPermission(MANAGE)
  @Post('releases')
  createRelease(@Body() dto: CreateDevReleaseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.lifecycle.createRelease(dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Patch('releases/:id')
  updateRelease(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevReleaseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lifecycle.updateRelease(id, dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Post('releases/:id/publicar')
  publishRelease(@Param('id', uuid()) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.lifecycle.publishRelease(id, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Put('releases/:id/vinculos')
  link(
    @Param('id', uuid()) id: string,
    @Body() dto: LinkReleaseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lifecycle.linkRelease(id, dto, true, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Delete('releases/:id/vinculos')
  unlink(
    @Param('id', uuid()) id: string,
    @Body() dto: LinkReleaseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.lifecycle.linkRelease(id, dto, false, this.actor(user));
  }
}
