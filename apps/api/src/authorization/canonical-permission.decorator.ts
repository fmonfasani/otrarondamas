import { SetMetadata } from '@nestjs/common';
import {
  CUSTOMER_POLICY,
  PLATFORM_PERMISSIONS,
  type Permission,
  type PlatformPermission,
} from './canonical-permissions';

/**
 * Authorization spec §5.3 (#161 / #168): every routed endpoint declares the exact canonical
 * permission (or policy) it needs, and the single engine decides with it (AUTH-10: an endpoint
 * without a declaration fails closed). Since stage 5 there is no other authorization decorator.
 */
export const CANONICAL_PERMISSION_KEY = 'canonicalPermission';

/** The raw request fields a requirement may inspect (before validation pipes run). */
export interface CanonicalRequest {
  body?: unknown;
}

/**
 * Policies that are not a Business permission (AUTH-10: every routed endpoint declares one):
 *  - AUTHENTICATED: self-service on the caller's own data (profile, own dossier, own
 *    preferences); any active principal may call it.
 *  - PROVIDER_WEBHOOK: called by a payment provider and authenticated by its signature.
 *  - CUSTOMER_POLICY: customer-facing; customers have no staff permissions.
 *  - PLATFORM_*: platform scope (spec §3), enforced by the platform guard, never by a role.
 */
export { CUSTOMER_POLICY };
export const AUTHENTICATED = 'AUTHENTICATED' as const;
export const PROVIDER_WEBHOOK = 'PROVIDER_WEBHOOK' as const;
export type PolicyMarker =
  typeof AUTHENTICATED | typeof PROVIDER_WEBHOOK | typeof CUSTOMER_POLICY | PlatformPermission;

export function isPolicyMarker(value: unknown): value is PolicyMarker {
  return (
    value === AUTHENTICATED ||
    value === PROVIDER_WEBHOOK ||
    value === CUSTOMER_POLICY ||
    (PLATFORM_PERMISSIONS as readonly unknown[]).includes(value)
  );
}

/** All listed permissions are required. */
export type CanonicalRequirement =
  | Permission
  | PolicyMarker
  | readonly Permission[]
  | ((request: CanonicalRequest) => readonly Permission[]);

export const CanonicalPermission = (requirement: CanonicalRequirement) =>
  SetMetadata(CANONICAL_PERMISSION_KEY, requirement);

/**
 * Reads the handler's (or else the controller's) declaration. Never throws: an unreadable
 * declaration counts as none, which fails closed.
 */
export function readCanonicalRequirement(context: {
  getHandler: () => unknown;
  getClass: () => unknown;
}): CanonicalRequirement | undefined {
  try {
    for (const target of [context.getHandler(), context.getClass()]) {
      if (typeof target !== 'function') continue;
      const value = Reflect.getMetadata(CANONICAL_PERMISSION_KEY, target) as
        CanonicalRequirement | undefined;
      if (value !== undefined) return value;
    }
  } catch {
    // fall through: no declaration
  }
  return undefined;
}

/** Resolves a declaration to the permissions it requires for this request. */
export function resolveRequirement(
  requirement: CanonicalRequirement,
  request: CanonicalRequest,
): readonly Permission[] | PolicyMarker {
  if (isPolicyMarker(requirement)) return requirement;
  if (typeof requirement === 'function') return requirement(request);
  return typeof requirement === 'string' ? [requirement] : requirement;
}

function bodyField(request: CanonicalRequest, field: string): unknown {
  const body = request.body;
  return body && typeof body === 'object' ? (body as Record<string, unknown>)[field] : undefined;
}

/**
 * The permission depends on a body value (e.g. the target Order state). Unknown or
 * missing values fall back to `fallback`.
 */
export function byBodyValue(
  field: string,
  map: Readonly<Record<string, Permission>>,
  fallback: Permission,
): (request: CanonicalRequest) => readonly Permission[] {
  return (request) => {
    const value = bodyField(request, field);
    return [
      typeof value === 'string' && Object.prototype.hasOwnProperty.call(map, value)
        ? map[value]
        : fallback,
    ];
  };
}

/** `base` always, plus `extra` when the body sets any of `fields`. */
export function plusWhenBodyHas(
  base: Permission,
  fields: readonly string[],
  extra: Permission,
): (request: CanonicalRequest) => readonly Permission[] {
  return (request) =>
    fields.some((field) => bodyField(request, field) !== undefined) ? [base, extra] : [base];
}

/** `PATCH /pedidos/:id/estado` — confirming and cancelling are separate permissions (#168). */
export const ORDER_STATUS_CHANGE = byBodyValue(
  'estado',
  { CONFIRMADO: 'ORDER_CONFIRM', CANCELADO: 'ORDER_CANCEL' },
  'ORDERS_MANAGE',
);

/** `POST /caja/movimientos` — a withdrawal is CASH_WITHDRAW; other manual movements CASH_EXPENSE. */
export const CASH_MANUAL_MOVEMENT = byBodyValue(
  'tipo',
  { Retiro: 'CASH_WITHDRAW' },
  'CASH_EXPENSE',
);

/**
 * `POST /clientes`, `PATCH /clientes/:id` — marking a customer as wholesale gives them the wholesale
 * price (OR-B4-046 D6, OR-B4-051), so it also needs PRICING_CHANGE.
 */
export const CUSTOMER_WRITE = plusWhenBodyHas(
  'CUSTOMERS_MANAGE',
  ['esMayorista'],
  'PRICING_CHANGE',
);

/** `PATCH /catalogo/productos/:id` — changing a price also needs PRICING_CHANGE. */
export const PRODUCT_UPDATE = plusWhenBodyHas(
  'CATALOG_MANAGE',
  ['precioMinorista', 'precioMayorista', 'descuentoPorcentaje'],
  'PRICING_CHANGE',
);

/** Presentations (Mercadería F1b) — fixing a presentation's price by hand also needs PRICING_CHANGE. */
export const PRESENTATION_WRITE = plusWhenBodyHas(
  'CATALOG_MANAGE',
  ['precioManual'],
  'PRICING_CHANGE',
);
