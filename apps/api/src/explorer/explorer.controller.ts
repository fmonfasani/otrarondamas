import { Controller, Get, Headers, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { StoreBlocksService } from '../store-blocks/store-blocks.service';
import { ExplorerService } from './explorer.service';
import { SearchExplorerDto } from './dto/search-explorer.dto';

/**
 * Marketplace — Wapsell's explorer and its search. Public like a store's window: anyone can look;
 * buying and chatting need an account. With a buyer's session, the stores they blocked are left
 * out (OR-B4-065), so that answer is only theirs and nobody keeps a copy.
 */
@Controller('explorar')
export class ExplorerController {
  constructor(
    private readonly explorer: ExplorerService,
    private readonly blocks: StoreBlocksService,
  ) {}

  private hiddenFrom(authorization: string | undefined, response: Response) {
    response.setHeader('Cache-Control', authorization ? 'private, no-store' : 'public, max-age=60');
    response.vary('Authorization');
    return this.blocks.hiddenFromSession(authorization);
  }

  /** GET /explorar — stores that chose to appear, rubros and carousels (step 2). */
  @Public()
  @Get()
  async explore(
    @Res({ passthrough: true }) response: Response,
    @Headers('authorization') authorization?: string,
  ) {
    const hidden = await this.hiddenFrom(authorization, response);
    const [explorer, tendencias] = await Promise.all([
      this.explorer.explore(undefined, hidden),
      this.explorer.trends(undefined, hidden).catch(() => ({ terminos: [], productos: [] })),
    ]);
    return { ...explorer, tendencias };
  }

  /** GET /explorar/buscar — products of every store and the stores found, with filters (step 3). */
  @Public()
  @Get('buscar')
  async search(
    @Query() query: SearchExplorerDto,
    @Res({ passthrough: true }) response: Response,
    @Headers('authorization') authorization?: string,
  ) {
    const hidden = await this.hiddenFrom(authorization, response);
    const params = {
      q: query.q,
      rubro: query.rubro,
      categoria: query.categoria,
      marcas: query.marca,
      min: query.min,
      max: query.max,
      enOferta: Boolean(query.oferta),
      abierto: Boolean(query.abierto),
      orden: query.orden,
      pagina: query.pagina,
      acumular: Boolean(query.acumular),
      cerca: query.cerca,
    };
    return this.explorer.search(params, undefined, hidden);
  }

  /** GET /explorar/sugerencias?q= — while the customer types (from two letters). */
  @Public()
  @Get('sugerencias')
  async suggestions(
    @Res({ passthrough: true }) response: Response,
    @Query('q') q?: string,
    @Headers('authorization') authorization?: string,
  ) {
    const hidden = await this.hiddenFrom(authorization, response);
    return this.explorer.suggestions(String(q ?? '').slice(0, 100), undefined, hidden);
  }
}
