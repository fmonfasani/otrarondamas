import { Prisma } from '@prisma/client';
import {
  assertStep,
  samePersonProblem,
  settleDifference,
  settleReception,
} from './stock-transfer-rules';

const lot = (
  id: string,
  cantidad: number,
  rest: Partial<Record<'recibido' | 'daniado' | 'faltante', number>> = {},
) => ({
  id,
  cantidad: new Prisma.Decimal(cantidad),
  cantidadRecibida: new Prisma.Decimal(rest.recibido ?? 0),
  cantidadDaniada: new Prisma.Decimal(rest.daniado ?? 0),
  cantidadFaltante: new Prisma.Decimal(rest.faltante ?? 0),
});

describe('what arrives of a transfer (BR-SUC-034)', () => {
  it('everything received ends it', () => {
    const result = settleReception([lot('a', 10)], [{ loteId: 'a', recibido: 10 }]);
    expect(result).toMatchObject({ estado: 'RECIBIDA', hasDifference: false });
  });

  it('100 sent, 95 received and 5 missing leave a difference', () => {
    const result = settleReception([lot('a', 100)], [{ loteId: 'a', recibido: 95, faltante: 5 }]);
    expect(result).toMatchObject({ estado: 'CON_DIFERENCIA', hasDifference: true });
  });

  it('what nobody named is still on the way', () => {
    const lots = [lot('a', 10), lot('b', 5)];
    expect(settleReception(lots, [{ loteId: 'a', recibido: 10 }]).estado).toBe('RECIBIDA_PARCIAL');
    // The rest comes well, but an earlier part came damaged: the difference stays to be solved.
    const later = [lot('a', 10, { recibido: 8, daniado: 2 }), lot('b', 5)];
    const end = settleReception(later, [{ loteId: 'b', recibido: 5 }]);
    expect(end).toMatchObject({ estado: 'CON_DIFERENCIA', hasDifference: false });
  });

  it('never more than what is on the way, nor nothing, nor a lot of another transfer', () => {
    const lots = [lot('a', 100, { recibido: 60 })];
    const receive = (entry: { loteId: string; recibido: number; faltante?: number }) => () =>
      settleReception(lots, [entry]);
    expect(receive({ loteId: 'a', recibido: 41 })).toThrow(/Faltaba llegar 40/);
    expect(receive({ loteId: 'a', recibido: 40, faltante: 1 })).toThrow(/Faltaba llegar 40/);
    expect(receive({ loteId: 'a', recibido: 0 })).toThrow(/Anotá cuánto llegó/);
    expect(receive({ loteId: 'z', recibido: 1 })).toThrow(/no es de esta transferencia/);
  });

  it('adds grams without losing any', () => {
    const lots = [lot('a', 0.3, { recibido: 0.1 })];
    expect(settleReception(lots, [{ loteId: 'a', recibido: 0.2 }]).estado).toBe('RECIBIDA');
  });
});

describe('how a difference ends (BR-SUC-038)', () => {
  const lots = [lot('a', 100, { recibido: 92, daniado: 3, faltante: 5 })];

  it('every unit ends somewhere', () => {
    expect(
      settleDifference(lots, [{ loteId: 'a', perdido: 4, aparecido: 2, devuelto: 2 }]),
    ).toEqual([
      {
        lotId: 'a',
        perdido: new Prisma.Decimal(4),
        aparecido: new Prisma.Decimal(2),
        devuelto: new Prisma.Decimal(2),
      },
    ]);
    expect(() => settleDifference(lots, [{ loteId: 'a', perdido: 7 }])).toThrow(/es de 8/);
    expect(() => settleDifference(lots, [])).toThrow(/es de 8/);
  });

  it('what came damaged does not turn up as good', () => {
    expect(() => settleDifference(lots, [{ loteId: 'a', perdido: 2, aparecido: 6 }])).toThrow(
      /dañado/,
    );
  });
});

describe('who takes each step (D-SUC-09 A)', () => {
  const people = { solicitadaPorId: 'pide', despachadaPorId: 'manda', receivers: ['recibe'] };
  const as = (usuarioId: string, isOwner = false) => ({ usuarioId, isOwner });

  it('nobody approves, receives or solves their own part, except the Owner', () => {
    expect(samePersonProblem('aprobar', people, as('pide'))).toMatch(/otra persona/);
    expect(samePersonProblem('recibir', people, as('manda'))).toMatch(/otra persona/);
    expect(samePersonProblem('resolver', people, as('manda'))).toMatch(/otra persona/);
    expect(samePersonProblem('resolver', people, as('recibe'))).toMatch(/otra persona/);
    for (const step of ['aprobar', 'recibir', 'resolver'] as const) {
      expect(samePersonProblem(step, people, as('otra'))).toBeNull();
      expect(samePersonProblem(step, people, as('manda', true))).toBeNull();
      expect(samePersonProblem(step, people, as('pide', true))).toBeNull();
    }
  });
});

describe('when each step happens', () => {
  it('only from where it belongs, and only over the version that was read', () => {
    const transfer = { estado: 'EN_TRANSITO' as const, version: 4 };
    expect(() => assertStep('recibir', transfer, 4)).not.toThrow();
    expect(() => assertStep('recibir', transfer, 3)).toThrow(/cambió mientras/);
    expect(() => assertStep('despachar', transfer, 4)).toThrow(/ya está en camino/);
    expect(() => assertStep('cancelar', transfer, 4)).toThrow(/ya está en camino/);
  });
});
