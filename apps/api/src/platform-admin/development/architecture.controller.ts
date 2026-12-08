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
  CreateDevComponenteDto,
  CreateDevDeudaDto,
  CreateDevProcesoDto,
  CreateDevProcesoVersionDto,
  UpdateDevComponenteDto,
  UpdateDevDeudaDto,
  UpdateDevProcesoDto,
} from './architecture.dto';
import { ArchitectureService } from './architecture.service';

const uuid = () => new ParseUUIDPipe();
const VIEW = 'PLATFORM_BUSINESSES_VIEW';
const MANAGE = 'PLATFORM_BUSINESSES_MANAGE';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 4 — processes (BPMN versions) and architecture components.
 * Same guard and permissions as the rest of Gestión de Desarrollo.
 */
@Controller('platform-admin/desarrollo')
@UseGuards(PlatformAdminGuard)
export class ArchitectureController {
  constructor(private readonly architecture: ArchitectureService) {}

  private actor(user: AuthenticatedUser) {
    return { id: user.id, nombre: user.nombre ?? user.email ?? 'Wapsell' };
  }

  // processes
  @CanonicalPermission(VIEW)
  @Get('procesos')
  listProcesos() {
    return this.architecture.listProcesos();
  }

  @CanonicalPermission(MANAGE)
  @Post('procesos')
  createProceso(@Body() dto: CreateDevProcesoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.architecture.createProceso(dto, this.actor(user));
  }

  @CanonicalPermission(VIEW)
  @Get('procesos/:id')
  getProceso(@Param('id', uuid()) id: string) {
    return this.architecture.getProceso(id);
  }

  @CanonicalPermission(MANAGE)
  @Patch('procesos/:id')
  updateProceso(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevProcesoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.updateProceso(id, dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Post('procesos/:id/versiones')
  addVersion(
    @Param('id', uuid()) id: string,
    @Body() dto: CreateDevProcesoVersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.addVersion(id, dto, this.actor(user));
  }

  @CanonicalPermission(VIEW)
  @Get('versiones/:id')
  getVersion(@Param('id', uuid()) id: string) {
    return this.architecture.getVersion(id);
  }

  @CanonicalPermission(MANAGE)
  @Put('procesos/:id/componentes/:componenteId')
  linkComponente(
    @Param('id', uuid()) id: string,
    @Param('componenteId', uuid()) componenteId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkComponente(id, componenteId, true, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Delete('procesos/:id/componentes/:componenteId')
  unlinkComponente(
    @Param('id', uuid()) id: string,
    @Param('componenteId', uuid()) componenteId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkComponente(id, componenteId, false, this.actor(user));
  }

  @CanonicalPermission(VIEW)
  @Get('proyectos/:id/procesos')
  procesosDeProyecto(@Param('id', uuid()) id: string) {
    return this.architecture.procesosDeProyecto(id);
  }

  @CanonicalPermission(MANAGE)
  @Put('proyectos/:id/procesos/:procesoId')
  linkProyecto(
    @Param('id', uuid()) id: string,
    @Param('procesoId', uuid()) procesoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkProyecto(id, procesoId, true, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Delete('proyectos/:id/procesos/:procesoId')
  unlinkProyecto(
    @Param('id', uuid()) id: string,
    @Param('procesoId', uuid()) procesoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkProyecto(id, procesoId, false, this.actor(user));
  }

  // components
  @CanonicalPermission(VIEW)
  @Get('componentes')
  listComponentes() {
    return this.architecture.listComponentes();
  }

  @CanonicalPermission(MANAGE)
  @Post('componentes')
  createComponente(@Body() dto: CreateDevComponenteDto, @CurrentUser() user: AuthenticatedUser) {
    return this.architecture.createComponente(dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Patch('componentes/:id')
  updateComponente(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevComponenteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.updateComponente(id, dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Put('componentes/:id/dependencias/:destinoId')
  linkDependencia(
    @Param('id', uuid()) id: string,
    @Param('destinoId', uuid()) destinoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkDependencia(id, destinoId, true, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Delete('componentes/:id/dependencias/:destinoId')
  unlinkDependencia(
    @Param('id', uuid()) id: string,
    @Param('destinoId', uuid()) destinoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.linkDependencia(id, destinoId, false, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Post('componentes/:id/deuda')
  addDeuda(
    @Param('id', uuid()) id: string,
    @Body() dto: CreateDevDeudaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.addDeuda(id, dto, this.actor(user));
  }

  @CanonicalPermission(MANAGE)
  @Patch('deuda/:id')
  moveDeuda(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevDeudaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.architecture.moveDeuda(id, dto, this.actor(user));
  }

  @CanonicalPermission(VIEW)
  @Get('arquitectura/matriz')
  matriz() {
    return this.architecture.matriz();
  }
}
