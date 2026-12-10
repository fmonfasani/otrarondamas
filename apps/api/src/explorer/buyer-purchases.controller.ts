import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { BuyerPurchasesService } from './buyer-purchases.service';

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * Inicio I05 — GET /auth/comprador/compras: the buyer's recent purchases and frequent products in
 * every store. Buyer sessions only; a buyer only ever reaches their own orders.
 */
@Controller('auth/comprador/compras')
export class BuyerPurchasesController {
  constructor(
    private readonly buyers: CompradorService,
    private readonly purchases: BuyerPurchasesService,
  ) {}

  @Public()
  @Get()
  async list(@Headers('authorization') authorization?: string) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return this.purchases.purchases(buyer.id);
  }
}
