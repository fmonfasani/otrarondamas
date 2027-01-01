import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;

type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/**
 * OR-B4-056 (amends OR-B2-013): a delivered order becomes a Sale, in the same transaction as the
 * delivery. The Sale copies the order's lines and prices, carries the delivery fee apart from the
 * products (it is the courier's) and takes the order's approved payments, so it is born paid.
 * It moves no stock: the order already took its goods out (OR-B4-049). One Sale per order.
 *
 * D-SAL-07 (SSD-SAL-001, closes CON-015): this is Sales' command. Orders calls it when it marks
 * the order ENTREGADO, inside that transaction, so delivery and sale stay all or nothing.
 */
export async function createSaleFromDeliveredOrder(
  tx: CompanyScopedTx,
  companyId: string,
  order: Prisma.PedidoGetPayload<{ include: { PedidoItem: true } }>,
  userId: string,
) {
  const already = await tx.venta.findFirst({
    where: { businessId: companyId, pedidoId: order.id },
  });
  if (already) return already;
  const sale = await tx.venta.create({
    data: {
      businessId: companyId,
      usuarioId: userId,
      clienteId: order.clienteId,
      pedidoId: order.id,
      canal: 'online',
      total: order.total,
      descuento: order.descuento,
      costoEnvio: order.costoEnvio,
      // D-SAL-03: the "Venta_numerar" trigger assigns the number per business.
      estado: 'CONFIRMADA',
      VentaItem: {
        create: order.PedidoItem.map((item) => ({
          productoId: item.productoId,
          // F1c: the sale keeps the presentation and factor the order froze.
          presentacionId: item.presentacionId,
          factor: item.factor,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          descuentoItem: item.descuentoItem,
          descuentoFidelizacionPorcentaje: item.descuentoFidelizacionPorcentaje,
          reglaFidelizacionId: item.reglaFidelizacionId,
          ofertaId: item.ofertaId,
          origenPrecio: item.origenPrecio,
          comboId: item.comboId,
        })),
      },
    },
  });
  await tx.pago.updateMany({
    where: { businessId: companyId, pedidoId: order.id, estado: 'APROBADO', ventaId: null },
    data: { ventaId: sale.id },
  });
  await tx.auditLog.create({
    data: {
      businessId: companyId,
      usuarioId: userId,
      accion: 'CREATE',
      entidadAfectada: 'Venta',
      entidadId: sale.id,
      valoresPosteriores: {
        numero: sale.numero,
        total: order.total.toString(),
        costoEnvio: order.costoEnvio.toString(),
        canal: 'online',
        pedido: order.numero,
        items: order.PedidoItem.length,
      },
      ventaId: sale.id,
    },
  });
  return sale;
}
