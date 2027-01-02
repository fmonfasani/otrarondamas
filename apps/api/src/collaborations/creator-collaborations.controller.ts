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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { Public } from '../auth/decorators/public.decorator';
import { AgreementsService } from './agreements.service';
import { AcceptDto, CounterDto, EndDto, RejectDto, SendDto } from './collaborations.dto';
import { DeliverablesService } from './deliverables.service';

const CREATOR = { party: 'CREADOR' } as const;

/**
 * SSD-COL-001 §24 — the creator's side, from the App Cliente. As in /red/creador/codigos, the person
 * comes from the buyer session joined to its User, never from the request; what is not theirs is 404.
 *   GET  /red/creador/colaboraciones · /:id
 *   POST /red/creador/colaboraciones/:id/{aceptar,rechazar,contrapropuesta,cancelar,chat}
 *   POST /red/creador/entregables/:id/enviar
 */
@ApiTags('red-colaboraciones')
@Controller('red/creador')
export class CreatorCollaborationsController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly deliverables: DeliverablesService,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  /** Makes the change in the agreement's business and answers what the creator sees of it. */
  private async inMine(
    authorization: string | undefined,
    id: string,
    change: (businessId: string) => Promise<unknown>,
  ) {
    const person = await this.person(authorization);
    await change(await this.agreements.businessOf(person, id));
    return this.agreements.mineOne(person, id);
  }

  @Public()
  @Get('colaboraciones')
  async mine(@Headers('authorization') authorization?: string) {
    return this.agreements.mine(await this.person(authorization));
  }

  @Public()
  @Get('colaboraciones/:id')
  async one(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.agreements.mineOne(await this.person(authorization), id);
  }

  @Public()
  @Post('colaboraciones/:id/aceptar')
  @HttpCode(HttpStatus.OK)
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.inMine(authorization, id, (businessId) =>
      this.agreements.accept(businessId, id, CREATOR, dto.expectedVersion),
    );
  }

  @Public()
  @Post('colaboraciones/:id/chat')
  @HttpCode(HttpStatus.OK)
  async chat(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    const person = await this.person(authorization);
    return this.agreements.chat(await this.agreements.businessOf(person, id), id, CREATOR);
  }

  @Public()
  @Post('colaboraciones/:id/rechazar')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.inMine(authorization, id, (businessId) =>
      this.agreements.reject(businessId, id, dto.motivo),
    );
  }

  @Public()
  @Post('colaboraciones/:id/contrapropuesta')
  @HttpCode(HttpStatus.OK)
  counter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CounterDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.inMine(authorization, id, (businessId) =>
      this.agreements.counter(businessId, id, CREATOR, dto.expectedVersion, dto.terminos),
    );
  }

  @Public()
  @Post('colaboraciones/:id/cancelar')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.inMine(authorization, id, (businessId) =>
      this.agreements.cancel(businessId, id, CREATOR, dto),
    );
  }

  @Public()
  @Post('entregables/:id/enviar')
  @HttpCode(HttpStatus.OK)
  async send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendDto,
    @Headers('authorization') authorization?: string,
  ) {
    const person = await this.person(authorization);
    const agreement = await this.deliverables.send(person, id, dto.evidenciaUrl);
    return this.agreements.mineOne(person, agreement.id);
  }
}
