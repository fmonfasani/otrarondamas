import { describe, expect, it } from 'vitest';
import { inboxPill, inboxTitle } from '~/utils/document-loading';

describe('Plan v2 stage G: «Por revisar»', () => {
  it('a reading without exceptions is ready to confirm; the rest say where they stand', () => {
    expect(inboxPill({ estado: 'POR_REVISAR', excepciones: [] })).toEqual({ label: 'Lista para confirmar', tone: 'success' });
    expect(inboxPill({ estado: 'POR_REVISAR', excepciones: ['Un renglón sin producto.'] }).label).toBe('Por revisar');
    expect(inboxPill({ estado: 'LEYENDO', excepciones: [] }).label).toBe('Leyendo');
    expect(inboxPill({ estado: 'FALLO', excepciones: [] })).toEqual({ label: 'No se pudo leer', tone: 'danger' });
    expect(inboxPill({ estado: 'EN_ESPERA', excepciones: [] }).tone).toBe('warning');
  });

  it('names the document as printed, or says it is not read yet', () => {
    expect(inboxTitle({ resumen: null })).toBe('Documento sin leer');
    const resumen = { proveedor: 'Delinter', tipo: 'FACTURA', letra: 'A', puntoVenta: 8, numero: 475318, total: 1210, renglones: 3 };
    expect(inboxTitle({ resumen })).toBe('Factura A 0008-00475318');
    expect(inboxTitle({ resumen: { ...resumen, tipo: 'REMITO', letra: 'X', puntoVenta: 1, numero: 12 } })).toBe('Remito X 0001-00000012');
  });
});
