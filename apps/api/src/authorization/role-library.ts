import type { PlanWapsell } from '@prisma/client';
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission } from './canonical-permissions';
import { ROLE_TEMPLATES, type RoleTemplate } from './role-templates';

/**
 * OR-B4-087 (05b §3, D-PRO-02 C) — ready-made profiles by area, besides the 8 templates every
 * Business starts with. Each is a set of permissions that already exist; nothing decides by its
 * name. A Business gets the row (RolNegocio) the first time it gives one, so from then on it is a
 * stored role like any other and Wapsell can adjust it for that Business.
 */
export interface RoleProfile extends RoleTemplate {
  familia: (typeof FAMILIES)[number];
  /** What it is for, in the Owner's words. */
  descripcion: string;
}

export const FAMILIES = [
  'Dirección',
  'Comercial',
  'Operaciones',
  'Comunicación',
  'Análisis',
] as const;

const templateOf = (codigo: string) =>
  ROLE_TEMPLATES.find((t) => t.codigo === codigo)?.permisos ?? [];

/** Everything that only reads the Business, except what the whole team did (AUDIT_VIEW_ALL). */
const READS = PERMISSIONS.filter((p) => p.endsWith('_VIEW'));

const AGENT: readonly Permission[] = [
  'MESSAGING_USE',
  'CUSTOMERS_VIEW',
  'CATALOG_VIEW',
  'ORDERS_VIEW',
];

const profile = (
  familia: RoleProfile['familia'],
  codigo: string,
  nombre: string,
  base: 'VENDEDOR' | 'GESTOR_DE_STOCK',
  descripcion: string,
  permisos: readonly Permission[],
): RoleProfile => ({
  familia,
  codigo,
  nombre,
  base,
  descripcion,
  fijo: false,
  // Everyone sees what they did themselves.
  permisos: [...new Set<Permission>([...permisos, 'AUDIT_VIEW_OWN'])],
});

