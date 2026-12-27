import { Injectable } from '@nestjs/common';
import { EstadoPedido } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { brandOf, publicBrand } from '../negocio/marca';
import { blocksOfBuyer, shownTo } from '../store-blocks/blocks';

/** A buyer is a customer of at most this many stores in the inbox. */
export const MAX_INBOX = 100;
const PREVIEW = 120;

/** An order still on its way: the inbox shows it on the store's row. */
const OPEN_ORDER: EstadoPedido[] = [
  EstadoPedido.RECIBIDO,
  EstadoPedido.REQUIERE_MODIFICACION,
  EstadoPedido.CONFIRMADO,
  EstadoPedido.EN_PREPARACION,
  EstadoPedido.LISTO,
  EstadoPedido.ASIGNADO,
  EstadoPedido.EN_CAMINO,
];

export type InboxRow = {
  tienda: { nombre: string; slug: string; marca: ReturnType<typeof publicBrand> };
  ultimo: { texto: string; mio: boolean; tipo: string; at: string } | null;
  noLeidos: number;
  /** The buyer blocked this store (OR-B4-065). */
  bloqueada: boolean;
  pedido: { id: string; numero: number | null; estado: EstadoPedido } | null;
};

/**
 * P04-V02 (Owner, 2026-12-10) — the buyer's chats with every store, in one inbox. Read-only.
 *
 * The buyer's store accounts (Cliente.compradorId) are found across businesses, which is why this
 * uses the system client (ADR-DAT-019 allowlist). Every following read is pinned to that account's
 * own business and customer id, so a row only ever carries what that store's chat already shows
 * this customer: never another customer's messages, never staff ids.
 */
@Injectable()
export class BuyerChatsService {
  constructor(private readonly prisma: PrismaService) {}

  async inbox(compradorId: string): Promise<InboxRow[]> {
    const accounts = await this.prisma.cliente.findMany({
      where: { compradorId, activo: true, Empresa: { interno: false } },
      select: {
        id: true,
        businessId: true,
        Empresa: {
          select: {
            nombre: true,
            slug: true,
            configuracion: true,
            TiendaBloqueada: { where: blocksOfBuyer(compradorId), select: { id: true } },
          },
        },
      },
      take: MAX_INBOX,
    });
    const rows = await Promise.all(accounts.map((a) => this.row(a)));
    return rows
      .filter((r): r is { row: InboxRow; sortAt: number } => r !== null)
      .sort((x, y) => y.sortAt - x.sortAt)
      .map((r) => r.row);
  }

  private async row(account: {
    id: string;
    businessId: string;
    Empresa: {
      nombre: string;
      slug: string | null;
      configuracion: unknown;
      TiendaBloqueada: unknown[];
    };
  }): Promise<{ row: InboxRow; sortAt: number } | null> {
    const businessId = account.businessId;
    const customerId = account.id;
    if (!account.Empresa.slug) return null;
    // The chat with the store, never one of the customer's groups (Owner 2026-12-26: apart).
    const participant = await this.prisma.conversationParticipant.findFirst({
      where: {
        businessId,
        customerId,
        leftAt: null,
        removedAt: null,
        Conversation: { deletedAt: null, createdByCustomerId: null },
      },
      select: { conversationId: true, ConversationReadState: { select: { lastReadAt: true } } },
      orderBy: { joinedAt: 'desc' },
    });
    const pedido = await this.prisma.pedido.findFirst({
      where: { businessId: businessId, clienteId: customerId, estado: { in: OPEN_ORDER } },
      select: { id: true, numero: true, estado: true, updatedAt: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!participant && !pedido) return null;

    let ultimo: InboxRow['ultimo'] = null;
    let noLeidos = 0;
    let sortAt = pedido?.updatedAt.getTime() ?? 0;
    if (participant) {
      const where = {
        conversationId: participant.conversationId,
        businessId,
        deletedAt: null,
        ...shownTo(customerId),
      };
      const last = await this.prisma.message.findFirst({
        where,
        select: { content: true, type: true, authorCustomerId: true, createdAt: true },
        orderBy: { sequence: 'desc' },
      });
      if (last) {
        ultimo = {
          texto: (last.content ?? '').replaceAll(/\s+/g, ' ').trim().slice(0, PREVIEW),
          mio: last.authorCustomerId === customerId,
          tipo: last.type,
          at: last.createdAt.toISOString(),
        };
        sortAt = Math.max(sortAt, last.createdAt.getTime());
      }
      const readAt = participant.ConversationReadState?.lastReadAt ?? null;
      noLeidos = await this.prisma.message.count({
        where: {
          ...where,
          OR: [{ authorCustomerId: null }, { authorCustomerId: { not: customerId } }],
          ...(readAt ? { createdAt: { gt: readAt } } : {}),
        },
      });
    }
    const bloqueada = account.Empresa.TiendaBloqueada.length > 0;
    // Nothing they can see there: it would be an empty chat they do not want.
    if (bloqueada && !ultimo && !pedido) return null;
    const row: InboxRow = {
      tienda: {
        nombre: account.Empresa.nombre,
        slug: account.Empresa.slug,
        marca: publicBrand(brandOf(account.Empresa.configuracion as never)),
      },
      ultimo,
      noLeidos,
      bloqueada,
      pedido: pedido ? { id: pedido.id, numero: pedido.numero, estado: pedido.estado } : null,
    };
    return { row, sortAt };
  }
}
