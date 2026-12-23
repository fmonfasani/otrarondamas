import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { CreatorsService } from './creators.service';
import {
  CreatorServiceDto,
  PortfolioLinkDto,
  PortfolioOrderDto,
  PutSocialLinksDto,
  UpdateShowcaseDto,
} from './creators.dto';

export const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * SSD-CRE-001 §8.1 — the creator's showcase, from the App Cliente. Like /red/perfil, the person
 * comes from the buyer session joined to its User (SSD-IAM-002), never from the request.
 *   GET  /red/rubros
 *   GET  /red/creador/vidriera · PUT (text, niches, takes proposals)
 *   POST /red/creador/vidriera/publicar | /ocultar
 *   PUT  /red/creador/redes
 *   POST /red/creador/servicios · PUT|DELETE /:id
 *   POST /red/creador/portfolio (link) · DELETE /:id · PUT /orden
 *   POST|DELETE /red/creador/bloqueos/:businessId
 */
@ApiTags('red-creadores')
@Controller('red')
export class CreatorsController {
  constructor(
    private readonly creators: CreatorsService,
    private readonly buyers: CompradorService,
  ) {}

  private person(authorization: string | undefined) {
    return this.buyers.personOf(bearer(authorization));
  }

  @Public()
  @Get('rubros')
  async rubros(@Headers('authorization') authorization?: string) {
    return this.creators.rubros(await this.person(authorization));
  }

  @Public()
  @Get('creador/vidriera')
  async showcase(@Headers('authorization') authorization?: string) {
    return this.creators.showcase(await this.person(authorization));
  }

  @Public()
  @Put('creador/vidriera')
  async update(@Body() dto: UpdateShowcaseDto, @Headers('authorization') authorization?: string) {
    return this.creators.update(await this.person(authorization), dto);
  }

  @Public()
  @Post('creador/vidriera/publicar')
  @HttpCode(HttpStatus.OK)
  async publish(@Headers('authorization') authorization?: string) {
    return this.creators.publish(await this.person(authorization));
  }

  @Public()
  @Post('creador/vidriera/ocultar')
  @HttpCode(HttpStatus.OK)
  async hide(@Headers('authorization') authorization?: string) {
    return this.creators.hide(await this.person(authorization));
  }

  @Public()
  @Put('creador/redes')
  async networks(@Body() dto: PutSocialLinksDto, @Headers('authorization') authorization?: string) {
    return this.creators.putNetworks(await this.person(authorization), dto);
  }

  @Public()
  @Post('creador/servicios')
  async addService(
    @Body() dto: CreatorServiceDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.addService(await this.person(authorization), dto);
  }

  @Public()
  @Put('creador/servicios/:id')
  async updateService(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatorServiceDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.updateService(await this.person(authorization), id, dto);
  }

  @Public()
  @Delete('creador/servicios/:id')
  async deleteService(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.deleteService(await this.person(authorization), id);
  }

  @Public()
  @Post('creador/portfolio')
  async addPortfolio(
    @Body() dto: PortfolioLinkDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.addPortfolioLink(await this.person(authorization), dto);
  }

  @Public()
  @Put('creador/portfolio/orden')
  async reorder(@Body() dto: PortfolioOrderDto, @Headers('authorization') authorization?: string) {
    return this.creators.reorderPortfolio(await this.person(authorization), dto.ids);
  }

  @Public()
  @Delete('creador/portfolio/:id')
  async deletePortfolio(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.deletePortfolio(await this.person(authorization), id);
  }

  @Public()
  @Post('creador/bloqueos/:businessId')
  @HttpCode(HttpStatus.OK)
  async block(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.block(await this.person(authorization), businessId);
  }

  @Public()
  @Delete('creador/bloqueos/:businessId')
  async unblock(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.unblock(await this.person(authorization), businessId);
  }
}
