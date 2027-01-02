import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { Public } from '../auth/decorators/public.decorator';
import { NotReceivedDto, YearDto } from './settlements.dto';
import { SettlementsService } from './settlements.service';

/**
 * SSD-STL-001 §24 — the creator's side, from the App Cliente. The person comes from the buyer session
 * joined to its User, never from the request; what is not theirs is 404 (R-RED-008).
 *   GET  /red/creador/cobros?anio · /:businessId/:id
 *   POST /red/creador/cobros/:businessId/:id/{confirmar,no-recibido}
 */
@ApiTags('red-cobros')
@Controller('red/creador/cobros')
export class CreatorSettlementsController {
  constructor(
    private readonly settlements: SettlementsService,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get()
  async mine(@Query() { anio }: YearDto, @Headers('authorization') authorization?: string) {
    return this.settlements.mine(await this.person(authorization), anio);
  }

  @Public()
  @Get(':businessId/:id')
  async one(
    @Param('businessId') businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.settlements.mineOne(await this.person(authorization), businessId, id);
  }

  @Public()
  @Post(':businessId/:id/confirmar')
  @HttpCode(HttpStatus.OK)
  async confirm(
    @Param('businessId') businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.settlements.confirm(await this.person(authorization), businessId, id);
  }

  @Public()
  @Post(':businessId/:id/no-recibido')
  @HttpCode(HttpStatus.OK)
  async notReceived(
    @Param('businessId') businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NotReceivedDto,
    @Headers('authorization') authorization?: string,
  ) {
    const person = await this.person(authorization);
    return this.settlements.notReceived(person, businessId, id, dto.motivo);
  }
}
