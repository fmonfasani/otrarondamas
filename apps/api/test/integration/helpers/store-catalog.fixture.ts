import * as net from 'node:net';
import type { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../../../src/prisma/prisma.service';

/** Resolves once something listens on the local port (the spawned API). */
export const waitPort = (port: number, attempts = 60) =>
  new Promise<void>((resolve, reject) => {
    const probe = (remaining: number) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.on('connect', () => {
        socket.end();
        resolve();
      });
      socket.on('error', () => {
        if (remaining <= 0) reject(new Error(`puerto ${port} sin respuesta`));
        else setTimeout(() => probe(remaining - 1), 1000);
      });
    };
    probe(attempts);
  });

/**
 * One sellable product (full hierarchy + a lot of 5 units) in the given company, published in its
 * store: since OR-B4-046 the store lists and sells only the Catálogo.
 */
export async function createStoreProduct(
  prisma: PrismaService,
  companyId: string,
  label: string,
  tag: string,
  suffix: number,
) {
  const family = await prisma.familia.create({
    data: { businessId: companyId, nombre: `${label} Fam ${tag} ${suffix}`, prefijo: `F${tag}` },
    select: { id: true },
  });
  const subfamily = await prisma.subfamilia.create({
    data: {
      businessId: companyId,
      familiaId: family.id,
      nombre: `${label} Sub ${tag} ${suffix}`,
      prefijo: `S${tag}`,
    },
    select: { id: true },
  });
  const type = await prisma.tipo.create({
    data: {
      businessId: companyId,
      subfamiliaId: subfamily.id,
      nombre: `${label} Tipo ${tag} ${suffix}`,
      prefijo: `T${tag}`,
    },
    select: { id: true },
  });
  const subtype = await prisma.subtipo.create({
    data: {
      businessId: companyId,
      tipoId: type.id,
      nombre: `${label} Subtipo ${tag} ${suffix}`,
      prefijo: `U${tag}`,
    },
    select: { id: true },
  });
  const product = await prisma.producto.create({
    data: {
      businessId: companyId,
      nombre: `${label} Product ${tag} ${suffix}`,
      codigoInterno: `${label.replace(/\W/g, '')}-${tag}-${suffix}`,
      familiaId: family.id,
      subfamiliaId: subfamily.id,
      tipoId: type.id,
      subtipoId: subtype.id,
      unidadBase: 'UNIDAD',
      costo: 1,
      precioMinorista: 10,
      activo: true,
      publicado: true,
    },
    select: { id: true, nombre: true },
  });
  await givePhoto(prisma, companyId, product.id);
  await prisma.lote.create({
    data: {
      businessId: companyId,
      productoId: product.id,
      numeroLote: `L-${tag}-${suffix}`,
      vencimiento: new Date('2099-01-01'),
      cantidad: 5,
    },
  });
  return product;
}

/**
 * Owner 2026-12-25: nothing is shown in the store without a photo, so a product a suite expects to
 * see there gets one (a row is enough: the store only asks whether it has any).
 */
export async function givePhoto(
  prisma: Pick<PrismaClient, 'productoFoto'>,
  businessId: string,
  productoId: string,
) {
  await prisma.productoFoto.create({
    data: {
      businessId,
      productoId,
      orden: 0,
      storageKey: `test/${productoId}.webp`,
      mimeType: 'image/webp',
      sizeBytes: 1,
    },
  });
}

/** Removes everything the store suites create in these companies, then the companies. */
/**
 * Conversations of the test Businesses: placing or changing an order posts a notice in the
 * customer's chat (OR-B4-037), so any suite that orders leaves messaging rows behind.
 */
export async function deleteMessagingOf(prisma: PrismaService, companies: string[]) {
  const scope = { where: { businessId: { in: companies } } };
  // Composer stage 2: programmed messages restrict deleting their conversation.
  await prisma.scheduledMessage.deleteMany(scope);
  // Polls restrict deleting their messages and conversations.
  await prisma.pollVote.deleteMany(scope);
  await prisma.pollOption.deleteMany(scope);
  await prisma.poll.deleteMany(scope);
  // E4/E6a: stars, read positions, each person's inbox and customer labels go first.
  await prisma.messageStar.deleteMany(scope);
  await prisma.conversationReadState.deleteMany(scope);
  await prisma.conversationPreference.deleteMany(scope);
  await prisma.customerLabelAssignment.deleteMany(scope);
  await prisma.customerLabel.deleteMany(scope);
  await prisma.reaction.deleteMany(scope);
  await prisma.attachment.deleteMany(scope);
  await prisma.messageReadReceipt.deleteMany(scope);
  await prisma.messagingReadPreference.deleteMany(scope);
  await prisma.message.deleteMany(scope);
  await prisma.conversationAssociation.deleteMany(scope);
  await prisma.conversationParticipant.deleteMany(scope);
  await prisma.conversation.deleteMany(scope);
}

