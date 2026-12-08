/** Gestión de Desarrollo (GESTION-DESARROLLO-SPEC v0.1) — labels and shapes shared by its screens. */

export type DevTicketEstado =
  | 'NUEVO'
  | 'PENDIENTE_ANALISIS'
  | 'PRIORIZADO'
  | 'PLANIFICADO'
  | 'EN_PROGRESO'
  | 'BLOQUEADO'
  | 'EN_REVISION'
  | 'EN_PRUEBAS'
  | 'RESUELTO'
  | 'CERRADO'
  | 'RECHAZADO';

export interface DevTicket {
  id: string;
  numero: number;
  titulo: string;
  descripcion: string;
  origen: 'INTERNO' | 'CLIENTE';
  naturaleza: 'CORRECTIVO' | 'EVOLUTIVO';
  alcance: 'TRANSVERSAL' | 'HORIZONTAL';
  prioridad: string;
  severidad: string;
  estado: DevTicketEstado;
  responsable: string | null;
  solicitante: string | null;
  fechaObjetivo: string | null;
  criteriosAceptacion: string;
  proximaAccion: string | null;
  resolucion: string | null;
  bloqueo: string | null;
  empresaId: string | null;
  pedidoWapsellId: string | null;
  createdAt: string;
  updatedAt: string;
  negocio: { nombre: string; slug: string } | null;
}

export interface DevEvento {
  id: string;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  motivo: string | null;
  autorNombre: string;
  createdAt: string;
}

export interface DevTicketCanvas extends DevTicket {
  pedido: { id: string; tipo: string; estado: string; respuesta: string | null } | null;
  comentarios: Array<{ id: string; autorNombre: string; texto: string; visibilidad: 'INTERNA' | 'CLIENTE'; createdAt: string }>;
  actividades: Array<{ id: string; titulo: string; responsable: string | null; estado: string; vence: string | null }>;
  historial: DevEvento[];
  siguientes: DevTicketEstado[];
}

export interface DevSummary {
  porEstado: Record<string, number>;
  porOrigen: Record<string, number>;
  porNaturaleza: Record<string, number>;
  vencidos: number;
}

type Tone = 'muted' | 'info' | 'warning' | 'success' | 'danger';

export const ESTADOS: ReadonlyArray<{ value: DevTicketEstado; label: string; tone: Tone }> = [
  { value: 'NUEVO', label: 'Nuevo', tone: 'muted' },
  { value: 'PENDIENTE_ANALISIS', label: 'Pendiente de análisis', tone: 'muted' },
  { value: 'PRIORIZADO', label: 'Priorizado', tone: 'info' },
  { value: 'PLANIFICADO', label: 'Planificado', tone: 'info' },
  { value: 'EN_PROGRESO', label: 'En progreso', tone: 'warning' },
  { value: 'BLOQUEADO', label: 'Bloqueado', tone: 'danger' },
  { value: 'EN_REVISION', label: 'En revisión', tone: 'warning' },
  { value: 'EN_PRUEBAS', label: 'En pruebas', tone: 'warning' },
  { value: 'RESUELTO', label: 'Resuelto', tone: 'success' },
  { value: 'CERRADO', label: 'Cerrado', tone: 'success' },
  { value: 'RECHAZADO', label: 'Rechazado', tone: 'muted' },
];

export const estadoOf = (value: string) =>
  ESTADOS.find((e) => e.value === value) ?? { value, label: value, tone: 'muted' as Tone };

/** Kanban columns: the open flow; closed and rejected ones are left out of the board. */
export const KANBAN: ReadonlyArray<{ title: string; estados: DevTicketEstado[] }> = [
  { title: 'Entrada', estados: ['NUEVO', 'PENDIENTE_ANALISIS'] },
  { title: 'Priorizados', estados: ['PRIORIZADO', 'PLANIFICADO'] },
  { title: 'En progreso', estados: ['EN_PROGRESO', 'EN_REVISION', 'EN_PRUEBAS'] },
  { title: 'Bloqueados', estados: ['BLOQUEADO'] },
  { title: 'Resueltos', estados: ['RESUELTO'] },
];

export const NATURALEZAS = [
  ['CORRECTIVO', 'Correctivo'],
  ['EVOLUTIVO', 'Evolutivo'],
] as const;
export const ALCANCES = [
  ['TRANSVERSAL', 'Transversal'],
  ['HORIZONTAL', 'Horizontal (end-to-end)'],
] as const;
export const PRIORIDADES = ['P1-CRITICA', 'P2-ALTA', 'P3-MEDIA', 'P4-BAJA'] as const;
export const SEVERIDADES = ['S1-BLOQUEANTE', 'S2-MAYOR', 'S3-MENOR', 'S4-COSMETICA'] as const;
export const ACTIVIDAD_ESTADOS = ['PENDIENTE', 'EN_CURSO', 'BLOQUEADA', 'HECHA', 'DESCARTADA'] as const;

export const ticketCode = (numero: number) => `TCK-${String(numero).padStart(3, '0')}`;

/** What a state move needs from the person (the API enforces it too). */
export function moveNeeds(ticket: Pick<DevTicket, 'origen' | 'pedidoWapsellId'>, to: DevTicketEstado) {
  const client = ticket.origen === 'CLIENTE' && Boolean(ticket.pedidoWapsellId);
  return {
    motivo: to === 'BLOQUEADO' || to === 'RECHAZADO',
    resolucion: to === 'RESUELTO',
    respuestaCliente: client && (to === 'RESUELTO' || to === 'RECHAZADO'),
  };
}

const ACCIONES: Record<string, string> = {
  CREADO: 'Creó el ticket',
  EDITADO: 'Editó',
  CAMBIO_ESTADO: 'Cambió el estado',
  COMENTARIO: 'Comentó',
  ACTIVIDAD_CREADA: 'Agregó una actividad',
  ACTIVIDAD_ESTADO: 'Movió una actividad',
};

/** One readable line for a history event. */
export function describeEvent(e: DevEvento): string {
  const base = ACCIONES[e.accion] ?? e.accion;
  if (e.accion === 'CAMBIO_ESTADO') {
    const from = estadoOf(String(e.antes?.estado ?? '')).label;
    const to = estadoOf(String(e.despues?.estado ?? '')).label;
    return `${base}: ${from} → ${to}`;
  }
  if (e.accion === 'EDITADO' && e.despues) return `${base}: ${Object.keys(e.despues).join(', ')}`;
  if (e.accion.startsWith('ACTIVIDAD') && e.despues?.actividad) {
    return `${base}: ${String(e.despues.actividad)}${e.despues.estado ? ` (${String(e.despues.estado)})` : ''}`;
  }
  if (e.accion === 'COMENTARIO' && e.despues?.visibilidad === 'CLIENTE') return `${base} (visible para el negocio)`;
  return base;
}
