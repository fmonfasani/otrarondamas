import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import {
  CreateDevCicloDto,
  CreateDevEntregableDto,
  CreateDevHitoDto,
  CreateDevProgramaDto,
  CreateDevProyectoDto,
  LinkDevCicloDto,
  MoveDevCicloDto,
  MoveDevEntregableDto,
  MoveDevProyectoDto,
  UpdateDevCicloDto,
  UpdateDevHitoDto,
  UpdateDevProgramaDto,
  UpdateDevProyectoDto,
} from './evolution.dto';
import { EvolutionService } from './evolution.service';

const uuid = () => new ParseUUIDPipe();

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 2 — cycles, programs, projects and the roadmap of Wapsell's
 * evolution. Same guard and permissions as the tickets (VIEW to read, MANAGE to change).
 */
@Controller('platform-admin/desarrollo')
@UseGuards(PlatformAdminGuard)
export class EvolutionController {
  constructor(private readonly evolution: EvolutionService) {}

  private actor(user: AuthenticatedUser) {
    return { id: user.id, nombre: user.nombre ?? user.email ?? 'Wapsell' };
  }

  // cycles
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('ciclos')
  listCiclos() {
    return this.evolution.listCiclos();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('ciclos')
  createCiclo(@Body() dto: CreateDevCicloDto, @CurrentUser() user: AuthenticatedUser) {
    return this.evolution.createCiclo(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('ciclos/:id')
  getCiclo(@Param('id', uuid()) id: string) {
    return this.evolution.getCiclo(id);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('ciclos/:id')
  updateCiclo(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevCicloDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.updateCiclo(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('ciclos/:id/estado')
  moveCiclo(
    @Param('id', uuid()) id: string,
    @Body() dto: MoveDevCicloDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.moveCiclo(id, dto, this.actor(user));
  }

  // programs
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('programas')
  listProgramas() {
    return this.evolution.listProgramas();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('programas')
  createPrograma(@Body() dto: CreateDevProgramaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.evolution.createPrograma(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('programas/:id')
  updatePrograma(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevProgramaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.updatePrograma(id, dto, this.actor(user));
  }

  // projects
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('proyectos')
  listProyectos(
    @Query('tipo') tipo?: string,
    @Query('estado') estado?: string,
    @Query('programaId') programaId?: string,
    @Query('cicloId') cicloId?: string,
  ) {
    return this.evolution.listProyectos({ tipo, estado, programaId, cicloId });
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('proyectos')
  createProyecto(@Body() dto: CreateDevProyectoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.evolution.createProyecto(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('proyectos/:id')
  getProyecto(@Param('id', uuid()) id: string) {
    return this.evolution.getProyecto(id);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('proyectos/:id')
  updateProyecto(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevProyectoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.updateProyecto(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('proyectos/:id/estado')
  moveProyecto(
    @Param('id', uuid()) id: string,
    @Body() dto: MoveDevProyectoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.moveProyecto(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Put('proyectos/:id/ciclos/:cicloId')
  linkCiclo(
    @Param('id', uuid()) id: string,
    @Param('cicloId', uuid()) cicloId: string,
    @Body() dto: LinkDevCicloDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.linkCiclo(id, cicloId, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('proyectos/:id/hitos')
  addHito(
    @Param('id', uuid()) id: string,
    @Body() dto: CreateDevHitoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.addHito(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('hitos/:id')
  updateHito(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevHitoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.updateHito(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('proyectos/:id/entregables')
  addEntregable(
    @Param('id', uuid()) id: string,
    @Body() dto: CreateDevEntregableDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.addEntregable(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('entregables/:id/estado')
  moveEntregable(
    @Param('id', uuid()) id: string,
    @Body() dto: MoveDevEntregableDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.evolution.moveEntregable(id, dto, this.actor(user));
  }

  // roadmap
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('roadmap')
  roadmap() {
    return this.evolution.roadmap();
  }
}
