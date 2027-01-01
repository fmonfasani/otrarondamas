import { Injectable } from '@nestjs/common';
import { AttributionUpkeepService } from '../attribution/attribution-upkeep.service';
import { CompradorService } from '../auth/comprador/comprador.service';
import { brandOf, publicBrand } from '../negocio/marca';
import { OPEN_STATES } from '../orders/order-states';
import { PrismaService } from '../prisma/prisma.service';
import { blocksOfBuyer } from './blocks';

/** Who blocks: a buyer, or a store's own customer without a Wapsell account. */
export type Blocker = { compradorId: string } | { clienteId: string };

export type BlockStatus = {
  tienda: { nombre: string; slug: string };
  bloqueada: boolean;
  /** Orders on their way: their notices still arrive. */
  pedidosEnCurso: number;
};

const NOBODY: ReadonlySet<string> = new Set();

/**
 * OR-B4-065 «Bloquear» — a person's own list of stores they do not want to hear from. It belongs
 * to the person and no business reads it, which is why it uses the system client (ADR-DAT-019
 * allowlist); every caller proved before who the person is.
 */
@Injectable()
export class StoreBlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly buyers: CompradorService,
    private readonly attribution: AttributionUpkeepService,
  ) {}

  /** «Tiendas bloqueadas», the newest first. */
  async list(compradorId: string) {
    const rows = await this.prisma.tiendaBloqueada.findMany({
      where: blocksOfBuyer(compradorId),
      orderBy: { createdAt: 'desc' },
      select: {
        createdAt: true,
        Empresa: { select: { nombre: true, slug: true, configuracion: true } },
      },
    });
    const stores = new Map(
      rows.map(({ createdAt, Empresa }) => [
        Empresa.slug,
        {
          nombre: Empresa.nombre,
          slug: Empresa.slug,
          marca: publicBrand(brandOf(Empresa.configuracion)),
          desde: createdAt.toISOString(),
        },
      ]),
    );
    return { tiendas: [...stores.values()] };
  }

  async status(blocker: Blocker, businessId: string): Promise<BlockStatus> {
    const who = await this.identified(blocker);
    const [tienda, blocks, pedidosEnCurso] = await Promise.all([
      this.prisma.empresa.findUniqueOrThrow({
        where: { id: businessId },
        select: { nombre: true, slug: true },
      }),
      this.prisma.tiendaBloqueada.count({ where: this.rowsOf(who, businessId) }),
      this.prisma.pedido.count({
        where: {
          businessId,
          estado: { in: [...OPEN_STATES] },
          Cliente: 'compradorId' in who ? { compradorId: who.compradorId } : { id: who.clienteId },
        },
      }),
    ]);
    return { tienda, bloqueada: blocks > 0, pedidosEnCurso };
  }

  /** Blocking twice is fine. */
  async block(blocker: Blocker, businessId: string): Promise<BlockStatus> {
    const who = await this.identified(blocker);
    await this.prisma.tiendaBloqueada.createMany({
      data: [{ ...who, comercioId: businessId }],
      skipDuplicates: true,
    });
    // SSD-ATR-001 BR-ATR-017: a creator who blocks a store ends their code in it.
    if ('compradorId' in who) await this.attribution.runForBuyer(who.compradorId);
    return this.status(who, businessId);
  }

  async unblock(blocker: Blocker, businessId: string): Promise<BlockStatus> {
    const who = await this.identified(blocker);
    await this.prisma.tiendaBloqueada.deleteMany({ where: this.rowsOf(who, businessId) });
    return this.status(who, businessId);
  }

  /** The stores (slugs) that must not appear to a buyer. */
  async hiddenFrom(compradorId: string): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.tiendaBloqueada.findMany({
      where: blocksOfBuyer(compradorId),
      select: { Empresa: { select: { slug: true } } },
    });
    return new Set(rows.map((row) => row.Empresa.slug));
  }

  /** The same for a public page that may come with a buyer's session; an old one is a visitor. */
  async hiddenFromSession(authorization: string | undefined): Promise<ReadonlySet<string>> {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    if (!token) return NOBODY;
    const buyer = await this.buyers.fromSession(token).catch(() => null);
    return buyer ? this.hiddenFrom(buyer.id) : NOBODY;
  }

  /** A store's customer who has a Wapsell account is that buyer, whichever door they came by. */
  private async identified(blocker: Blocker): Promise<Blocker> {
    if ('compradorId' in blocker) return blocker;
    const { compradorId } = await this.prisma.cliente.findUniqueOrThrow({
      where: { id: blocker.clienteId },
      select: { compradorId: true },
    });
    return compradorId ? { compradorId } : blocker;
  }

  private rowsOf(who: Blocker, comercioId: string) {
    return 'compradorId' in who
      ? { comercioId, ...blocksOfBuyer(who.compradorId) }
      : { comercioId, clienteId: who.clienteId };
  }
}
