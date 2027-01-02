import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Prisma } from '@prisma/client';
import {
  acrossBranches,
  BRANCH_FILTER_PENDING,
  BRANCH_FILTERS,
  branchWhere,
  type BranchScope,
  runInBranchScope,
  withBranchFilter,
  withBranchStamp,
} from './branch-scope';
import { branchScopeFor } from './branch-scope.interceptor';
import { branchesEnabled } from './branches-enabled';
import { branchesForPlan } from './branch-plan';

const A = { id: 'a', estado: 'ACTIVA' as const };
const B = { id: 'b', estado: 'ACTIVA' as const };
const C = { id: 'c', estado: 'SOLO_LECTURA' as const };
const scope = (selected: string | null, allowed: BranchScope['allowed'] = [A, B]): BranchScope => ({
  businessId: 'n',
  allowed,
  selected,
});

describe('branch scope of a person (BR-SUC-008, BR-SUC-009)', () => {
  const member = (role: string, todas: boolean, ids: string[] = []) => ({
    role,
    todasLasSucursales: todas,
    MembershipSucursal: ids.map((sucursalId) => ({ sucursalId })),
  });
  const ids = (s: BranchScope) => s.allowed.map((b) => b.id);

  it('gives the Owner every branch, whatever the list says', () => {
    expect(ids(branchScopeFor('n', [A, B], member('OWNER', false), undefined))).toEqual(['a', 'b']);
  });

  it('gives anybody else only theirs, and works in it when it is one', () => {
    const own = branchScopeFor('n', [A, B], member('VENDEDOR', false, ['b']), undefined);
    expect(ids(own)).toEqual(['b']);
    expect(own.selected).toBe('b');
  });

  it('reaches nothing without an active membership', () => {
    expect(ids(branchScopeFor('n', [A, B], null, 'todas'))).toEqual([]);
  });

  it('answers 404 for a branch out of reach or that does not exist', () => {
    for (const asked of ['a', 'zzz'])
      expect(() => branchScopeFor('n', [A, B], member('ADMIN', false, ['b']), asked)).toThrow(
        'No encontramos esa sucursal.',
      );
  });
});

describe('what a query sees', () => {
  it('changes nothing without a scope, or for another business', () => {
    expect(withBranchFilter('Venta', 'n', { id: '1' })).toEqual({ id: '1' });
    runInBranchScope(scope('a'), () =>
      expect(withBranchFilter('Venta', 'otro', { id: '1' })).toEqual({ id: '1' }),
    );
  });

  it('adds the limit without replacing the conditions of the caller', () => {
    runInBranchScope(scope('a'), () => {
      expect(withBranchFilter('Pago', 'n', { OR: [{ id: '1' }], AND: { monto: 1 } })).toEqual({
        OR: [{ id: '1' }],
        AND: [{ monto: 1 }, BRANCH_FILTERS.Pago(['a'])],
      });
      // A caller that names another branch gets the intersection: nothing.
      expect(withBranchFilter('Venta', 'n', { sucursalId: 'b' })).toEqual({
        sucursalId: 'b',
        AND: [{ sucursalId: { in: ['a'] } }],
      });
    });
  });

  it('with «todas» sees only the ones the person reaches', () => {
    runInBranchScope(scope(null), () =>
      expect(branchWhere('n')).toEqual({ sucursalId: { in: ['a', 'b'] } }),
    );
  });

  it('leaves the limit only inside acrossBranches', async () => {
    await runInBranchScope(scope('a'), async () => {
      await acrossBranches(async () => expect(branchWhere('n')).toEqual({}));
      expect(branchWhere('n')).toEqual({ sucursalId: { in: ['a'] } });
    });
  });
});

describe('the branch of a new row', () => {
  it('stamps the chosen one over whatever the caller sends', () => {
    runInBranchScope(scope('a'), () =>
      expect(withBranchStamp('Venta', 'n', { sucursalId: 'b' })).toEqual({ sucursalId: 'a' }),
    );
  });

  it('asks to choose with «todas», unless only one is open (BR-SUC-010)', () => {
    runInBranchScope(scope(null), () =>
      expect(() => withBranchStamp('Compra', 'n', {})).toThrow('Elegí en qué sucursal'),
    );
    runInBranchScope(scope(null, [A, C]), () =>
      expect(withBranchStamp('Compra', 'n', {})).toEqual({ sucursalId: 'a' }),
    );
  });

  it('refuses to operate in a read-only or closed branch', () => {
    runInBranchScope(scope('c', [A, C]), () =>
      expect(() => withBranchStamp('Venta', 'n', {})).toThrow('solo lectura'),
    );
  });

  it('leaves the branch of an order to the database: the one that serves the store', () => {
    runInBranchScope(scope(null), () =>
      expect(withBranchStamp('Pedido', 'n', { total: 1 })).toEqual({ total: 1 }),
    );
    runInBranchScope(scope('b'), () =>
      expect(withBranchStamp('Pedido', 'n', { total: 1 })).toEqual({ total: 1 }),
    );
  });

  it('leaves the sale of an order to the database, and never blocks the audit trail', () => {
    runInBranchScope(scope(null), () => {
      expect(withBranchStamp('Venta', 'n', { pedidoId: 'p' })).toEqual({ pedidoId: 'p' });
      expect(withBranchStamp('AuditLog', 'n', { accion: 'X' })).toEqual({ accion: 'X' });
    });
  });
});

