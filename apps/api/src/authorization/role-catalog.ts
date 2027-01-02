/**
 * OR-B4-060 stage B — the read-only view of roles and permissions ("Roles y permisos").
 *
 * Groups the canonical catalogue (canonical-permissions.ts, the single source the engine decides
 * with) into the areas and levels the Owner approved: Leer / Escribir / Modificar, and Borrar
 * only in Precios y productos, Caja, Equipo, Clientes and Pedidos y ventas. This file only
 * describes; it never grants anything. Editing roles and profiles is stage C.
 */
import {
  HIGH_SENSITIVITY,
  PERMISSIONS,
  ROLES,
  ROLE_PERMISSIONS,
  type Permission,
  type Role,
} from './canonical-permissions';

export const LEVELS = ['LEER', 'ESCRIBIR', 'MODIFICAR', 'BORRAR'] as const;
export type Level = (typeof LEVELS)[number];

interface AreaDef {
  id: string;
  label: string;
  permissions: Array<readonly [Permission, Level, string]>;
}

/**
 * Areas and their permissions, one per line: `# id | Area` starts an area, then
 * `PERMISSION | LEVEL | what it lets you do`. Every catalogue permission appears exactly once
 * (checked by role-catalog.spec.ts).
 */
const TABLE = `
# equipo | Equipo
USERS_VIEW | LEER | Ver el equipo y sus legajos
USERS_MANAGE | MODIFICAR | Invitar, cambiar roles, suspender, aprobar legajos y dar de baja
# sucursales | Sucursales
BRANCHES_VIEW | LEER | Ver las sucursales donde trabaja
BRANCHES_MANAGE | MODIFICAR | Crear, editar y desactivar sucursales y puntos de venta
BRANCH_ACCESS_MANAGE | MODIFICAR | Decidir en qué sucursales trabaja cada persona
# clientes | Clientes
CUSTOMERS_VIEW | LEER | Ver clientes
CUSTOMERS_MANAGE | MODIFICAR | Cargar y corregir clientes
# precios | Precios y productos
CATALOG_VIEW | LEER | Ver la mercadería
CATALOG_MANAGE | ESCRIBIR | Cargar productos, fotos y publicaciones
PRICING_CHANGE | MODIFICAR | Cambiar precios
PROMOTIONS_MANAGE | MODIFICAR | Crear y terminar ofertas
# pedidos | Pedidos y ventas
ORDERS_VIEW | LEER | Ver pedidos
SALES_VIEW | LEER | Ver ventas
RETURNS_VIEW | LEER | Ver devoluciones
SALES_CREATE | ESCRIBIR | Vender en el mostrador
ORDERS_MANAGE | MODIFICAR | Mover pedidos de estado (preparar, enviar)
ORDER_CONFIRM | MODIFICAR | Confirmar pedidos
RETURNS_RECEIVE | MODIFICAR | Recibir y revisar productos devueltos
REFUNDS_MANAGE | MODIFICAR | Resolver devoluciones con dinero
SALES_ADJUST | MODIFICAR | Hacer descuentos sobre el tope y fijar el tope
ORDER_CANCEL | BORRAR | Cancelar pedidos (queda registrado)
SALES_CANCEL | BORRAR | Anular ventas (queda registrado)
# inventario | Stock y compras
INVENTORY_VIEW | LEER | Ver el stock
PURCHASES_VIEW | LEER | Ver compras y proveedores
INVENTORY_MOVE | ESCRIBIR | Registrar entradas y salidas de stock
PURCHASES_MANAGE | ESCRIBIR | Cargar compras y órdenes a proveedores
INVENTORY_ADJUST | MODIFICAR | Ajustar el stock (conteos)
STOCK_TRANSFER_REQUEST | ESCRIBIR | Pedir mercadería a otra sucursal
STOCK_TRANSFER_DISPATCH | ESCRIBIR | Preparar y despachar mercadería a otra sucursal
STOCK_TRANSFER_RECEIVE | ESCRIBIR | Recibir mercadería de otra sucursal
STOCK_TRANSFER_APPROVE | MODIFICAR | Aprobar lo que piden otras sucursales y resolver diferencias
# caja | Caja
CASH_VIEW | LEER | Ver la caja
CASH_OPEN | ESCRIBIR | Abrir la caja
CASH_CLOSE | ESCRIBIR | Cerrar la caja
CASH_EXPENSE | ESCRIBIR | Anotar gastos
CASH_ADJUST | MODIFICAR | Corregir diferencias de caja
CASH_WITHDRAW | MODIFICAR | Retirar dinero de la caja
# cobros | Cobros
PAYMENTS_VIEW | LEER | Ver cobros
RECEIVABLES_VIEW | LEER | Ver cuentas corrientes
PAYMENTS_REGISTER | ESCRIBIR | Registrar cobros
RECEIVABLES_MANAGE | MODIFICAR | Gestionar cuentas corrientes
PAYMENTS_REFUND | MODIFICAR | Devolver dinero cobrado
PAYMENTS_CONFIGURE | MODIFICAR | Conectar Mercado Pago y el CUIT
# mensajeria | Mensajería
MESSAGING_USE | ESCRIBIR | Atender chats
MESSAGING_MANAGE | MODIFICAR | Asignar y reasignar chats
# repartos | Repartos
DELIVERIES_OWN | ESCRIBIR | Llevar los pedidos que le asignan
COURIER_PAYOUTS | MODIFICAR | Pagar a los repartidores
# tienda | Tienda y marca
BRAND_MANAGE | MODIFICAR | Cambiar logo, colores y datos de la tienda
# creadores | Red de creadores
CREATORS_VIEW | LEER | Buscar creadores y ver sus vidrieras
CREATORS_MANAGE | MODIFICAR | Guardar creadores en favoritos
ATTRIBUTION_VIEW | LEER | Ver cuánto vende cada creador
ATTRIBUTION_MANAGE | MODIFICAR | Proponer y pausar códigos de creador
CAMPAIGNS_VIEW | LEER | Ver las campañas con creadores
CAMPAIGNS_MANAGE | MODIFICAR | Armar campañas y acordar con creadores
CAMPAIGNS_APPROVE_DELIVERABLES | MODIFICAR | Aprobar lo que entregan los creadores
SETTLEMENTS_VIEW | LEER | Ver cuánto se le debe a cada creador
SETTLEMENTS_MANAGE | MODIFICAR | Ajustar e informar pagos a creadores
# reportes | Reportes y auditoría
REPORTS_VIEW | LEER | Ver reportes
AUDIT_VIEW_OWN | LEER | Ver lo que hizo uno mismo
AUDIT_VIEW_ALL | LEER | Ver lo que hizo todo el negocio
`;

