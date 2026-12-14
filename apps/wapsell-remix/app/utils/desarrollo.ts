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
  businessId: string | null;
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
  proyecto: { id: string; numero: number; nombre: string } | null;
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

// ---------------------------------------------------------------- corte 2: evolution

export const PROYECTO_ESTADOS: ReadonlyArray<{ value: string; label: string; tone: Tone }> = [
  { value: 'IDEA', label: 'Idea', tone: 'muted' },
  { value: 'PROPUESTO', label: 'Propuesto', tone: 'muted' },
  { value: 'EN_EVALUACION', label: 'En evaluación', tone: 'info' },
  { value: 'APROBADO', label: 'Aprobado', tone: 'info' },
  { value: 'PLANIFICADO', label: 'Planificado', tone: 'info' },
  { value: 'EN_EJECUCION', label: 'En ejecución', tone: 'warning' },
  { value: 'EN_VALIDACION', label: 'En validación', tone: 'warning' },
  { value: 'EN_LIBERACION', label: 'En liberación', tone: 'warning' },
  { value: 'FINALIZADO', label: 'Finalizado', tone: 'success' },
  { value: 'CANCELADO', label: 'Cancelado', tone: 'muted' },
  { value: 'SUSPENDIDO', label: 'Suspendido', tone: 'danger' },
];

export const CICLO_ESTADOS: ReadonlyArray<{ value: string; label: string; tone: Tone }> = [
  { value: 'PROPUESTO', label: 'Propuesto', tone: 'muted' },
  { value: 'PLANIFICADO', label: 'Planificado', tone: 'info' },
  { value: 'ACTIVO', label: 'Activo', tone: 'success' },
  { value: 'EN_TRANSICION', label: 'En transición', tone: 'warning' },
  { value: 'CERRADO', label: 'Cerrado', tone: 'muted' },
  { value: 'ARCHIVADO', label: 'Archivado', tone: 'muted' },
];

export const ENTREGABLE_ESTADOS = ['PENDIENTE', 'ENTREGADO', 'ACEPTADO', 'RECHAZADO', 'DESCARTADO'] as const;

const find = (list: ReadonlyArray<{ value: string; label: string; tone: Tone }>, value: string) =>
  list.find((e) => e.value === value) ?? { value, label: value, tone: 'muted' as Tone };
export const proyectoEstadoOf = (value: string) => find(PROYECTO_ESTADOS, value);
export const cicloEstadoOf = (value: string) => find(CICLO_ESTADOS, value);

export const PROYECTO_KANBAN: ReadonlyArray<{ title: string; estados: string[] }> = [
  { title: 'Ideas y propuestas', estados: ['IDEA', 'PROPUESTO', 'EN_EVALUACION'] },
  { title: 'Aprobados', estados: ['APROBADO', 'PLANIFICADO'] },
  { title: 'En ejecución', estados: ['EN_EJECUCION'] },
  { title: 'Validación y liberación', estados: ['EN_VALIDACION', 'EN_LIBERACION'] },
  { title: 'Suspendidos', estados: ['SUSPENDIDO'] },
];

export const proyectoCode = (numero: number) => `PRY-${String(numero).padStart(3, '0')}`;

export interface DevProyectoRow {
  id: string;
  numero: number;
  nombre: string;
  tipo: 'TRANSVERSAL' | 'HORIZONTAL';
  estado: string;
  prioridad: string;
  responsable: string | null;
  avance: number;
  inicio: string | null;
  fechaObjetivo: string | null;
  programa: { codigo: string; nombre: string } | null;
  ciclos: Array<{ numero: number; nombre: string }>;
  tickets: number;
  updatedAt: string;
}

export interface DevCiclo {
  id: string;
  numero: number;
  nombre: string;
  diagnostico: string;
  objetivos: string;
  alcance: string;
  estado: string;
  responsable: string | null;
  inicio: string | null;
  cierrePrevisto: string | null;
  cierreReal: string | null;
  resultados: string | null;
  evaluacion: string | null;
  _count?: { DevProyectoCiclo: number };
}

export interface DevPrograma {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  responsable: string | null;
  estado: string;
  _count?: { DevProyecto: number };
}

/** What a project move needs from the person (the API enforces it too). */
export const proyectoMoveNeedsMotivo = (to: string) => to === 'SUSPENDIDO' || to === 'CANCELADO';

