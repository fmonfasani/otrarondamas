/**
 * Canonical authorization model — stage 1 of the Authorization spec
 * (docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md v0.2,
 * Owner Ruling OR-B4-024; backlog #161).
 *
 * The approved catalogue and Role → Permission matrix as typed data. The single authorization
 * engine (AUTH-08) resolves the role → this matrix for every endpoint's @CanonicalPermission;
 * since stage 5 (Owner, 2026-12-29) nothing else decides.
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
  // SSD-ATR-001 §6: what each creator sells; propose, pause and end their codes. Owner and Admin.
  'ATTRIBUTION_VIEW',
  'ATTRIBUTION_MANAGE',
  // SSD-COL-001 §6 (D-COL-04 A): campaigns with creators. The Encargado sees them and approves what
  // was delivered; only the Owner and the Admin commit the business to an agreement.
  'CAMPAIGNS_VIEW',
  'CAMPAIGNS_MANAGE',
  'CAMPAIGNS_APPROVE_DELIVERABLES',
  // SSD-STL-001 §6 (D-STL-08 A): what each creator is owed. The Encargado only looks.
  'SETTLEMENTS_VIEW',
  'SETTLEMENTS_MANAGE',
  // SSD-SUC-001 §6: see the branches one works in (Owner and Admin); create, edit and close them,
  // and say who works in each (the Owner's alone for now).
  'BRANCHES_VIEW',
  'BRANCHES_MANAGE',
  'BRANCH_ACCESS_MANAGE',
  // SSD-SUC-001 §6 (D-SUC-09): the steps of a transfer between branches, one permission each because
  // different people take them. The Gestor de stock does not approve.
  'STOCK_TRANSFER_REQUEST',
  'STOCK_TRANSFER_APPROVE',
  'STOCK_TRANSFER_DISPATCH',
  'STOCK_TRANSFER_RECEIVE',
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
  'BRANCHES_MANAGE',
  'BRANCH_ACCESS_MANAGE',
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
  /** SSD-MAIL-001 (Owner, 2026-12-29): the platform's own mail; each one reads only their own. */
  'PLATFORM_MAIL',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

/**
 * Canonical Membership Roles (AUTH-01). REPARTIDOR joins by the Owner's decision of 2026-11-27
 * (OR-B4-054 decision 1, amending OR-B4-006): a team member who only carries deliveries.
 */
export const ROLES = ['OWNER', 'ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Permission[] = PERMISSIONS;
const OWNER_ONLY: ReadonlySet<Permission> = new Set<Permission>([
  'BRAND_MANAGE',
  'PAYMENTS_CONFIGURE',
  'AUDIT_VIEW_ALL',
  'BRANCHES_MANAGE',
  'BRANCH_ACCESS_MANAGE',
]);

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
  // SSD-SUC-001: and so are the branches and who works in each.
  ADMIN: ALL.filter((p) => !OWNER_ONLY.has(p)),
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
    'STOCK_TRANSFER_REQUEST', // SSD-SUC-001 §6
    'STOCK_TRANSFER_DISPATCH',
    'STOCK_TRANSFER_RECEIVE',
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
 * `RolUsuario` → canonical role (spec §5.2). Every value of the enum maps to itself. D-IAM-06 removed
 * ASISTENTE_LOCAL and PROVEEDOR from the enum (OR-B4-080); they stay here only so that a session issued
 * before that change resolves as it did (ASISTENTE_LOCAL → VENDEDOR; PROVEEDOR, not a Membership Role).
 */
export const LEGACY_ROLE_MAP: Readonly<Record<string, Role | null>> = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  VENDEDOR: 'VENDEDOR',
  GESTOR_DE_STOCK: 'GESTOR_DE_STOCK',
  ASISTENTE_LOCAL: 'VENDEDOR', // old sessions only (OR-B4-080)
  PROVEEDOR: null, // old sessions only (OR-B4-080)
  REPARTIDOR: 'REPARTIDOR', // Fase 5 (OR-B4-054 decision 1)
};

/**
 * Customer-facing policy marker: the endpoint is for customers, who hold no staff
 * permissions (spec §5.1, `customers.request_return`).
 */
export const CUSTOMER_POLICY = 'CUSTOMER_POLICY' as const;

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
 * Who is asked about: their role and, when their Business gave them one of its stored roles
 * (OR-B4-084), that role's permissions. Both fields are required on purpose: a caller that only
 * has the role name does not compile, so a stored role is never read as its base role.
 */
export interface RoleHolder {
  role: string | null;
  /** null: no stored role, the fixed matrix decides. An empty list holds nothing. */
  storedPermissions: readonly string[] | null;
}

