import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { CompradorService } from '../auth/comprador/comprador.service';
import { BuyerCartService } from './buyer-cart.service';
import { CartDto } from './dto/cart.dto';

const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};

/**
 * OR-B4-063 — «Tu carrito», with what the customer picked in every store.
 *   POST /explorar/carrito          what a phone holds, at today's price (anyone; saves nothing)
 *   GET  /auth/comprador/carrito    the buyer's open carts, in the stores where they are a customer
 *   PUT  /auth/comprador/carrito    leaves the carts of those stores as the buyer has them
 * The buyer token is checked here, like the rest of /auth/comprador: a buyer only reaches their own
 * carts.
 */
@Controller()
export class BuyerCartController {
  constructor(
    private readonly buyers: CompradorService,
    private readonly cart: BuyerCartService,
  ) {}

  @Public()
  @Post('explorar/carrito')
  @HttpCode(200)
  async price(@Body() dto: CartDto) {
    return { tiendas: await this.cart.price(dto.tiendas) };
  }

  @Public()
  @Get('auth/comprador/carrito')
  async saved(@Headers('authorization') authorization?: string) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return { tiendas: await this.cart.saved(buyer.id) };
  }

  @Public()
  @Put('auth/comprador/carrito')
  async save(@Body() dto: CartDto, @Headers('authorization') authorization?: string) {
    const buyer = await this.buyers.fromSession(bearer(authorization));
    return { tiendas: await this.cart.save(buyer.id, dto.tiendas) };
  }
}
