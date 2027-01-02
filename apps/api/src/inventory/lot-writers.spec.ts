import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * D-INV-01 A (SPEC-INV-001 P-INV-04): stock is written only by Inventory's commands. The roadmap
 * moves the other writers one module per PR (03-ROADMAP-DESARROLLO 2.4: returns, sales, orders and,
 * last, purchases with D-PROC-19).
 *
 * The list of modules still writing `Lote` or `MovimientoStock` themselves only shrinks: a new file
 * that writes them fails here (use InventoryService instead), and a file that stopped writing them
 * fails until it is taken off the list, so the list always says what is left.
 */

/** Inventory itself: the writers. */
const INVENTORY = ['inventory/inventory.service.ts', 'inventory/stock-entries.service.ts'];

/** Still to move into Inventory, in the roadmap's order. */
const STILL_WRITING = [
  'sales/sales.service.ts',
  'orders/orders.service.ts',
  'purchases/purchases.service.ts',
];

const SRC = join(process.cwd(), 'src');
const WRITES =
  /\.(?:lote|movimientoStock)\s*\.\s*(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\(/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('D-INV-01: only Inventory writes lots and stock movements', () => {
  it('the modules still writing them are the listed ones, and every listed one still does', () => {
    const writers = sourceFiles(SRC)
      .filter((path) => WRITES.test(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC, path).split(sep).join('/'));
    const allowed = [...INVENTORY, ...STILL_WRITING];
    expect({ nuevos: writers.filter((f) => !allowed.includes(f)).sort() }).toEqual({ nuevos: [] });
    expect({ yaNoEscriben: STILL_WRITING.filter((f) => !writers.includes(f)) }).toEqual({
      yaNoEscriben: [],
    });
  });
});
