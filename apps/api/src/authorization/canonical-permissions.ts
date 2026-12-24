/**
 * Canonical authorization model — stage 1 of the Authorization spec
 * (docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md v0.2,
 * Owner Ruling OR-B4-024; backlog #161).
 *
 * The approved catalogue, Role → Permission matrix and legacy mapping as typed data. Since
 * the cut-over (OR-B4-026) the authorization engine decides with this matrix.
 * Stage 2 wires a single engine (AUTH-08) that resolves Membership.role → this matrix and
 * turns @RequirePermission / @Authorize into adapters through LEGACY_PERMISSION_MAP.
 */

/** Canonical Business permissions (spec §2). */
export const PERMISSIONS = [
  'USERS_VIEW',
  'USERS_MANAGE',
  'CUSTOMERS_VIEW',
  'CUSTOMERS_MANAGE',
  'CATALOG_VIEW',
  'CATALOG_MANAGE',
  'PRICING_CHANGE',
  'PROMOTIONS_MANAGE', // OR-B4-046 §4.11 (stage C3): create and end offers
  'ORDERS_VIEW',
  'ORDERS_MANAGE',
  'ORDER_CONFIRM',
  'ORDER_CANCEL',
  'SALES_VIEW',
  'SALES_CREATE',
  'SALES_CANCEL',
  'SALES_ADJUST', // D-SAL-06: manual discounts over the business's cap, and the cap itself
  'REFUNDS_MANAGE',
  'RETURNS_VIEW', // OR-B4-025
  'RETURNS_RECEIVE', // OR-B4-035 rule 11: receive and inspect returned products (no money)
  'INVENTORY_VIEW',
  'INVENTORY_MOVE',
  'INVENTORY_ADJUST',
  'CASH_VIEW',
  'CASH_OPEN',
  'CASH_CLOSE',
  'CASH_EXPENSE',
  'CASH_ADJUST',
  'CASH_WITHDRAW',
  'PAYMENTS_VIEW',
  'PAYMENTS_REGISTER',
  'PAYMENTS_REFUND',
  'PAYMENTS_CONFIGURE', // OR-B4-033: connect the Business's payment-provider account
  'RECEIVABLES_VIEW',
  'RECEIVABLES_MANAGE',
  'PURCHASES_VIEW', // OR-B4-025
  'PURCHASES_MANAGE',
  'MESSAGING_USE',
  'MESSAGING_MANAGE',
  'BRAND_MANAGE',
  'REPORTS_VIEW',
  'AUDIT_VIEW_OWN',
  'AUDIT_VIEW_ALL',
  // Fase 5 (OR-B4-054 decision 1): carry the orders assigned to oneself (their address, the
  // customer's phone during the delivery, the code check and sharing one's location).
  'DELIVERIES_OWN',
  // Fase 5 (OR-B4-054 #10): pay each courier the fees of their deliveries.
  'COURIER_PAYOUTS',
  // SSD-CRE-001 §8.2 (Owner 2026-12-17): find creators of the Wapsell Red and see their
  // showcases; save them as favorites (and, later, contact them).
  'CREATORS_VIEW',
  'CREATORS_MANAGE',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** High-sensitivity permissions (R8-AUTH-001 §5; spec §2 ★). */
export const HIGH_SENSITIVITY: readonly Permission[] = [
  'USERS_MANAGE',
  'PRICING_CHANGE',
  'ORDER_CONFIRM',
  'ORDER_CANCEL',
  'SALES_CANCEL',
  'SALES_ADJUST',
  'REFUNDS_MANAGE',
  'INVENTORY_ADJUST',
  'CASH_ADJUST',
  'CASH_WITHDRAW',
  'PAYMENTS_REFUND',
  'PAYMENTS_CONFIGURE',
  'BRAND_MANAGE',
  'AUDIT_VIEW_ALL',
  'COURIER_PAYOUTS',
];

/**
 * Platform scope (spec §3, OR-B4-020). Never held by a Business Membership: no role in
 * ROLE_PERMISSIONS may contain these.
 */
export const PLATFORM_PERMISSIONS = [
  'PLATFORM_BUSINESSES_VIEW',
  'PLATFORM_BUSINESSES_MANAGE',
  'PLATFORM_SUPPORT_ACCESS',
  /** DSM-WAPSELL-001 §12.2 (D-18, Owner 2026-12-02): manage the global design tokens. */
  'PLATFORM_DESIGN_MANAGE',
  /** OR-B4-065 (Owner, 2026-12-23): read the reports, suspend what they are about or dismiss them. */
  'PLATFORM_MODERATE',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

/**
 * Canonical Membership Roles (AUTH-01). REPARTIDOR joins by the Owner's decision of 2026-11-27
 * (OR-B4-054 decision 1, amending OR-B4-006): a team member who only carries deliveries.
 */
export const ROLES = ['OWNER', 'ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Permission[] = PERMISSIONS;

/**
 * Fixed Role → Permission matrix (spec §4, approved by OR-B4-024; RETURNS_VIEW and
 * PURCHASES_VIEW added by OR-B4-025; PAYMENTS_CONFIGURE, Owner only, by OR-B4-033). No per-Membership
 * grants or denials in the MVP (AUTH-04).
 *
 * Constraints that the matrix alone cannot express (enforced by the engine in stage 2):
 *  - an ADMIN cannot change, suspend or deactivate an OWNER Membership, nor grant OWNER;
 *  - a GESTOR_DE_STOCK's ORDERS_MANAGE covers fulfillment states only.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  OWNER: ALL,
  // OR-B4-033: where the Business's money goes (PAYMENTS_CONFIGURE) is the Owner's alone.
  // OR-B4-041: so is the whole Business's audit trail (the Admin sees their own entries).
  ADMIN: ALL.filter(
    (p) => p !== 'BRAND_MANAGE' && p !== 'PAYMENTS_CONFIGURE' && p !== 'AUDIT_VIEW_ALL',
  ),
  VENDEDOR: [
    'CUSTOMERS_VIEW',
    'CUSTOMERS_MANAGE',
    'CATALOG_VIEW',
    'ORDERS_VIEW',
    'ORDERS_MANAGE',
    'ORDER_CONFIRM',
    'SALES_VIEW',
    'SALES_CREATE',
    'INVENTORY_VIEW',
    'CASH_VIEW',
    'CASH_OPEN',
    'CASH_CLOSE',
    'CASH_EXPENSE',
    'PAYMENTS_VIEW',
    'PAYMENTS_REGISTER',
    'RECEIVABLES_VIEW',
    'RETURNS_VIEW',
    'MESSAGING_USE',
    'AUDIT_VIEW_OWN',
    'DELIVERIES_OWN', // a seller may carry an order too
    'CREATORS_VIEW', // SSD-CRE-001 §8.2
  ],
  GESTOR_DE_STOCK: [
    'CATALOG_VIEW',
    'CATALOG_MANAGE',
    'ORDERS_VIEW',
    'ORDERS_MANAGE',
    'INVENTORY_VIEW',
    'INVENTORY_MOVE',
    'INVENTORY_ADJUST',
    'PURCHASES_VIEW',
    'PURCHASES_MANAGE',
    'RETURNS_VIEW',
    'RETURNS_RECEIVE', // OR-B4-035 rule 11
    'MESSAGING_USE',
    'AUDIT_VIEW_OWN',
    'DELIVERIES_OWN',
  ],
  // Fase 5: only their own deliveries. No catalogue, sales, cash, customers list or other orders.
  REPARTIDOR: ['DELIVERIES_OWN', 'AUDIT_VIEW_OWN'],
};

/**
 * `RolUsuario` → canonical role (spec §5.2, OR-B4-006, OR-B4-027). The four canonical roles
 * map to themselves; `null` = not a Membership Role. ASISTENTE_LOCAL → VENDEDOR is
 * transitional (#160).
 */
export const LEGACY_ROLE_MAP: Readonly<Record<string, Role | null>> = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  VENDEDOR: 'VENDEDOR',
  GESTOR_DE_STOCK: 'GESTOR_DE_STOCK',
  ASISTENTE_LOCAL: 'VENDEDOR', // transitional alias until ASISTENTE_LOCAL_ALIAS_DEADLINE
  PROVEEDOR: null,
  REPARTIDOR: 'REPARTIDOR', // Fase 5 (OR-B4-054 decision 1)
};

/**
 * OR-B4-027: ASISTENTE_LOCAL stays an alias of VENDEDOR until this date. New invitations
 * create VENDEDOR; existing rows are converted by `prisma/convert-asistente-local.ts` (reversible).
 * Removing the value from the enum after the deadline needs a separate Owner decision.
 */
export const ASISTENTE_LOCAL_ALIAS_DEADLINE = '2026-12-31';

/**
 * Customer-facing policy marker: the code is not a staff permission and maps to no
 * canonical Permission (spec §5.1, `customers.request_return`).
 */
export const CUSTOMER_POLICY = 'CUSTOMER_POLICY' as const;

/**
 * Legacy permission codes (`Permiso.nombre`, `@RequirePermission`, `@Authorize`) →
 * canonical permissions (spec §5.1, AUTH-11). Where one legacy code covered several
 * operations, it maps to all of them; stage 3 assigns the exact one per endpoint.
 */
export const LEGACY_PERMISSION_MAP: Readonly<
  Record<string, readonly Permission[] | typeof CUSTOMER_POLICY>
> = {
  'usuarios.gestionar': ['USERS_MANAGE'],
  'users.manage': ['USERS_MANAGE'],
  'roles.manage': ['USERS_MANAGE'],
  'clientes.gestionar': ['CUSTOMERS_MANAGE'],
  'customers.manage': ['CUSTOMERS_MANAGE'],
  'productos.gestionar': ['CATALOG_MANAGE'],
  'catalog.manage_products': ['CATALOG_MANAGE'],
  'precios.cambiar': ['PRICING_CHANGE'],
  'catalog.change_prices': ['PRICING_CHANGE'],
  'fidelizacion.gestionar': ['PRICING_CHANGE'],
  'loyalty.manage_rules': ['PRICING_CHANGE'],
  'pedidos.gestionar': ['ORDERS_MANAGE', 'ORDER_CONFIRM', 'ORDER_CANCEL'],
  'orders.manage': ['ORDERS_MANAGE', 'ORDER_CONFIRM', 'ORDER_CANCEL'],
  'ventas.crear': ['SALES_CREATE'],
  'sales.create': ['SALES_CREATE'],
  'ventas.ver': ['SALES_VIEW'],
  'sales.view': ['SALES_VIEW'],
  'ventas.anular': ['SALES_CANCEL'],
  'ventas.eliminar': ['SALES_CANCEL'],
  'sales.cancel': ['SALES_CANCEL'],
  'ventas.descuento': ['SALES_ADJUST'],
  'ventas.editar': ['PAYMENTS_REGISTER'],
  'ventas.reembolsar': ['REFUNDS_MANAGE', 'PAYMENTS_REFUND'],
  'payments.process_refunds': ['REFUNDS_MANAGE', 'PAYMENTS_REFUND'],
  'orders.process_returns': ['RETURNS_RECEIVE'],
  'orders.authorize_returns': ['REFUNDS_MANAGE'],
  'customers.request_return': CUSTOMER_POLICY,
  'inventario.ajustes': ['INVENTORY_ADJUST'],
  'inventory.adjust_stock': ['INVENTORY_ADJUST'],
  'caja.gastos': ['CASH_EXPENSE'],
  'cash.register_movement': ['CASH_EXPENSE'],
  'compras.gestionar': ['PURCHASES_MANAGE'],
  'purchases.manage': ['PURCHASES_MANAGE'],
  'payments.manage': ['PAYMENTS_REGISTER'],
  'metrics.read': ['REPORTS_VIEW'],
  'dashboard.view': ['REPORTS_VIEW'],
  'audit.leer': ['AUDIT_VIEW_OWN'],
  'audit.view': ['AUDIT_VIEW_OWN'],
  'audit.leer_otros': ['AUDIT_VIEW_ALL'],
};

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export function permissionsForRole(role: Role): ReadonlySet<Permission> {
  return new Set(ROLE_PERMISSIONS[role]);
}

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Whether an AS-IS `RolUsuario` (Usuario.rol / Membership.role) holds a canonical permission
 * through the approved matrix. Unknown and non-Membership roles hold nothing. Used by
 * service-level rules that used to check `role === 'OWNER'` (OR-B4-027).
 */
export function hasCanonicalPermission(
  legacyRole: string | null | undefined,
  permission: Permission,
): boolean {
  const role = legacyRole ? canonicalRoleFor(legacyRole) : undefined;
  return role !== undefined && role !== null && roleHasPermission(role, permission);
}

/** Whether an AS-IS `RolUsuario` maps to one of the given canonical roles. */
export function hasCanonicalRole(
  legacyRole: string | null | undefined,
  roles: readonly Role[],
): boolean {
  const role = legacyRole ? canonicalRoleFor(legacyRole) : undefined;
  return role !== undefined && role !== null && roles.includes(role);
}

/** Canonical role for an AS-IS `RolUsuario`; undefined when the value is unknown. */
export function canonicalRoleFor(legacyRole: string): Role | null | undefined {
  return Object.prototype.hasOwnProperty.call(LEGACY_ROLE_MAP, legacyRole)
    ? LEGACY_ROLE_MAP[legacyRole]
    : undefined;
}
