import { Prisma, type EstadoTransferenciaStock } from '@prisma/client';
import { acrossBranches } from '../branches/branch-scope';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

/** The states in which some units of a transfer may be in no deposit. */
export const ON_THE_WAY: EstadoTransferenciaStock[] = [
  'EN_TRANSITO',
  'RECIBIDA_PARCIAL',
  'CON_DIFERENCIA',
];

type TransitReader = Pick<
  ReturnType<CompanyScopedPrismaService['forCompany']>,
  'transferenciaStockLote'
>;

/**
 * BR-SUC-037, D-SUC-16 A: the units that left a branch and did not enter another yet. They are in no
 * lot (BR-SUC-035), so nobody sells them, but they are still the business's: they weigh in the average
 * cost and in what the stock is worth, in the branch that sent them. A difference that nobody solved
 * yet counts too. `originBranches` limits it to what those branches sent.
 */
export async function inTransitByProduct(
  db: TransitReader,
  options: { productIds?: string[]; originBranches?: string[] } = {},
): Promise<Map<string, Prisma.Decimal>> {
  const { productIds, originBranches } = options;
  const lots = await acrossBranches(() =>
    db.transferenciaStockLote.findMany({
      where: {
        Item: {
          ...(productIds ? { productoId: { in: productIds } } : {}),
          Transferencia: {
            estado: { in: ON_THE_WAY },
            ...(originBranches ? { Origen: { sucursalId: { in: originBranches } } } : {}),
          },
        },
      },
      select: { cantidad: true, cantidadRecibida: true, Item: { select: { productoId: true } } },
    }),
  );
  const units = new Map<string, Prisma.Decimal>();
  for (const lot of lots) {
    const id = lot.Item.productoId;
    const pending = lot.cantidad.minus(lot.cantidadRecibida);
    units.set(id, (units.get(id) ?? new Prisma.Decimal(0)).plus(pending));
  }
  return units;
}