/**
 * OR-B4-056: a delivered order became a Sale that points at it (and its audit rows and payments at
 * the Sale), so those Sales go before the orders.
 */
export async function deleteOrderSales(prisma: PrismaService, companies: string[]) {
  const sales = await prisma.venta.findMany({
    where: { businessId: { in: companies }, pedidoId: { not: null } },
    select: { id: true },
  });
  const ids = sales.map((sale) => sale.id);
  if (ids.length === 0) return;
  await prisma.auditLog.deleteMany({ where: { ventaId: { in: ids } } });
  await prisma.pago.deleteMany({ where: { ventaId: { in: ids } } });
  await prisma.ventaItem.deleteMany({ where: { ventaId: { in: ids } } });
  await prisma.venta.deleteMany({ where: { id: { in: ids } } });
}

export async function deleteStoreCompanies(prisma: PrismaService, companies: string[]) {
  const scope = { where: { businessId: { in: companies } } };
  const catalogScope = { where: { businessId: { in: companies } } };
  // OR-B4-065: a block restricts deleting the store it is about.
  await prisma.tiendaBloqueada.deleteMany({ where: { comercioId: { in: companies } } });
  // OR-B4-067: and whom it blocked, deleting it and its customers.
  await prisma.personaBloqueada.deleteMany(scope);
  await deleteMessagingOf(prisma, companies);
  // SSD-ATR-001: attributions restrict deleting their sale; codes, their business.
  await prisma.attributionAdjustment.deleteMany(scope);
  await prisma.attributionRecord.deleteMany(scope);
  await prisma.attributionCapture.deleteMany(scope);
  await prisma.attributionCode.deleteMany(scope);
  await deleteOrderSales(prisma, companies);
  // D-ORD-03: a paid checkout leaves a «Entró un pedido pagado» row, which restricts its business.
  await prisma.auditLog.deleteMany(scope);
  // OR-B4-076: Wapsell's gratificaciones restrict deleting their business.
  await prisma.gratificacionPlan.deleteMany(scope);
  // OR-B4-086: and its invoices.
  await prisma.facturaWapsell.deleteMany(scope);
  // OR-B4-055: payments and checkouts point at the orders they paid.
  await prisma.reembolsoPedido.deleteMany(scope);
  await prisma.pago.deleteMany(scope);
  await prisma.checkoutPedido.deleteMany(scope);
  await prisma.pedidoItem.deleteMany({ where: { Pedido: { businessId: { in: companies } } } });
  // Fase 5: couriers' positions and payouts point at the orders and the courier.
  await prisma.posicionRepartidor.deleteMany(scope);
  await prisma.pedido.deleteMany(scope);
  await prisma.pagoRepartidor.deleteMany(scope);
  // Carts point at their customer, products and (F1c) presentations.
  await prisma.cartItem.deleteMany({ where: { businessId: { in: companies } } });
  await prisma.cart.deleteMany({ where: { businessId: { in: companies } } });
  await prisma.cliente.deleteMany(scope);
  await prisma.movimientoStock.deleteMany(catalogScope);
  await prisma.lote.deleteMany(catalogScope);
  // Bulk loads of goods restrict deleting their business.
  await prisma.importacionCatalogo.deleteMany(catalogScope);
  // SSD-CAT-COMBO-001: a combo restricts deleting its products (its lines are gone by now).
  await prisma.comboComponente.deleteMany(catalogScope);
  await prisma.combo.deleteMany(catalogScope);
  // Product photos restrict deleting their product (ADR-DAT-020).
  await prisma.productoFoto.deleteMany(catalogScope);
  // Mercadería F1: presentations restrict deleting their product.
  await prisma.presentacion.deleteMany(catalogScope);
  await prisma.producto.deleteMany(catalogScope);
  // D-CATB-02: a saved equivalence restricts deleting its category.
  await prisma.equivalenciaCategoria.deleteMany(catalogScope);
  await prisma.subtipo.deleteMany(catalogScope);
  await prisma.tipo.deleteMany(catalogScope);
  await prisma.subfamilia.deleteMany(catalogScope);
  await prisma.familia.deleteMany(catalogScope);
  await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
}
