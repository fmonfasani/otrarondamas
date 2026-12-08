import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import {
  CreateDevActividadDto,
  CreateDevComentarioDto,
  CreateDevTicketDto,
  MoveDevTicketDto,
  UpdateDevActividadDto,
  UpdateDevTicketDto,
} from './development.dto';
import { DevelopmentService } from './development.service';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 1 — «Gestión de Desarrollo» of the platform admin. Same
 * guard and permissions as the Owners' requests it absorbs (PLATFORM_ADMIN_EMAILS; VIEW to read,
 * MANAGE to change).
 */
@Controller('platform-admin/desarrollo')
@UseGuards(PlatformAdminGuard)
export class DevelopmentController {
  constructor(private readonly development: DevelopmentService) {}

  private actor(user: AuthenticatedUser) {
    return { id: user.id, nombre: user.nombre ?? user.email ?? 'Wapsell' };
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('tickets')
  list(
    @Query('origen') origen?: string,
    @Query('estado') estado?: string,
    @Query('naturaleza') naturaleza?: string,
    @Query('q') q?: string,
  ) {
    return this.development.list({ origen, estado, naturaleza, q });
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('resumen')
  summary() {
    return this.development.summary();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('tickets')
  create(@Body() dto: CreateDevTicketDto, @CurrentUser() user: AuthenticatedUser) {
    return this.development.create(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('tickets/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.development.get(id);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('tickets/:id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDevTicketDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.development.update(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('tickets/:id/estado')
  move(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: MoveDevTicketDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.development.move(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('tickets/:id/comentarios')
  comment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateDevComentarioDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.development.comment(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('tickets/:id/actividades')
  addActivity(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateDevActividadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.development.addActivity(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('actividades/:id')
  moveActivity(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDevActividadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.development.moveActivity(id, dto, this.actor(user));
  }
}
