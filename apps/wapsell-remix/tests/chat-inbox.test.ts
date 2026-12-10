import { describe, expect, it } from 'vitest';
import { filterInbox, inboxTabOf, inboxTime, previewOf, type InboxRow } from '~/utils/chat-inbox';

const row = (over: Partial<InboxRow> & { nombre: string }): InboxRow => ({
  tienda: { nombre: over.nombre, slug: over.nombre.toLowerCase(), marca: null as never },
  ultimo: over.ultimo ?? null,
  noLeidos: over.noLeidos ?? 0,
  pedido: over.pedido ?? null,
});
const rows = [
  row({ nombre: 'Panadería Norte', ultimo: { texto: '¡Listo! Tu pedido ya está', mio: false, tipo: 'TEXT', at: '2026-12-10T10:24:00' }, noLeidos: 2, pedido: { id: 'p', numero: 4587, estado: 'EN_PREPARACION' } }),
  row({ nombre: 'Kiosco Central', ultimo: { texto: 'Perfecto, te lo llevamos hoy.', mio: false, tipo: 'TEXT', at: '2026-12-09T18:00:00' } }),
];

describe('P04-V02 bandeja de chats', () => {
  it('Pedidos muestra solo las tiendas con pedido en curso; No leídos, las que tienen mensajes nuevos', () => {
    expect(filterInbox(rows, 'pedidos', '').map((r) => r.tienda.nombre)).toEqual(['Panadería Norte']);
    expect(filterInbox(rows, 'no-leidos', '').map((r) => r.tienda.nombre)).toEqual(['Panadería Norte']);
    expect(filterInbox(rows, 'todos', '')).toHaveLength(2);
  });
  it('busca por tienda o por el último mensaje, sin importar tildes', () => {
    expect(filterInbox(rows, 'todos', 'panaderia').map((r) => r.tienda.nombre)).toEqual(['Panadería Norte']);
    expect(filterInbox(rows, 'todos', 'llevamos').map((r) => r.tienda.nombre)).toEqual(['Kiosco Central']);
    expect(filterInbox(rows, 'todos', 'zzz')).toEqual([]);
  });
  it('una solapa desconocida cae en Todos', () => {
    expect(inboxTabOf('x')).toBe('todos');
    expect(inboxTabOf('pedidos')).toBe('pedidos');
  });
  it('la vista previa de una foto o de una tienda sin mensajes', () => {
    expect(previewOf(row({ nombre: 'A', ultimo: { texto: '', mio: false, tipo: 'IMAGE', at: '2026-12-10T10:00:00' } }))).toBe('Foto');
    expect(previewOf(row({ nombre: 'B', pedido: { id: 'p', numero: 1, estado: 'RECIBIDO' } }))).toBe('Tenés un pedido en curso');
  });
  it('la hora como en el teléfono: hoy, Ayer, día de la semana o fecha', () => {
    const now = new Date('2026-12-10T12:00:00');
    expect(inboxTime('2026-12-10T10:24:00', now)).toBe('10:24');
    expect(inboxTime('2026-12-09T18:00:00', now)).toBe('Ayer');
    expect(inboxTime('2026-11-20T18:00:00', now)).toBe('20/11');
  });
});