const ACCIONES_PROYECTO: Record<string, string> = {
  CREADO: 'Creó el proyecto',
  REANUDADO: 'Reanudó el proyecto',
  CICLO: 'Lo sumó a un ciclo',
  HITO_CREADO: 'Agregó un hito',
  HITO_EDITADO: 'Actualizó un hito',
  ENTREGABLE_CREADO: 'Agregó un entregable',
  ENTREGABLE_ESTADO: 'Movió un entregable',
};

/** History line for projects and cycles (reuses the ticket wording where it fits). */
export function describeEvolutionEvent(e: DevEvento): string {
  if (e.accion === 'CAMBIO_ESTADO' || e.accion === 'REANUDADO') {
    const label = (v: unknown) => proyectoEstadoOf(String(v ?? '')).label;
    const head = e.accion === 'REANUDADO' ? ACCIONES_PROYECTO.REANUDADO : 'Cambió el estado';
    return `${head}: ${label(e.antes?.estado)} → ${label(e.despues?.estado)}`;
  }
  const base = ACCIONES_PROYECTO[e.accion];
  if (!base) return describeEvent(e);
  const what = e.despues?.hito ?? e.despues?.entregable ?? (e.despues?.ciclo ? `ciclo ${String(e.despues.ciclo)}` : '');
  return `${base}${what ? `: ${String(what)}` : ''}${e.despues?.estado ? ` (${String(e.despues.estado)})` : ''}`;
}

// ---------------------------------------------------------------- corte 3: tracking

export type TipoEntidad = 'TICKET' | 'PROYECTO' | 'CICLO' | 'PROGRAMA';
export const ENTIDAD_LABEL: Record<TipoEntidad, string> = {
  TICKET: 'Ticket',
  PROYECTO: 'Proyecto',
  CICLO: 'Ciclo',
  PROGRAMA: 'Programa',
};
export const NIVELES = ['ALTO', 'MEDIO', 'BAJO'] as const;
export const RIESGO_ESTADOS = ['ABIERTO', 'MITIGANDO', 'MATERIALIZADO', 'CERRADO'] as const;
export const DEPENDENCIA_TIPOS: ReadonlyArray<[string, string]> = [
  ['BLOQUEA', 'está bloqueado por'],
  ['REQUIERE', 'requiere'],
  ['RELACIONADO', 'se relaciona con'],
  ['DUPLICA', 'duplica a'],
];

export const DECISION_ESTADOS: ReadonlyArray<{ value: string; label: string; tone: Tone }> = [
  { value: 'PROPUESTA', label: 'Propuesta', tone: 'warning' },
  { value: 'APROBADA', label: 'Aprobada', tone: 'success' },
  { value: 'RECHAZADA', label: 'Rechazada', tone: 'muted' },
  { value: 'REEMPLAZADA', label: 'Reemplazada', tone: 'muted' },
];
export const decisionEstadoOf = (value: string) => find(DECISION_ESTADOS, value);
export const decisionCode = (numero: number) => `DEC-${String(numero).padStart(3, '0')}`;
export const riesgoCode = (numero: number, tipo: string) =>
  `${tipo === 'BLOQUEO' ? 'BLQ' : 'RSK'}-${String(numero).padStart(3, '0')}`;

/** Criticality 1..9 as a tone: 6+ is critical, 3-4 medium, below low. */
export const criticidadTone = (c: number): Tone => (c >= 6 ? 'danger' : c >= 3 ? 'warning' : 'info');

export interface DevDecisionRow {
  id: string;
  numero: number;
  titulo: string;
  contexto: string;
  alternativas: string;
  decision: string;
  justificacion: string;
  estado: string;
  responsable: string | null;
  fechaDecision: string | null;
  reemplazadaPorId: string | null;
  afecta: Array<{ tipoEntidad: TipoEntidad; entidadId: string; elemento: string }>;
}

export interface DevRiesgoRow {
  id: string;
  numero: number;
  tipo: 'RIESGO' | 'BLOQUEO';
  tipoEntidad: TipoEntidad;
  entidadId: string;
  elemento?: string;
  descripcion: string;
  probabilidad: string;
  impacto: string;
  criticidad: number;
  mitigacion: string;
  responsable: string | null;
  estado: string;
}

export interface DevDependenciaRow {
  id: string;
  tipoOrigen: TipoEntidad;
  origenId: string;
  tipoDestino: TipoEntidad;
  destinoId: string;
  tipo: string;
  descripcion: string;
  estado: 'ABIERTA' | 'RESUELTA';
  origen: string;
  destino: string;
}

