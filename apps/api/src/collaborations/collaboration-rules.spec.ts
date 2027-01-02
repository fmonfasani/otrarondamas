import {
  common,
  addDays,
  assertEvidence,
  assertTerms,
  assertTurn,
  assertWindow,
  measured,
  overlaps,
} from './collaboration-rules';
import { codeFromAlias } from '../attribution/attribution-ensure-code';

/** SSD-COL-001 §34 — the rules that need no database. */
const codeOf = (run: () => unknown) => {
  try {
    run();
    return 'OK';
  } catch (error) {
    return (error as { response: { code: string } }).response.code;
  }
};
const january = { desde: '2027-01-05', hasta: '2027-01-31' };

describe('collaboration rules', () => {
  it('a campaign lasts up to 180 days, both included', () => {
    const last = addDays('2027-01-01', 179);
    expect(codeOf(() => assertWindow({ desde: '2027-01-01', hasta: last }))).toBe('OK');
    expect(codeOf(() => assertWindow({ desde: '2027-01-01', hasta: addDays(last, 1) }))).toBe(
      'CAMPANA_MUY_LARGA',
    );
    expect(codeOf(() => assertWindow({ desde: '2027-01-02', hasta: '2027-01-01' }))).toBe(
      'FECHAS_INVALIDAS',
    );
    expect(codeOf(() => assertWindow({ desde: '2027-02-01', hasta: '2027-02-31' }))).toBe(
      'FECHA_INVALIDA',
    );
  });

  it.each([
    [{ honorarioTipo: 'FIJO', honorarioMonto: '15000.00' }, 'OK'],
    [{ honorarioTipo: 'FIJO' }, 'HONORARIO_INVALIDO'],
    [{ honorarioTipo: 'POR_VENTA', honorarioPorcentaje: '10' }, 'OK'],
    [{ honorarioTipo: 'POR_VENTA', honorarioPorcentaje: '100.01' }, 'HONORARIO_INVALIDO'],
    [{ honorarioTipo: 'MIXTO', honorarioMonto: '0', honorarioPorcentaje: '5' }, 'OK'],
    [{ honorarioTipo: 'MIXTO', honorarioMonto: '1' }, 'HONORARIO_INVALIDO'],
    [{ honorarioTipo: 'A_CONVENIR' }, 'OK'],
    [{ honorarioTipo: 'A_CONVENIR', honorarioMonto: '1' }, 'HONORARIO_INVALIDO'],
  ] as const)('the fee %j is %s', (fee, expected) => {
    expect(codeOf(() => assertTerms({ ...january, ...fee }, january, []))).toBe(expected);
  });

  it('the terms stay inside the campaign and the deadlines inside the terms', () => {
    const terms = { ...january, honorarioTipo: 'A_CONVENIR' } as const;
    const short = { desde: '2027-01-06', hasta: '2027-01-31' };
    expect(codeOf(() => assertTerms(terms, short, []))).toBe('FUERA_DE_CAMPANA');
    expect(codeOf(() => assertTerms(terms, january, ['2027-01-05', '2027-01-31']))).toBe('OK');
    expect(codeOf(() => assertTerms(terms, january, ['2027-02-01']))).toBe(
      'ENTREGABLE_FUERA_DE_FECHA',
    );
  });

  it.each([
    ['https://www.instagram.com/p/abc', 'OK'],
    [' https://tiktok.com/@juana/video/1 ', 'OK'],
    ['http://instagram.com/p/abc', 'LINK_INVALIDO'],
    ['javascript:alert(1)//https://', 'LINK_INVALIDO'],
    ['https://user:pass@instagram.com/p', 'LINK_INVALIDO'],
    ['https://localhost/p/abc', 'LINK_INVALIDO'],
    [`https://a.com/${'x'.repeat(500)}`, 'LINK_INVALIDO'],
  ])('the link %s is %s', (url, expected) => {
    expect(codeOf(() => assertEvidence(url))).toBe(expected);
  });

  it('only the party whose turn it is answers, on the version they saw', () => {
    const agreement = { estado: 'PROPUESTO', version: 2, turno: 'COMERCIO' };
    expect(codeOf(() => assertTurn(agreement, 'COMERCIO', 2))).toBe('OK');
    expect(codeOf(() => assertTurn(agreement, 'COMERCIO', 1))).toBe('PROPUESTA_CAMBIO');
    expect(codeOf(() => assertTurn(agreement, 'CREADOR', 2))).toBe('NO_ES_TU_TURNO');
    expect(codeOf(() => assertTurn({ ...agreement, estado: 'ACEPTADO' }, 'COMERCIO', 2))).toBe(
      'ESTADO_INVALIDO',
    );
  });

  it('one cut short keeps its days up to the day it ended', () => {
    const on = (estado: string, cerrado: string) => measured(january, { estado, cerrado });
    expect(on('CUMPLIDO', '2027-01-10')).toEqual(january);
    expect(on('CANCELADO', '2027-01-10')).toEqual({ desde: '2027-01-05', hasta: '2027-01-10' });
    expect(on('INCUMPLIDO', '2027-02-10')).toEqual(january);
    expect(on('CANCELADO', '2027-01-02')).toBeNull();
    expect(on('RECHAZADO', '2027-01-10')).toBeNull();
    expect(overlaps(january, { desde: '2027-01-31', hasta: '2027-02-05' })).toBe(true);
    expect(overlaps(january, { desde: '2027-02-01', hasta: '2027-02-05' })).toBe(false);
    expect(common(january, { desde: '2027-01-20', hasta: '2027-02-05' })).toEqual({
      desde: '2027-01-20',
      hasta: '2027-01-31',
    });
    expect(common(january, { desde: '2027-02-01', hasta: '2027-02-05' })).toBeNull();
  });

  it('makes a code out of any alias', () => {
    expect(codeFromAlias('juana.perez')).toBe('JUANAPEREZ');
    expect(codeFromAlias('juana.perez', 1)).toBe('JUANAPEREZ2');
    expect(codeFromAlias('a_b')).toBe('REDAB');
    expect(codeFromAlias('a'.repeat(30), 1)).toBe(`${'A'.repeat(19)}2`);
  });
});
