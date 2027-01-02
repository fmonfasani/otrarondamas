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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { bearer } from '../auth/comprador/bearer';
import { CompradorService } from '../auth/comprador/comprador.service';
import { PHOTO_MAX_BYTES } from '../catalog/product-photos';
import { sendPhoto } from '../catalog/product-photos.service';
import { ProfilePhotoService } from '../profile-photo/profile-photo.service';
import { normalizeAlias } from './profile-rules';
import { PublicProfileReader } from './public-profile.reader';
import { CreatorsService } from './creators.service';
import {
  CreatorServiceDto,
  PortfolioLinkDto,
  PortfolioOrderDto,
  PortfolioPhotoDto,
  PutSocialLinksDto,
  UpdateShowcaseDto,
} from './creators.dto';

/**
 * SSD-CRE-001 §8.1 — the creator's showcase, from the App Cliente. Like /red/perfil, the person
 * comes from the buyer session joined to its User (SSD-IAM-002), never from the request.
 *   GET  /red/rubros
 *   GET  /red/creador/vidriera · PUT (text, niches, takes proposals)
 *   POST /red/creador/vidriera/publicar | /ocultar
 *   PUT  /red/creador/redes
 *   POST /red/creador/servicios · PUT|DELETE /:id
 *   POST /red/creador/portfolio (link) · /foto (photo) · DELETE /:id · PUT /orden
 *   GET  /red/creador/portfolio/foto/:version · /red/@/:alias/portfolio/foto/:version
 * To block a business: /auth/comprador/bloqueos (OR-B4-065).
 */
@ApiTags('red-creadores')
@Controller('red')
export class CreatorsController {
  constructor(
    private readonly creators: CreatorsService,
    private readonly buyers: CompradorService,
    private readonly profiles: PublicProfileReader,
    private readonly photos: ProfilePhotoService,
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

  /** D-CRE-08: a photo (JPG, PNG or WebP, up to 5 MB) in the field `archivo`. */
  @Public()
  @Post('creador/portfolio/foto')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024, files: 1 } }),
  )
  async addPhoto(
    @Body() dto: PortfolioPhotoDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Headers('authorization') authorization?: string,
  ) {
    return this.creators.addPortfolioPhoto(await this.person(authorization), dto, file);
  }

  @Public()
  @Get('creador/portfolio/foto/:version')
  async ownPhoto(
    @Param('version') version: string,
    @Res() res: Response,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    const person = await this.person(authorization);
    sendPhoto(res, await this.creators.portfolioPhoto(person, version), 'private');
  }

  @Public()
  @Get('@/:alias/portfolio/foto/:version')
  async publicPhoto(
    @Param('alias') alias: string,
    @Param('version') version: string,
    @Res() res: Response,
  ): Promise<void> {
    // «private»: only the visitor's browser keeps it, so once hidden or deleted it is gone.
    const key = await this.profiles.portfolioPhoto(normalizeAlias(alias), version);
    sendPhoto(res, await this.photos.file(key), 'private');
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
}
