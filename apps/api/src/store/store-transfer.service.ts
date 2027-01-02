import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { lotsOf, storeStock } from '../branches/branch-stock';
import { checkoutUnits, reservedByProduct } from '../inventory/reservations';
import { photoPath, PHOTO_MAX_BYTES, sniffPhoto } from '../catalog/product-photos';
import { transferOf, transferReady, type TransferSettings } from '../negocio/transferencia';
import { STORE_ON } from '../moderation/suspension';
import { OrderEventsService } from '../orders/order-events.service';

/** D-PAY-24 (Owner, 2026-12-30): the business confirms a transfer within 30 minutes of the notice. */
export const TRANSFER_CONFIRM_MINUTES = 30;
export const RECEIPT_MAX_BYTES = PHOTO_MAX_BYTES;
export const REFERENCE_MAX = 60;

/**
 * Where the transfer receipts live: a `comprobantes` folder inside the chat files volume
 * (`MESSAGING_STORAGE_DIR`), outside any web root. Null when it is not set: receipts are off and
 * the customer can still say they transferred without one.
 */
export function receiptStorageDir(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.MESSAGING_STORAGE_DIR ? path.join(env.MESSAGING_STORAGE_DIR, 'comprobantes') : null;
}

/** The store's transfer account, when the store takes transfers now (D-PAY-21/22). */
export function transferOffered(configuracion: Prisma.JsonValue | null): TransferSettings | null {
  const settings = transferOf(configuracion);
  return settings.activo && transferReady(settings) ? settings : null;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

type Receipt = { buffer: Buffer; size: number } | undefined;

/**
 * D-PAY-22..25 (SPEC-PAY-001 §37.5) — the customer's side of paying a store's checkout by bank
 * transfer. The customer transfers from their bank to the store's account and says «Ya transferí»,
 * optionally with the operation number and a photo of the receipt. From then on the checkout waits
 * for the business (ESPERA_TRANSFERENCIA) for 30 minutes, holding its units (BR-PAY-038). Every
 * read and write goes through the Business's scoped client and the customer's own checkout.
 */
@Injectable()
export class StoreTransferService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    // D-PAY-24: the team hears it at once (board and phones).
    @Optional() private readonly orderEvents?: OrderEventsService,
  ) {}

  /** The customer's checkout, as their store page shows it. */
  async status(businessId: string, customerId: string, checkoutId: string) {
    const db = this.prismaFactory.forCompany(businessId);
    const checkout = await db.checkoutPedido.findFirst({
      where: { id: checkoutId, clienteId: customerId },
      select: {
        id: true,
        estado: true,
        medioPago: true,
        total: true,
        costoEnvio: true,
        venceAt: true,
        confirmarAntes: true,
        transferenciaAvisadaAt: true,
        referenciaTransferencia: true,
        comprobanteKey: true,
        pedidoId: true,
        Empresa: { select: { configuracion: true } },
      },
    });
    if (!checkout) throw new NotFoundException('Pedido no encontrado');
    const now = new Date();
    const waiting =
      checkout.estado === 'ESPERA_TRANSFERENCIA' &&
      checkout.confirmarAntes !== null &&
      checkout.confirmarAntes > now;
    const toPay = checkout.estado === 'PENDIENTE' && checkout.venceAt > now;
    return {
      id: checkout.id,
      // A deadline that passed reads as lapsed even before the sweep marks it.
      estado:
        (checkout.estado === 'ESPERA_TRANSFERENCIA' && !waiting) ||
        (checkout.estado === 'PENDIENTE' && !toPay)
          ? 'VENCIDO'
          : checkout.estado,
      medioPago: checkout.medioPago,
      total: checkout.total,
      costoEnvio: checkout.costoEnvio,
      venceAt: checkout.venceAt,
      confirmarAntes: checkout.confirmarAntes,
      avisadaAt: checkout.transferenciaAvisadaAt,
      referencia: checkout.referenciaTransferencia,
      conComprobante: checkout.comprobanteKey !== null,
      pedidoId: checkout.pedidoId,
      // Where to transfer: only while the customer still has to do it.
      cuenta:
        checkout.medioPago === 'transferencia' && toPay
          ? transferOffered(checkout.Empresa.configuracion)
          : null,
    };
  }

  /**
   * «Ya transferí» (BR-PAY-037): the customer's own checkout to pay by transfer, still open, in a
   * store that still takes transfers, and its units still free. The checkout starts holding them
   * at once, so two customers never wait on the same last units.
   */
  async declare(
    businessId: string,
    customerId: string,
    checkoutId: string,
    input: { referencia?: string | null; receipt?: Receipt },
  ) {
    const referencia = (input.referencia ?? '').trim().slice(0, REFERENCE_MAX) || null;
    const stored = input.receipt ? await this.storeReceipt(businessId, input.receipt) : null;
    const db = this.prismaFactory.forCompany(businessId);
    const now = new Date();
    try {
      const result = await db.$transaction(
        async (tx) => {
          const checkout = await tx.checkoutPedido.findFirst({
            where: { id: checkoutId, clienteId: customerId },
            select: {
              id: true,
              estado: true,
              medioPago: true,
              venceAt: true,
              lineas: true,
              Empresa: { select: { configuracion: true } },
            },
          });
          if (!checkout) throw new NotFoundException('Pedido no encontrado');
          if (checkout.medioPago !== 'transferencia') {
            throw new ConflictException('Este pedido se paga con Mercado Pago.');
          }
          if (checkout.estado === 'ESPERA_TRANSFERENCIA') {
            throw new ConflictException(
              'Ya avisaste esta transferencia: el negocio la está revisando.',
            );
          }
          if (checkout.estado !== 'PENDIENTE' || checkout.venceAt <= now) {
            throw new ConflictException('Pasaron 30 minutos sin pagar: armá el pedido de nuevo.');
          }
          const open = await tx.empresa.count({ where: { id: businessId, ...STORE_ON } });
          if (!open || !transferOffered(checkout.Empresa.configuracion)) {
            throw new ConflictException('Este negocio ya no recibe transferencias.');
          }
          await this.checkStock(tx, businessId, checkout.lineas);
          const confirmarAntes = new Date(now.getTime() + TRANSFER_CONFIRM_MINUTES * 60_000);
          const claimed = await tx.checkoutPedido.updateMany({
            where: { id: checkout.id, estado: 'PENDIENTE' },
            data: {
              estado: 'ESPERA_TRANSFERENCIA',
              transferenciaAvisadaAt: now,
              confirmarAntes,
              referenciaTransferencia: referencia,
              comprobanteKey: stored?.key ?? null,
              comprobanteMime: stored?.mimeType ?? null,
            },
          });
          if (claimed.count !== 1) {
            throw new ConflictException(
              'El pedido cambió mientras avisabas. Actualizá y probá de nuevo.',
            );
          }
          // The customer acted: no person of the team (null), as the order's birth.
          await recordAudit(tx, businessId, null, {
            accion: 'TRANSFERENCIA_AVISADA',
            entidad: 'CheckoutPedido',
            entidadId: checkout.id,
            despues: { conReferencia: referencia !== null, conComprobante: stored !== null },
          });
          return { confirmarAntes };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      this.orderEvents?.transfer(businessId, checkoutId, true);
      return { estado: 'ESPERA_TRANSFERENCIA' as const, confirmarAntes: result.confirmarAntes };
    } catch (error) {
      if (stored) await fs.rm(stored.file, { force: true }).catch(() => undefined);
      // PostgreSQL SERIALIZABLE aborts the loser of two customers taking the same last units.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException(
          'Alguien más estaba pidiendo lo mismo al mismo tiempo. Actualizá y probá de nuevo.',
        );
      }
      throw error;
    }
  }

  /** Each product's units must be free of the stock other orders and transfers hold. */
  private async checkStock(
    tx: Parameters<
      Parameters<ReturnType<CompanyScopedPrismaService['forCompany']>['$transaction']>[0]
    >[0],
    businessId: string,
    lineas: Prisma.JsonValue,
  ) {
    const wanted = checkoutUnits(lineas);
    const productIds = [...wanted.keys()];
    if (productIds.length === 0) return;
    const [lots, products, reserved] = await Promise.all([
      storeStock((of) =>
        tx.lote.findMany({
          where: { businessId, productoId: { in: productIds }, ...lotsOf(of) },
          select: { productoId: true, cantidad: true },
        }),
      ),
      tx.producto.findMany({
        where: { id: { in: productIds } },
        select: { id: true, nombre: true },
      }),
      storeStock((of) => reservedByProduct(tx, of, productIds)),
    ]);
    const stock = new Map<string, number>();
    for (const lot of lots) {
      stock.set(lot.productoId, (stock.get(lot.productoId) ?? 0) + Number(lot.cantidad));
    }
    const names = new Map<string, string>(products.map((p) => [p.id, p.nombre]));
    for (const [productId, cantidad] of wanted) {
      const available = round4((stock.get(productId) ?? 0) - (reserved.get(productId) ?? 0));
      if (available < cantidad) {
        throw new ConflictException(
          `Ya no queda stock de «${names.get(productId) ?? 'un producto'}» para tu pedido. No transfieras: armá el pedido de nuevo.`,
        );
      }
    }
  }

  /** The receipt photo, checked by its first bytes, saved under the Business and a random id. */
  private async storeReceipt(businessId: string, receipt: NonNullable<Receipt>) {
    if (!receipt.buffer?.length) return null;
    if (receipt.size > RECEIPT_MAX_BYTES) {
      throw new BadRequestException('El comprobante puede pesar hasta 5 MB.');
    }
    const kind = sniffPhoto(receipt.buffer);
    if (!kind) {
      throw new BadRequestException('El comprobante tiene que ser una foto (JPG, PNG o WebP).');
    }
    const dir = receiptStorageDir();
    if (!dir) {
      throw new ServiceUnavailableException(
        'Todavía no se pueden subir comprobantes: avisá la transferencia sin la foto.',
      );
    }
    const key = `${businessId}/${randomUUID()}.${kind.ext}`;
    const file = photoPath(dir, key);
    if (!file) throw new BadRequestException('Comprobante inválido');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, receipt.buffer);
    return { key, mimeType: kind.mimeType, file };
  }
}