function parseAreas(text: string): AreaDef[] {
  const areas: AreaDef[] = [];
  for (const raw of text.split(String.fromCharCode(10))) {
    const line = raw.trim();
    if (!line) continue;
    const [first, second, third] = line.replace(/^# /, '').split(' | ');
    if (line.startsWith('# ')) {
      areas.push({ id: first, label: second, permissions: [] });
    } else {
      areas[areas.length - 1].permissions.push([first as Permission, second as Level, third]);
    }
  }
  return areas;
}

export const AREAS: readonly AreaDef[] = parseAreas(TABLE);

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  OWNER: 'Owner',
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor / Atención',
  GESTOR_DE_STOCK: 'Gestor de stock / Depósito',
  REPARTIDOR: 'Repartidor',
};

/** Templates that cannot be given yet: none since OR-B4-084. The field stays in the response. */
export const UPCOMING_TEMPLATES: readonly string[] = [];

export function roleCatalog() {
  const high = new Set<Permission>(HIGH_SENSITIVITY);
  return {
    niveles: LEVELS,
    roles: ROLES.map((rol) => ({ rol, nombre: ROLE_LABELS[rol], fijo: true })),
    proximasPlantillas: UPCOMING_TEMPLATES,
    areas: AREAS.map((area) => ({
      id: area.id,
      nombre: area.label,
      permisos: area.permissions.map(([codigo, nivel, nombre]) => ({
        codigo,
        nivel,
        nombre,
        sensible: high.has(codigo),
        roles: ROLES.filter((rol) => ROLE_PERMISSIONS[rol].includes(codigo)),
      })),
    })),
    total: PERMISSIONS.length,
  };
}
