import { describe, expect, it } from 'vitest';
import { estadoOf, nextStates, pedidoFrom } from '~/utils/pedidos-wapsell';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe('«Pedidos a Wapsell» (OR-B4-060 C3)', () => {
  it('checks the Owner form like the API does', () => {
    expect(
      pedidoFrom(form({ tipo: 'X', asunto: 'Cajero sábado', detalle: 'Que solo venda.' })).ok,
    ).toBe(false);
    expect(
      pedidoFrom(form({ tipo: 'ROL_NUEVO', asunto: 'Caj', detalle: 'Que solo venda.' })).ok,
    ).toBe(false);
    expect(
      pedidoFrom(form({ tipo: 'ROL_NUEVO', asunto: 'Cajero sábado', detalle: 'corto' })).ok,
    ).toBe(false);
    expect(
      pedidoFrom(
        form({
          tipo: 'ROL_NUEVO',
          asunto: ' Cajero sábado ',
          detalle: 'Que solo venda y cierre caja.',
        }),
      ),
    ).toEqual({
      ok: true,
      body: {
        tipo: 'ROL_NUEVO',
        asunto: 'Cajero sábado',
        detalle: 'Que solo venda y cierre caja.',
      },
    });
  });

  it('offers Wapsell only forward moves; a closed request has none', () => {
    expect(nextStates('ABIERTO')).toEqual(['EN_CURSO', 'RESUELTO', 'RECHAZADO']);
    expect(nextStates('EN_CURSO')).toEqual(['RESUELTO', 'RECHAZADO']);
    expect(nextStates('RESUELTO')).toEqual([]);
    expect(nextStates('RECHAZADO')).toEqual([]);
  });

  it('names the states for the Owner in plain words', () => {
    expect(estadoOf('ABIERTO').label).toBe('Recibido');
    expect(estadoOf('RECHAZADO').label).toBe('No se pudo hacer');
  });
});