export interface DevSeguimiento {
  decisiones: Array<{ id: string; numero: number; titulo: string; estado: string }>;
  riesgos: DevRiesgoRow[];
  dependencias: DevDependenciaRow[];
}

/** Where an element lives in the panel (cycles and programs live in Evolución). */
export function elementoPath(lang: string, tipo: TipoEntidad, id: string) {
  const base = `/${lang}/platform-admin/desarrollo`;
  if (tipo === 'TICKET') return `${base}/${id}`;
  if (tipo === 'PROYECTO') return `${base}/proyectos/${id}`;
  return `${base}/evolucion`;
}

// ---------------------------------------------------------------- corte 4: processes and architecture

export const PROCESO_MADUREZ: ReadonlyArray<{ value: string; label: string; tone: Tone }> = [
  { value: 'RELEVADO', label: 'Relevado', tone: 'muted' },
  { value: 'MODELADO_ASIS', label: 'Modelado AS-IS', tone: 'info' },
  { value: 'VERIFICADO', label: 'Verificado', tone: 'success' },
  { value: 'TOBE_DISENADO', label: 'TO-BE diseñado', tone: 'info' },
  { value: 'IMPLEMENTADO', label: 'Implementado', tone: 'warning' },
  { value: 'AUTOMATIZADO', label: 'Automatizado', tone: 'success' },
];
export const procesoMadurezOf = (value: string) => find(PROCESO_MADUREZ, value);

export const COMPONENTE_MADUREZ: ReadonlyArray<{ value: string; label: string; tone: Tone }> = [
  { value: 'INEXISTENTE', label: 'Inexistente', tone: 'danger' },
  { value: 'INICIAL', label: 'Inicial', tone: 'warning' },
  { value: 'OPERATIVO', label: 'Operativo', tone: 'info' },
  { value: 'ESTABLE', label: 'Estable', tone: 'success' },
  { value: 'OPTIMIZADO', label: 'Optimizado', tone: 'success' },
];
export const componenteMadurezOf = (value: string) => find(COMPONENTE_MADUREZ, value);

export const COMPONENTE_CAPAS: ReadonlyArray<[string, string]> = [
  ['PLATAFORMA', 'Plataforma'],
  ['SEGURIDAD', 'Seguridad'],
  ['DATOS', 'Datos'],
  ['ERP', 'ERP'],
  ['BPMN', 'BPMN'],
  ['FRONTEND', 'Frontend'],
  ['INFRAESTRUCTURA', 'Infraestructura'],
  ['TRANSVERSAL', 'Transversal'],
];
export const DEUDA_ESTADOS = ['ABIERTA', 'EN_CURSO', 'SALDADA'] as const;

export interface DevProcesoRow {
  id: string;
  codigo: string;
  nombre: string;
  dominio: string;
  objetivo: string;
  madurez: string;
  responsable: string | null;
  ultimaVersion: { version: number; tipo: string; createdAt: string } | null;
  componentes: number;
  proyectos: number;
}

export interface DevComponenteRow {
  id: string;
  codigo: string;
  nombre: string;
  capa: string;
  descripcion: string;
  madurez: string;
  modulos: string;
  responsable: string | null;
  deuda: Array<{ id: string; descripcion: string; impacto: string; estado: string }>;
  dependeDe: Array<{ id: string; codigo: string; nombre: string }>;
  procesos: number;
}

// ---------------------------------------------------------------- corte 5: planning

const DAY_MS = 24 * 3600 * 1000;

/** The span a Gantt covers: from the earliest start to the latest end, padded a few days. */
export function ganttRange(dates: Array<string | null | undefined>, today = new Date()) {
  const times = dates.filter((d): d is string => Boolean(d)).map((d) => new Date(d).getTime());
  if (times.length === 0) return null;
  const from = Math.min(...times, today.getTime()) - 3 * DAY_MS;
  const to = Math.max(...times, today.getTime()) + 3 * DAY_MS;
  return { from, to, days: Math.max(1, Math.round((to - from) / DAY_MS)) };
}

