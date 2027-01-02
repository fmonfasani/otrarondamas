import type { ListSearchDefinition } from './list-search';

/** SSD-SRC-001 §7.2 — the screens of Gestión de Inventario that do not list products. */

export const PERIODS = [
  { value: '', label: 'Cuando sea' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: '90d', label: 'Últimos 90 días' },
];

export const SESSION_SEARCH: ListSearchDefinition = {
  placeholder: 'Nota, persona, categoría…',
  noun: ['inventario', 'inventarios'],
  quick: [
    { key: 'estado', value: 'ABIERTA', label: 'Contando' },
    { key: 'estado', value: 'CERRADA', label: 'Por aprobar' },
    { key: 'diferencias', value: 'con', label: 'Con diferencias' },
  ],
  buttons: ['estado', 'persona', 'categoria'],
  filters: [
    { key: 'estado', label: 'Estado' },
    { key: 'persona', label: 'Quién contó' },
    { key: 'diferencias', label: 'Diferencias' },
    { key: 'categoria', label: 'Categoría contada' },
  ],
  choices: [{ key: 'periodo', label: 'Empezado', fallback: '', options: PERIODS }],
  ranges: [],
  orders: [
    { value: 'nuevos', label: 'Más nuevos' },
    { value: 'viejos', label: 'Más viejos' },
  ],
};

export const CATEGORY_SEARCH: ListSearchDefinition = {
  placeholder: 'Categoría o subcategoría…',
  noun: ['categoría', 'categorías'],
  quick: [
    { key: 'activa', value: 'no', label: 'Desactivadas' },
    { key: 'productos', value: 'sin', label: 'Vacías' },
    { key: 'subcategorias', value: 'sin', label: 'Sin subcategorías' },
  ],
  buttons: [],
  filters: [
    { key: 'activa', label: 'Situación' },
    { key: 'productos', label: 'Productos' },
    { key: 'subcategorias', label: 'Subcategorías' },
  ],
  choices: [],
  ranges: [],
  orders: [
    { value: 'propio', label: 'Como en la tienda' },
    { value: 'nombre', label: 'Nombre' },
    { value: 'productos', label: 'Más productos' },
  ],
};

/** D-PINV-05 B: each Actividad is of one topic, so there is no topic to choose. */
export const ACTIVITY_SEARCH: ListSearchDefinition = {
  placeholder: 'Producto, categoría, motivo…',
  noun: ['cambio', 'cambios'],
  quick: [],
  buttons: ['persona', 'accion'],
  filters: [
    { key: 'persona', label: 'Persona' },
    { key: 'accion', label: 'Qué hizo' },
  ],
  choices: [{ key: 'periodo', label: 'Cuándo', fallback: '', options: [PERIODS[0], { value: 'hoy', label: 'Hoy' }, ...PERIODS.slice(1)] }],
  ranges: [],
  orders: [{ value: 'nuevos', label: 'Más nuevos' }],
};

export const STOCK_ACTIVITY_SEARCH: ListSearchDefinition = { ...ACTIVITY_SEARCH, placeholder: 'Producto, motivo…' };
