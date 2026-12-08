/**
 * GESTION-DESARROLLO-SPEC v0.1 §5.3-§5.4 — the life of a ticket and how a CLIENTE ticket shows to
 * its Owner (as their PedidoWapsell). One table for every move; nothing else decides transitions.
 */
export const TICKET_ORIGENES = ['INTERNO', 'CLIENTE'] as const;
export const TICKET_NATURALEZAS = ['CORRECTIVO', 'EVOLUTIVO'] as const;
export const TICKET_ALCANCES = ['TRANSVERSAL', 'HORIZONTAL'] as const;
export const TICKET_PRIORIDADES = ['P1-CRITICA', 'P2-ALTA', 'P3-MEDIA', 'P4-BAJA'] as const;
export const TICKET_SEVERIDADES = [
  'S1-BLOQUEANTE',
  'S2-MAYOR',
  'S3-MENOR',
  'S4-COSMETICA',
] as const;
export const ACTIVIDAD_ESTADOS = [
  'PENDIENTE',
  'EN_CURSO',
  'BLOQUEADA',
  'HECHA',
  'DESCARTADA',
] as const;
export const COMENTARIO_VISIBILIDADES = ['INTERNA', 'CLIENTE'] as const;

export const TICKET_ESTADOS = [
  'NUEVO',
  'PENDIENTE_ANALISIS',
  'PRIORIZADO',
  'PLANIFICADO',
  'EN_PROGRESO',
  'BLOQUEADO',
  'EN_REVISION',
  'EN_PRUEBAS',
  'RESUELTO',
  'CERRADO',
  'RECHAZADO',
] as const;
export type TicketEstado = (typeof TICKET_ESTADOS)[number];

/**
 * Where a ticket can go from each state. Work never goes back to the «not started» states, so a
 * CLIENTE ticket's request never moves backwards for its Owner (ABIERTO → EN_CURSO → final).
 */
export const TICKET_NEXT: Readonly<Record<TicketEstado, readonly TicketEstado[]>> = {
  NUEVO: ['PENDIENTE_ANALISIS', 'PRIORIZADO', 'RECHAZADO'],
  PENDIENTE_ANALISIS: ['PRIORIZADO', 'RECHAZADO'],
  PRIORIZADO: ['PLANIFICADO', 'EN_PROGRESO', 'RECHAZADO'],
  PLANIFICADO: ['EN_PROGRESO', 'RECHAZADO'],
  EN_PROGRESO: ['BLOQUEADO', 'EN_REVISION', 'RESUELTO'],
  BLOQUEADO: ['EN_PROGRESO'],
  EN_REVISION: ['EN_PRUEBAS', 'EN_PROGRESO', 'RESUELTO'],
  EN_PRUEBAS: ['EN_PROGRESO', 'RESUELTO'],
  RESUELTO: ['CERRADO'],
  CERRADO: [],
  RECHAZADO: [],
};

export function canMoveTicket(from: string, to: string): boolean {
  return (TICKET_NEXT[from as TicketEstado] ?? []).includes(to as TicketEstado);
}

/** The PedidoWapsell state the Owner sees for a ticket state (spec §5.4). */
export function pedidoEstadoFor(
  estado: TicketEstado,
): 'ABIERTO' | 'EN_CURSO' | 'RESUELTO' | 'RECHAZADO' {
  switch (estado) {
    case 'EN_PROGRESO':
    case 'BLOQUEADO':
    case 'EN_REVISION':
    case 'EN_PRUEBAS':
      return 'EN_CURSO';
    case 'RESUELTO':
    case 'CERRADO':
      return 'RESUELTO';
    case 'RECHAZADO':
      return 'RECHAZADO';
    default:
      return 'ABIERTO';
  }
}

/** The ticket state for a request that Wapsell moved from the old «Pedidos» endpoint. */
export function ticketEstadoForPedido(estado: string): TicketEstado | null {
  if (estado === 'EN_CURSO') return 'EN_PROGRESO';
  if (estado === 'RESUELTO') return 'RESUELTO';
  if (estado === 'RECHAZADO') return 'RECHAZADO';
  return null;
}