/** Left offset and width (in %) of a bar inside a Gantt range. */
export function ganttBar(range: { from: number; to: number }, start: string | null, end: string | null) {
  if (!start && !end) return null;
  const s = new Date(start ?? (end as string)).getTime();
  const e = new Date(end ?? (start as string)).getTime();
  const span = range.to - range.from;
  const left = ((Math.min(s, e) - range.from) / span) * 100;
  const width = Math.max(((Math.abs(e - s) || DAY_MS) / span) * 100, 0.8);
  return { left: Math.max(0, left), width: Math.min(width, 100 - Math.max(0, left)) };
}

/** Monday-first weeks of a month (YYYY-MM), with null for days outside it. */
export function monthGrid(mes: string): Array<Array<number | null>> {
  const [y, m] = mes.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const cells: Array<number | null> = [...new Array<null>(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<number | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The month before or after YYYY-MM. */
export function shiftMonth(mes: string, delta: number) {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const CALENDARIO_TIPOS: Record<string, string> = {
  HITO: 'Hito',
  PROYECTO_OBJETIVO: 'Fecha objetivo de proyecto',
  TICKET_OBJETIVO: 'Fecha objetivo de ticket',
  ACTIVIDAD: 'Vencimiento de actividad',
  CICLO_CIERRE: 'Cierre de ciclo',
};

const ENTIDAD_NOMBRE: Record<string, string> = {
  Ticket: 'el ticket',
  Proyecto: 'el proyecto',
  Ciclo: 'el ciclo',
  Programa: 'el programa',
  Decision: 'la decisión',
  Riesgo: 'el riesgo',
  Dependencia: 'la dependencia',
  Proceso: 'el proceso',
  Componente: 'el componente',
};

/** One history line for any element of the timeline, worded for its own kind. */
export function describeAnyEvent(e: DevEvento & { entidad: string }): string {
  if (e.entidad === 'Ticket') return describeEvent(e);
  if (e.entidad === 'Proyecto') return describeEvolutionEvent(e);
  const nombre = ENTIDAD_NOMBRE[e.entidad] ?? e.entidad.toLowerCase();
  if (e.accion === 'CREADO') return `Creó ${nombre}`;
  if (e.accion === 'EDITADO') return `Editó ${nombre}`;
  if (e.accion === 'CAMBIO_ESTADO') {
    const from = typeof e.antes?.estado === 'string' ? e.antes.estado : '';
    const to = typeof e.despues?.estado === 'string' ? e.despues.estado : '';
    return `Cambió el estado de ${nombre}: ${from} → ${to}`;
  }
  return `${e.accion.replaceAll('_', ' ').toLowerCase()} (${nombre})`;
}

// ---------------------------------------------------------------- corte 6: transitions and releases

export interface TransicionSnapshot {
  tomadoAt: string;
  proyectosFinalizados: Array<{ id: string; codigo: string; nombre: string }>;
  proyectosCancelados: Array<{ id: string; codigo: string; nombre: string }>;
  proyectosContinuan: Array<{ id: string; codigo: string; nombre: string; estado: string }>;
  ticketsAbiertos: number;
  riesgosAbiertos: number;
  deudaAbierta: number;
  decisionesPropuestas: number;
  releasesPublicadas: number;
}

export interface DevTransicion {
  id: string;
  alcanzados: string;
  parciales: string;
  pendientes: string;
  aprendizajes: string;
  decisiones: string;
  oportunidades: string;
  propuestas: string;
  snapshot: TransicionSnapshot | null;
  siguienteCicloId: string | null;
}

export const TRANSICION_CAMPOS: ReadonlyArray<[keyof DevTransicion, string, boolean]> = [
  ['alcanzados', 'Objetivos alcanzados', true],
  ['parciales', 'Parcialmente alcanzados', false],
  ['pendientes', 'Pendientes', false],
  ['aprendizajes', 'Aprendizajes', true],
  ['decisiones', 'Decisiones relevantes', false],
  ['oportunidades', 'Nuevas oportunidades', false],
  ['propuestas', 'Propuestas para el ciclo siguiente', false],
];

export interface DevReleaseRow {
  id: string;
  version: string;
  nombre: string;
  estado: 'PLANIFICADA' | 'PUBLICADA';
  cicloId: string | null;
  ciclo: { numero: number; nombre: string } | null;
  commit: string | null;
  pr: string | null;
  deploy: string | null;
  notas: string;
  publicadaAt: string | null;
  tickets: Array<{ id: string; codigo: string; titulo: string; estado: string }>;
  entregables: Array<{ id: string; nombre: string; estado: string; proyecto: string }>;
}