const ROLE_ROW = {
  select: {
    codigo: true,
    nombre: true,
    activo: true,
    Permisos: { select: { permiso: true } },
  },
} as const;

/**
 * What to read next to `role`/`rol` in a Membership or Usuario, for holderOf: the stored role and
 * the profiles added to it (OR-B4-088 D-PRO-03).
 */
export const WITH_STORED_ROLE = {
  rolNegocioId: true,
  RolNegocio: ROLE_ROW,
  Perfiles: {
    where: { bajaAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, rolId: true, hasta: true, Rol: ROLE_ROW },
  },
} as const;

export interface RoleRowPermissions {
  activo: boolean;
  Permisos: ReadonlyArray<{ permiso: string }>;
}

/** A profile someone holds besides their main role. */
export interface AddedProfileRow {
  hasta: Date | null;
  Rol: RoleRowPermissions & { codigo: string };
}

export interface StoredRoleRow {
  rolNegocioId: string | null;
  RolNegocio: RoleRowPermissions | null;
  Perfiles: ReadonlyArray<AddedProfileRow>;
}

type RoleName = { role: string } | { rol: string };
const roleNameOf = (row: RoleName) => ('role' in row ? row.role : row.rol);

/** The added profiles that count now: the ones whose end date has not passed. */
export function profilesInForce<T extends { hasta: Date | null }>(
  row: { Perfiles?: ReadonlyArray<T> },
  now = new Date(),
): T[] {
  return (row.Perfiles ?? []).filter((p) => p.hasta === null || p.hasta > now);
}

/**
 * What an added profile lets do. One of the five fixed roles means the approved matrix, as when it
 * is the main one (D-PRO-01), not its row; a removed profile holds nothing.
 */
export function profilePermissions(rol: AddedProfileRow['Rol']): readonly string[] {
  if (!rol.activo) return [];
  if ((ROLES as readonly string[]).includes(rol.codigo))
    return ROLE_PERMISSIONS[rol.codigo as Role];
  return rol.Permisos.map((p) => p.permiso);
}

/** The main stored role's permissions; null with a fixed one. */
function mainPermissions(row: Pick<StoredRoleRow, 'rolNegocioId' | 'RolNegocio'>) {
  if (!row.rolNegocioId) return null;
  return row.RolNegocio?.activo ? row.RolNegocio.Permisos.map((p) => p.permiso) : [];
}

/**
 * The permissions stored for a person: their stored role's, plus those of each added profile in
 * force. Null when they only have a fixed role, so the matrix decides. Fails closed: a role that
 * was removed, or that could not be read, holds nothing (it never falls back to the base role).
 */
export function storedPermissionsOf(row: RoleName & StoredRoleRow): readonly string[] | null {
  const main = mainPermissions(row);
  const added = profilesInForce(row);
  if (added.length === 0) return main;
  const role = canonicalRoleFor(roleNameOf(row));
  return [
    ...new Set([
      ...(main ?? (role ? ROLE_PERMISSIONS[role] : [])),
      ...added.flatMap((p) => profilePermissions(p.Rol)),
    ]),
  ];
}

/** The holder behind a Membership or Usuario row read with WITH_STORED_ROLE. */
export function holderOf(row: RoleName & StoredRoleRow): RoleHolder {
  return {
    role: roleNameOf(row),
    storedPermissions: storedPermissionsOf(row),
  };
}

/**
 * For what today's roles do without checking a permission (receiving a delivery or a chat): a
 * stored role, or a profile added to it, must hold it; the fixed roles keep behaving as they did.
 */
export function storedRoleAllows(row: StoredRoleRow, permission: Permission): boolean {
  const main = mainPermissions(row);
  return (
    main === null ||
    main.includes(permission) ||
    profilesInForce(row).some((p) => profilePermissions(p.Rol).includes(permission))
  );
}

/** Everything a person holds, for the panel and for «never give more than you have». */
export function permissionsOf(holder: RoleHolder): readonly string[] {
  return PERMISSIONS.filter((permission) => hasCanonicalPermission(holder, permission));
}

/**
 * Whether someone holds a canonical permission: through their stored role when they have one
 * (OR-B4-084), otherwise through the approved matrix. Unknown and non-Membership roles hold
 * nothing. Used by service-level rules that used to check `role === 'OWNER'` (OR-B4-027).
 */
export function hasCanonicalPermission(
  holder: RoleHolder | null | undefined,
  permission: Permission,
): boolean {
  const role = holder?.role ? canonicalRoleFor(holder.role) : undefined;
  if (role === undefined || role === null) return false;
  if (holder.storedPermissions) return holder.storedPermissions.includes(permission);
  return roleHasPermission(role, permission);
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