describe('the plan and the branches (§36.4)', () => {
  const list = [
    { id: 'p', principal: true, estado: 'ACTIVA' as const },
    { id: 'x', principal: false, estado: 'ACTIVA' as const },
    { id: 'y', principal: false, estado: 'ACTIVA' as const },
    { id: 'z', principal: false, estado: 'INACTIVA' as const },
  ];

  it('keeps the main one and the oldest; closed ones stay closed', () => {
    expect(branchesForPlan(list, 2)).toEqual({ toReadOnly: ['y'], toActive: [] });
    expect(branchesForPlan(list, 1)).toEqual({ toReadOnly: ['x', 'y'], toActive: [] });
    expect(branchesForPlan(list, 3)).toEqual({ toReadOnly: [], toActive: [] });
  });

  it('brings them back with room, or without a limit', () => {
    const readOnly = list.map((b) =>
      b.id === 'y' ? { ...b, estado: 'SOLO_LECTURA' as const } : b,
    );
    expect(branchesForPlan(readOnly, 2).toActive).toEqual([]);
    expect(branchesForPlan(readOnly, 3).toActive).toEqual(['y']);
    expect(branchesForPlan(readOnly, null).toActive).toEqual(['y']);
  });
});

describe('who may open a second branch (BR-SUC-004)', () => {
  it('nobody by default; all, or the businesses listed', () => {
    expect(branchesEnabled('n', '')).toBe(false);
    expect(branchesEnabled('n', 'm, n')).toBe(true);
    expect(branchesEnabled('n', 'm')).toBe(false);
    expect(branchesEnabled('n', 'all')).toBe(true);
  });
});

/** D-SUC-05 A: the limit is in the API, so these two tests are what keeps it complete. */
describe('coverage of the branch limit', () => {
  it('decides what happens with every model that has a branch', () => {
    const withBranch = Prisma.dmmf.datamodel.models
      .filter((model) => model.fields.some((field) => field.name === 'sucursalId'))
      .map((model) => model.name);
    const decided = [...Object.keys(BRANCH_FILTERS), ...Object.keys(BRANCH_FILTER_PENDING)];
    expect(withBranch.filter((name) => !decided.includes(name))).toEqual([]);
  });

  /**
   * Files that read sales, orders, purchases or stock with the system client, which has no limit. Each one
   * either uses branchWhere, or is here with the reason it must not. A new one fails this test.
   */
  const WITHOUT_LIMIT: Record<string, string> = {
    'auth/comprador/comprador.service.ts': 'the buyer’s own orders',
    'customer-notices/order-notice.service.ts':
      'the notice to the customer of an order already read',
    'explorer/buyer-chats.service.ts': 'the buyer’s own orders',
    'explorer/buyer-purchases.service.ts': 'the buyer’s own orders',
    'explorer/explorer.service.ts': 'public counts of the marketplace',
    'messaging/messaging-alerts.service.ts': 'notices written by the system',
    'messaging/messaging.service.ts': 'the order card inside a chat; chats are the business’s',
    'orders/order-deadline.service.ts': 'background job',
    'payments/mercadopago/mercadopago-checkout.service.ts': 'Mercado Pago’s notices',
    'payments/mercadopago/order-refunds.service.ts': 'background job',
    'platform-admin/platform-admin.service.ts': 'Wapsell, over every business',
    'platform-admin/platform-insights.service.ts': 'Wapsell, over every business',
    'store-blocks/store-blocks.service.ts': 'the buyer’s own orders',
  };

  it('has no reader outside the business client without a decision', () => {
    const root = join(process.cwd(), 'src');
    const reads =
      /this\.prisma\s*\.(venta|pedido|compra|devolucionCliente|ventaItem|pedidoItem|reembolso|lote|movimientoStock)\./;
    const files = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .map((file) => ({
        file: relative(root, join(root, file)).split(sep).join('/'),
        text: readFileSync(join(root, file), 'utf8'),
      }))
      .filter(({ text }) => reads.test(text));
    const undecided = files
      .filter(({ file, text }) => !text.includes('branchWhere(') && !(file in WITHOUT_LIMIT))
      .map(({ file }) => file);
    expect(undecided).toEqual([]);
    // And the list only names files that still need it.
    expect(
      Object.keys(WITHOUT_LIMIT).filter((file) => !files.some((found) => found.file === file)),
    ).toEqual([]);
  });
});
