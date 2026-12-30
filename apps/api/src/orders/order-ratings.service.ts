import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

export type OrderRating = { estrellas: number; comentario: string | null; createdAt: Date };

const RECENT = 10;

/** «María José Pérez» → «María J.»: what other customers see of whoever rated. */
export function publicName(nombre: string): string {
  const [first, second] = nombre.trim().split(/\s+/);
  if (!first) return 'Cliente';
  return second ? `${first} ${second.charAt(0).toUpperCase()}.` : first;
}

/**
 * P04-V05 (Owner, 2026-12-10) — the customer rates a delivered order once (1–5 stars and an
 * optional comment); the store shows the average and the latest comments. Every read and write
 * goes through the business-scoped client, pinned to the business and the customer.
 */
@Injectable()
export class OrderRatingsService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** The rating of the customer's own order, or null; 404 if the order is not theirs. */
  async mine(businessId: string, customerId: string, orderId: string): Promise<OrderRating | null> {
    const db = this.prismaFactory.forCompany(businessId);
    const order = await db.pedido.findFirst({
      where: { id: orderId, clienteId: customerId },
      select: { id: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    return db.valoracionPedido.findFirst({
      where: { pedidoId: orderId, clienteId: customerId },
      select: { estrellas: true, comentario: true, createdAt: true },
    });
  }

  async rate(
    businessId: string,
    customerId: string,
    orderId: string,
    input: { estrellas: number; comentario?: string },
  ): Promise<OrderRating> {
    const db = this.prismaFactory.forCompany(businessId);
    const order = await db.pedido.findFirst({
      where: { id: orderId, clienteId: customerId },
      select: { estado: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.estado !== 'ENTREGADO')
      throw new ConflictException('Podés calificar el pedido cuando te llegue.');
    const comentario = input.comentario?.trim() || null;
    try {
      return await db.valoracionPedido.create({
        data: {
          businessId: businessId,
          pedidoId: orderId,
          clienteId: customerId,
          estrellas: input.estrellas,
          comentario,
        },
        select: { estrellas: true, comentario: true, createdAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya calificaste este pedido.');
      }
      throw error;
    }
  }

  /** The store's average, how many ratings, and the latest ones with a comment. */
  async summary(businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);
    const [agg, recent] = await Promise.all([
      db.valoracionPedido.aggregate({ _avg: { estrellas: true }, _count: { _all: true } }),
      db.valoracionPedido.findMany({
        // OR-B4-076: a comment Wapsell suspended is not shown; its stars count above.
        where: { comentario: { not: null }, suspendidoAt: null },
        orderBy: { createdAt: 'desc' },
        take: RECENT,
        select: {
          id: true,
          estrellas: true,
          comentario: true,
          createdAt: true,
          Cliente: { select: { nombre: true } },
        },
      }),
    ]);
    const cantidad = agg._count._all;
    return {
      promedio: cantidad ? Math.round((agg._avg.estrellas ?? 0) * 10) / 10 : null,
      cantidad,
      recientes: recent.map((r) => ({
        id: r.id,
        estrellas: r.estrellas,
        comentario: r.comentario,
        createdAt: r.createdAt,
        nombre: publicName(r.Cliente.nombre),
      })),
    };
  }
}
