import { canMove as canMovePedido } from '../../pedidos-wapsell/pedidos-wapsell.service';
import {
  canMoveTicket,
  pedidoEstadoFor,
  TICKET_ESTADOS,
  TICKET_NEXT,
  ticketEstadoForPedido,
} from './ticket-states';

describe('ticket states (Gestión de Desarrollo §5.3-§5.4)', () => {
  it('closed and rejected tickets go nowhere; resolved ones only close', () => {
    expect(TICKET_NEXT.CERRADO).toEqual([]);
    expect(TICKET_NEXT.RECHAZADO).toEqual([]);
    expect(TICKET_NEXT.RESUELTO).toEqual(['CERRADO']);
  });

  it('every target is a known state', () => {
    for (const targets of Object.values(TICKET_NEXT)) {
      for (const t of targets) expect(TICKET_ESTADOS).toContain(t);
    }
  });

  it("a ticket move never moves its Owner's request backwards", () => {
    for (const from of TICKET_ESTADOS) {
      for (const to of TICKET_NEXT[from]) {
        const a = pedidoEstadoFor(from);
        const b = pedidoEstadoFor(to);
        if (a !== b) expect(canMovePedido(a, b)).toBe(true);
      }
    }
  });

  it('maps the old «Pedidos» answers onto ticket states', () => {
    expect(ticketEstadoForPedido('EN_CURSO')).toBe('EN_PROGRESO');
    expect(ticketEstadoForPedido('RESUELTO')).toBe('RESUELTO');
    expect(ticketEstadoForPedido('RECHAZADO')).toBe('RECHAZADO');
    expect(ticketEstadoForPedido('ABIERTO')).toBeNull();
    expect(canMoveTicket('NUEVO', 'CERRADO')).toBe(false);
  });
});