export const ROLE_LIBRARY: readonly RoleProfile[] = [
  profile(
    'Dirección',
    'GERENTE_OPERACIONES',
    'Gerente de operaciones',
    'VENDEDOR',
    'Lo del encargado de local y lo del gestor de stock juntos: ventas, caja, depósito y compras.',
    [...templateOf('ENCARGADO_LOCAL'), ...ROLE_PERMISSIONS.GESTOR_DE_STOCK],
  ),
  profile(
    'Dirección',
    'AUDITOR_INTERNO',
    'Auditor interno',
    'VENDEDOR',
    'Mira todo el negocio y lo que hizo cada persona. No puede cambiar nada.',
    [...READS, 'AUDIT_VIEW_ALL'],
  ),
  profile(
    'Comercial',
    'GERENTE_COMERCIAL',
    'Gerente comercial',
    'VENDEDOR',
    'Decide precios, ofertas y descuentos, gestiona clientes y ve ventas y reportes.',
    [
      'CATALOG_VIEW',
      'PRICING_CHANGE',
      'PROMOTIONS_MANAGE',
      'SALES_VIEW',
      'ORDERS_VIEW',
      'CUSTOMERS_VIEW',
      'CUSTOMERS_MANAGE',
      'REPORTS_VIEW',
      'SALES_ADJUST',
    ],
  ),
  profile(
    'Comercial',
    'GESTOR_DE_PRECIOS',
    'Gestor de precios',
    'GESTOR_DE_STOCK',
    'Cambia precios y arma ofertas.',
    ['CATALOG_VIEW', 'PRICING_CHANGE', 'PROMOTIONS_MANAGE'],
  ),
  profile(
    'Comercial',
    'GESTOR_DE_CATALOGO',
    'Gestor de catálogo',
    'GESTOR_DE_STOCK',
    'Corrige productos, fotos y categorías. No cambia precios ni da de alta productos nuevos.',
    ['CATALOG_VIEW', 'CATALOG_MANAGE'],
  ),
  profile(
    'Comercial',
    'GESTOR_DE_MARKETING',
    'Gestor de marketing',
    'VENDEDOR',
    'Arma ofertas, trabaja con creadores y atiende chats.',
    ['CATALOG_VIEW', 'PROMOTIONS_MANAGE', 'CREATORS_VIEW', 'CREATORS_MANAGE', 'MESSAGING_USE'],
  ),
  profile(
    'Comercial',
    'RESPONSABLE_DE_CREADORES',
    'Responsable de creadores',
    'VENDEDOR',
    'Busca creadores, maneja sus códigos y ve cuánto vende cada uno.',
    ['CATALOG_VIEW', 'CREATORS_VIEW', 'CREATORS_MANAGE', 'ATTRIBUTION_VIEW', 'ATTRIBUTION_MANAGE'],
  ),
  profile(
    'Operaciones',
    'ADMINISTRADOR_DE_CAJA',
    'Administrador de caja',
    'VENDEDOR',
    'Abre, cierra y corrige la caja, anota gastos, retira dinero y ve los cobros. No vende.',
    [
      'CASH_VIEW',
      'CASH_OPEN',
      'CASH_CLOSE',
      'CASH_EXPENSE',
      'CASH_ADJUST',
      'CASH_WITHDRAW',
      'PAYMENTS_VIEW',
    ],
  ),
  profile(
    'Operaciones',
    'GESTOR_DE_PEDIDOS',
    'Gestor de pedidos',
    'VENDEDOR',
    'Lleva los pedidos de punta a punta: confirma, prepara, envía, cancela y habla con el cliente.',
    [
      'ORDERS_VIEW',
      'ORDERS_MANAGE',
      'ORDER_CONFIRM',
      'ORDER_CANCEL',
      'CUSTOMERS_VIEW',
      'CATALOG_VIEW',
      'INVENTORY_VIEW',
      'MESSAGING_USE',
    ],
  ),
  profile(
    'Operaciones',
    'PREPARADOR_DE_PEDIDOS',
    'Preparador de pedidos',
    'GESTOR_DE_STOCK',
    'Prepara y despacha los pedidos ya confirmados. No los confirma ni los cancela.',
    ['ORDERS_VIEW', 'ORDERS_MANAGE', 'CATALOG_VIEW', 'INVENTORY_VIEW'],
  ),
  profile(
    'Operaciones',
    'RESPONSABLE_DE_COBRANZAS',
    'Responsable de cobranzas',
    'VENDEDOR',
    'Lleva la cuenta corriente: ve quién debe, carga deudas, acuerda cuotas y registra pagos.',
    [
      'CUSTOMERS_VIEW',
      'SALES_VIEW',
      'RECEIVABLES_VIEW',
      'RECEIVABLES_MANAGE',
      'PAYMENTS_VIEW',
      'PAYMENTS_REGISTER',
    ],
  ),
  profile(
    'Operaciones',
    'ENCARGADO_DE_DEVOLUCIONES',
    'Encargado de devoluciones',
    'VENDEDOR',
    'Autoriza, recibe y revisa devoluciones, y devuelve el dinero.',
    [
      'SALES_VIEW',
      'CUSTOMERS_VIEW',
      'CATALOG_VIEW',
      'RETURNS_VIEW',
      'RETURNS_RECEIVE',
      'REFUNDS_MANAGE',
      'PAYMENTS_VIEW',
      'PAYMENTS_REFUND',
    ],
  ),
  profile(
    'Operaciones',
    'COORDINADOR_DE_ENTREGAS',
    'Coordinador de entregas',
    'VENDEDOR',
    'Asigna repartidores, sigue los envíos y les paga sus entregas.',
    ['ORDERS_VIEW', 'ORDERS_MANAGE', 'CUSTOMERS_VIEW', 'COURIER_PAYOUTS', 'MESSAGING_USE'],
  ),
  profile(
    'Operaciones',
    'RESPONSABLE_DE_INVENTARIO',
    'Responsable de inventario',
    'GESTOR_DE_STOCK',
    'Hace el conteo físico y corrige diferencias de stock. No compra ni cambia productos.',
    ['CATALOG_VIEW', 'INVENTORY_VIEW', 'INVENTORY_ADJUST'],
  ),
  profile(
    'Comunicación',
    'AGENTE_DE_MENSAJERIA',
    'Agente de mensajería',
    'VENDEDOR',
    'Atiende los chats y mira clientes, productos y pedidos para responder.',
    AGENT,
  ),
  profile(
    'Comunicación',
    'SUPERVISOR_DE_MENSAJERIA',
    'Supervisor de mensajería',
    'VENDEDOR',
    'Atiende los chats, los reparte entre el equipo y ve todas las conversaciones.',
    [...AGENT, 'MESSAGING_MANAGE'],
  ),
  profile(
    'Comunicación',
    'ATENCION_AL_CLIENTE',
    'Atención al cliente',
    'VENDEDOR',
    'Atiende los chats, corrige datos de clientes y mira ventas y devoluciones.',
    [...AGENT, 'CUSTOMERS_MANAGE', 'SALES_VIEW', 'RETURNS_VIEW'],
  ),
  profile(
    'Análisis',
    'ANALISTA_DE_NEGOCIO',
    'Analista de negocio',
    'VENDEDOR',
    'Mira reportes, ventas, pedidos y productos.',
    ['REPORTS_VIEW', 'SALES_VIEW', 'ORDERS_VIEW', 'CATALOG_VIEW'],
  ),
  profile(
    'Análisis',
    'ANALISTA_DE_INVENTARIO',
    'Analista de inventario',
    'GESTOR_DE_STOCK',
    'Mira stock, productos, compras y reportes.',
    ['INVENTORY_VIEW', 'CATALOG_VIEW', 'PURCHASES_VIEW', 'REPORTS_VIEW'],
  ),
  profile(
    'Análisis',
    'ADMINISTRADOR_DE_REPORTES',
    'Administrador de reportes',
    'VENDEDOR',
    'Ve los reportes y los datos de cada área. No ve la auditoría de todo el equipo.',
    READS,
  ),
  profile(
    'Análisis',
    'CONTADOR_EXTERNO',
    'Contador externo',
    'VENDEDOR',
    'Mira ventas, devoluciones, compras, cobros, caja, deudas y reportes. No puede cambiar nada.',
    [
      'SALES_VIEW',
      'RETURNS_VIEW',
      'PURCHASES_VIEW',
      'PAYMENTS_VIEW',
      'CASH_VIEW',
      'RECEIVABLES_VIEW',
      'REPORTS_VIEW',
    ],
  ),
];

const BY_CODE = new Map(ROLE_LIBRARY.map((p) => [p.codigo, p]));

/** The ready-made profile a code names, if any. */
export const profileOf = (codigo: string): RoleProfile | undefined => BY_CODE.get(codigo);

/** D-PRO-02 C: from Franquicia on, the plan that offers «Roles a medida». */
export const PROFILE_PLANS: readonly PlanWapsell[] = ['FRANQUICIA', 'HOLDING'];

/**
 * Whether the plan lets the Business give this role. Only the ready-made profiles depend on it: the
 * 8 templates and what Wapsell designed for the Business do not. Whoever has one keeps it if the
 * plan is lowered; it is just not given again.
 */
export const planOffers = (
  plan: PlanWapsell | null | undefined,
  role: { codigo: string; plantilla: boolean },
): boolean => !role.plantilla || !BY_CODE.has(role.codigo) || PROFILE_PLANS.includes(plan);
