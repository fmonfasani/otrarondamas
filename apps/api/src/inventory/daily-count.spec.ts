import { pickDailyCount, type CountCandidate } from './daily-count';

// 2026-12-29 15:00 in Argentina.
const now = new Date('2026-12-29T18:00:00.000Z');
const day = (iso: string) => new Date(`${iso}T15:00:00.000Z`);

const product = (id: string, contadoEn: Date | null, stock = 5): CountCandidate => ({
  productoId: id,
  nombre: `Producto ${id}`,
  codigoInterno: id.toUpperCase(),
  unidadBase: 'UNIDAD',
  contadoEn,
  stock,
});

describe('plan v2 stage H — conteo diario sugerido', () => {
  it('puts first what came in after its last count, newest first, then differences, then the oldest', () => {
    const a = product('a', day('2026-12-01'));
    const b = product('b', null);
    const c = product('c', day('2026-12-10'));
    const d = product('d', null);
    const e = product('e', day('2026-11-01'));
    const picked = pickDailyCount(
      new Map([a, b, c].map((p) => [p.productoId, p])),
      [
        { productoId: 'a', at: day('2026-12-20') },
        { productoId: 'b', at: day('2026-12-27') },
        // Counted after it came in: not new anymore.
        { productoId: 'c', at: day('2026-12-05') },
      ],
      [{ productoId: 'c', at: day('2026-12-10') }],
      [d, e, a],
      now,
    );
    expect(picked.map((p) => [p.productoId, p.razon, p.motivo])).toEqual([
      ['b', 'COMPRA', 'Entró por compra el 27/12'],
      ['a', 'COMPRA', 'Entró por compra el 20/12'],
      ['c', 'DIFERENCIA', 'Tuvo diferencia en el conteo del 10/12'],
      ['d', 'ANTIGUO', 'Nunca se contó'],
      ['e', 'ANTIGUO', 'Se contó hace 58 días'],
    ]);
  });

  it('leaves out what was counted today, a recent difference and what has no stock', () => {
    const today = product('t', day('2026-12-29'));
    const recent = product('r', day('2026-12-26'));
    const empty = product('z', null, 0);
    const picked = pickDailyCount(
      new Map([today, recent].map((p) => [p.productoId, p])),
      [{ productoId: 't', at: day('2026-12-28') }],
      [{ productoId: 'r', at: day('2026-12-26') }],
      [empty, today],
      now,
    );
    expect(picked).toEqual([]);
  });

  it('stops at the limit', () => {
    const many = Array.from({ length: 8 }, (_, i) => product(`p${i}`, null));
    expect(pickDailyCount(new Map(), [], [], many, now)).toHaveLength(5);
    expect(pickDailyCount(new Map(), [], [], many, now, 2)).toHaveLength(2);
  });
});
