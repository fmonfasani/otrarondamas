import { describe, expect, it } from 'vitest';
import { emptyLine, loadBodyFrom, readingCorrections, type DraftHeader, type DraftLine } from '~/utils/document-loading';
import { learnedList, nextStep, readingsLine, standingPill, type SupplierStanding } from '~/utils/supplier-standing';

const read = (key: number, productoId: string, cantidad: string, costo: string): DraftLine => ({
  ...emptyLine(key),
  productoId,
  cantidad,
  costo,
  lectura: { productoId, cantidad, costo },
});

describe('plan v2 stage I — correcciones a la lectura', () => {
  it('is null when nothing was read with AI', () => {
    expect(readingCorrections([{ ...emptyLine(0), productoId: 'p', cantidad: '1', costo: '1' }])).toBeNull();
  });

  it('counts a changed quantity or cost, a swapped product and a line added by hand', () => {
    const lines = [
      read(0, 'a', '6', '100'),
      { ...read(1, 'b', '12', '50'), cantidad: '24' },
      { ...read(2, 'c', '1', '10'), costo: '10,5' },
      { ...read(3, 'd', '1', '10'), productoId: 'e' },
      // An unsure quantity the person filled in counts too.
      { ...read(4, 'f', '', '10'), cantidad: '3' },
      // Choosing a product the AI could not match is learning, not a correction.
      { ...read(5, '', '2', '10'), productoId: 'g' },
      { ...emptyLine(6), productoId: 'h', cantidad: '1', costo: '5' },
      emptyLine(7),
    ];
    expect(readingCorrections(lines)).toBe(5);
    expect(readingCorrections([read(0, 'a', '6', '100'), { ...read(1, 'b', '1,5', '2') , cantidad: '1.5' }])).toBe(0);
  });

  it('sends it with the load', () => {
    const header = {
      proveedorId: 'prov', compraId: '', tipo: 'FACTURA', letra: 'B', numero: '0001-00000001', fecha: '2026-12-20',
      vencimiento: '', importe: '600', cae: '', caeVencimiento: '', impuestosInternos: '', percepciones: '',
      sinAutorizacion: false, preciosSinIva: false, motivo: '', notas: '',
    } as DraftHeader;
    expect(loadBodyFrom(header, [read(0, 'a', '6', '100')], () => false)).toMatchObject({ body: { correccionesLectura: 0 } });
    const byHand = loadBodyFrom(header, [{ ...emptyLine(0), productoId: 'a', cantidad: '6', costo: '100' }], () => false) as { body: object };
    expect(byHand.body).not.toHaveProperty('correccionesLectura');
  });
});

describe('plan v2 stage I — estado del proveedor', () => {
  const base: SupplierStanding = {
    etapa: 'APRENDIENDO', documentos: 4, leidosConIa: 3, sinCorrecciones: 2, seguidasSinCorregir: 1,
    ultimoDocumento: null,
    aprendido: { codigos: 12, descripciones: 1, combos: 0, formato: { cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' } },
  };

  it('says where it stands, what it learned and what is left', () => {
    expect(standingPill(base).label).toBe('Aprendiendo');
    expect(readingsLine(base)).toBe('4 documentos cargados. 2 de 3 leídos con IA entraron sin corregir.');
    expect(learnedList(base)).toEqual(['12 códigos de producto', '1 descripción', 'cantidades como bultos.unidades']);
    expect(nextStep(base)).toBe('Le faltan 2 cargas seguidas sin corregir para entrar solo.');
  });

  it('has no next step once it loads on its own, and a first step before any document', () => {
    expect(nextStep({ ...base, etapa: 'ENTRA_SOLO', seguidasSinCorregir: 3 })).toBeNull();
    expect(standingPill({ etapa: 'ENTRA_SOLO' }).label).toBe('Ya entra solo');
    const none = { ...base, etapa: 'SIN_DOCUMENTOS' as const, documentos: 0, leidosConIa: 0 };
    expect(readingsLine(none)).toContain('Todavía no');
    expect(nextStep(none)).toContain('primera factura');
  });
});
