import {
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
import { AttributionCodesService } from './attribution-codes.service';
import { AttributionPersonReader } from './attribution-person.reader';
import { AttributionQueryService } from './attribution-query.service';
import { AttributionPeriodDto } from './attribution.dto';

/**
 * SSD-ATR-001 §24.3 — the creator's side, from the App Cliente. As in /red/perfil, the person comes
 * from the buyer session joined to its User (SSD-IAM-002), never from the request.
 *   GET  /red/creador/codigos
 *   POST /red/creador/codigos/:businessId/:id/{aceptar,rechazar}
 *   GET  /red/creador/atribuciones?desde&hasta
 */
@ApiTags('red-atribucion')
@Controller('red/creador')
export class CreatorAttributionController {
  constructor(
    private readonly codes: AttributionCodesService,
    private readonly query: AttributionQueryService,
    private readonly people: AttributionPersonReader,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get('codigos')
  async mine(@Headers('authorization') authorization?: string) {
    return this.people.codesOf(await this.person(authorization));
  }

  @Public()
  @Post('codigos/:businessId/:id/aceptar')
  @HttpCode(HttpStatus.OK)
  async accept(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.codes.answer(await this.person(authorization), businessId, id, 'aceptar');
  }

  @Public()
  @Post('codigos/:businessId/:id/rechazar')
  @HttpCode(HttpStatus.OK)
  async refuse(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.codes.answer(await this.person(authorization), businessId, id, 'rechazar');
  }

  @Public()
  @Get('atribuciones')
  async results(
    @Query() dto: AttributionPeriodDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.query.results(await this.person(authorization), dto);
  }
}
