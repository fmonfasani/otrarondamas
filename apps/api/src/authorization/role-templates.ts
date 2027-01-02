/**
 * OR-B4-060 stage C — the 8 role templates every Business starts with (Owner amendment
 * 2026-12-03: «the Owner assigns, Wapsell designs»). The 5 roles that exist today copy the
 * canonical matrix exactly, so the shadow comparison must find no differences; the 3 new ones
 * use the permission sets the Owner approved. Nobody holds a new one until stage C2.
 */
import { ROLE_PERMISSIONS, type Permission, type Role } from './canonical-permissions';

export interface RoleTemplate {
  /** Stable code, unique per Business. The 5 existing roles keep their RolUsuario name. */
  codigo: string;
  nombre: string;
  /** The existing role whose non-permission behaviour it keeps until that logic moves too. */
  base: Role;
  /** Owner only: cannot be edited, copied or removed. */
  fijo: boolean;
  permisos: readonly Permission[];
}

const CAJERO: readonly Permission[] = [
  'CATALOG_VIEW',
  'CUSTOMERS_VIEW',
  'SALES_VIEW',
  'SALES_CREATE',
  'CASH_VIEW',
  'CASH_OPEN',
  'CASH_CLOSE',
  'CASH_EXPENSE',
  'PAYMENTS_VIEW',
  'PAYMENTS_REGISTER',
  'AUDIT_VIEW_OWN',
];

const ENCARGADO_LOCAL: readonly Permission[] = [
  ...ROLE_PERMISSIONS.VENDEDOR,
  'ORDER_CANCEL',
  'SALES_CANCEL',
  'RETURNS_RECEIVE',
  'REFUNDS_MANAGE',
  'INVENTORY_MOVE',
  'CASH_WITHDRAW',
  'CASH_ADJUST', // D-CASH-03 (Owner, 2026-12-15): authorizes cash count differences
  'SALES_ADJUST', // D-SAL-06 (Owner, 2026-12-16): authorizes discounts over the cap
  'REPORTS_VIEW',
  'USERS_VIEW',
  'MESSAGING_MANAGE',
  'CAMPAIGNS_VIEW', // D-COL-04 A (Owner, 2026-12-17)
  'CAMPAIGNS_APPROVE_DELIVERABLES',
  'SETTLEMENTS_VIEW', // D-STL-08 A (Owner, 2026-12-28)
];

const GERENTE_COMPRAS: readonly Permission[] = [
  'CATALOG_VIEW',
  'INVENTORY_VIEW',
  'PURCHASES_VIEW',
  'PURCHASES_MANAGE',
  'REPORTS_VIEW',
  'MESSAGING_USE',
  'AUDIT_VIEW_OWN',
];

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  { codigo: 'OWNER', nombre: 'Owner', base: 'OWNER', fijo: true, permisos: ROLE_PERMISSIONS.OWNER },
  {
    codigo: 'ADMIN',
    nombre: 'Administrador',
    base: 'ADMIN',
    fijo: false,
    permisos: ROLE_PERMISSIONS.ADMIN,
  },
  {
    codigo: 'ENCARGADO_LOCAL',
    nombre: 'Encargado de local',
    base: 'VENDEDOR',
    fijo: false,
    permisos: ENCARGADO_LOCAL,
  },
  { codigo: 'CAJERO', nombre: 'Cajero', base: 'VENDEDOR', fijo: false, permisos: CAJERO },
  {
    codigo: 'VENDEDOR',
    nombre: 'Vendedor / Atención',
    base: 'VENDEDOR',
    fijo: false,
    permisos: ROLE_PERMISSIONS.VENDEDOR,
  },
  {
    codigo: 'GERENTE_COMPRAS',
    nombre: 'Gerente de compras',
    base: 'GESTOR_DE_STOCK',
    fijo: false,
    permisos: GERENTE_COMPRAS,
  },
  {
    codigo: 'GESTOR_DE_STOCK',
    nombre: 'Gestor de stock / Depósito',
    base: 'GESTOR_DE_STOCK',
    fijo: false,
    permisos: ROLE_PERMISSIONS.GESTOR_DE_STOCK,
  },
  {
    codigo: 'REPARTIDOR',
    nombre: 'Repartidor',
    base: 'REPARTIDOR',
    fijo: false,
    permisos: ROLE_PERMISSIONS.REPARTIDOR,
  },
];
