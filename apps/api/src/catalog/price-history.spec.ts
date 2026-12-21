import {
  PRICE_HISTORY_LIMIT,
  priceChangesOf,
  priceHistory,
  type PriceHistoryRow,
} from './price-history';

describe('price history of a product (SSD-CAT-001 D-CAT-04)', () => {
  const owner = { id: 'u-owner', nombre: 'Dueña' };
  const seller = { id: 'u-seller', nombre: 'Vendedor' };
  const row = (over: Partial<PriceHistoryRow>): PriceHistoryRow => ({
    id: 'a1',
    fechaHora: new Date('2026-12-20T15:00:00.000Z'),
    accion: 'PRODUCTO_PRECIO_CAMBIADO',
    entidadAfectada: 'Producto',
    usuarioId: owner.id,
    valoresAnteriores: { nombre: 'Yerba', precioMinorista: 150 },
    valoresPosteriores: { nombre: 'Yerba', precioMinorista: 180 },
    motivo: null,
    Usuario: owner,
    ...over,
  });

  describe('priceChangesOf', () => {
    it('lists the price fields that changed, with before and after', () => {
      expect(
        priceChangesOf(
          { nombre: 'Yerba', precioMinorista: 150, precioMayorista: 120 },
          { nombre: 'Yerba', precioMinorista: 180, precioMayorista: 120 },
        ),
      ).toEqual([{ campo: 'precioMinorista', antes: 150, despues: 180 }]);
    });

    it('a creation shows the prices the product started with', () => {
      expect(
        priceChangesOf(null, {
          nombre: 'Yerba',
          costo: '100',
          precioMinorista: '150',
          precioMayorista: null,
          descuentoPorcentaje: null,
        }),
      ).toEqual([
        { campo: 'precioMinorista', antes: null, despues: 150 },
        { campo: 'costo', antes: null, despues: 100 },
      ]);
    });

    it('a cost entry does not count the retail price it records only afterwards', () => {
      expect(
        priceChangesOf(
          { nombre: 'Yerba', costo: 100, costoPromedio: 100, precioSugerido: null },
          {
            nombre: 'Yerba',
            costo: 120,
            costoPromedio: 110,
            precioMinorista: 150,
            precioSugerido: 180,
          },
        ),
      ).toEqual([
        { campo: 'costo', antes: 100, despues: 120 },
        { campo: 'costoPromedio', antes: 100, despues: 110 },
        { campo: 'precioSugerido', antes: null, despues: 180 },
      ]);
    });

    it('an edit without price fields has no price change', () => {
      expect(priceChangesOf({ nombre: 'Yerba' }, { nombre: 'Yerba mate' })).toEqual([]);
      expect(priceChangesOf({ precioMinorista: 150 }, null)).toEqual([]);
    });
  });

  describe('priceHistory', () => {
    it('keeps only the rows with a price change, and names the action', () => {
      const lines = priceHistory(
        [
          row({ id: 'a2' }),
          row({
            id: 'a1',
            accion: 'PRODUCTO_EDITADO',
            valoresAnteriores: { nombre: 'Yerba' },
            valoresPosteriores: { nombre: 'Yerba mate' },
          }),
        ],
        { usuarioId: owner.id, todo: true },
      );
      expect(lines).toEqual([
        {
          id: 'a2',
          fecha: new Date('2026-12-20T15:00:00.000Z'),
          accion: 'PRODUCTO_PRECIO_CAMBIADO',
          nombre: 'Cambió un precio',
          cambios: [{ campo: 'precioMinorista', antes: 150, despues: 180 }],
          motivo: null,
          persona: owner,
        },
      ]);
    });

    it('without the whole audit trail, only the viewer’s own changes carry a name', () => {
      const lines = priceHistory(
        [row({ id: 'a2' }), row({ id: 'a1', usuarioId: seller.id, Usuario: seller })],
        { usuarioId: seller.id, todo: false },
      );
      expect(lines.map((l) => [l.id, l.persona])).toEqual([
        ['a2', null],
        ['a1', seller],
      ]);
    });

    it('a change made by the system has no person', () => {
      const [line] = priceHistory(
        [
          row({
            usuarioId: null,
            Usuario: null,
            accion: 'PRODUCTO_COSTO_CAMBIADO',
            motivo: 'Compra',
          }),
        ],
        { usuarioId: owner.id, todo: true },
      );
      expect(line.persona).toBeNull();
      expect(line.motivo).toBe('Compra');
    });

    it(`goes back ${PRICE_HISTORY_LIMIT} changes at most`, () => {
      const rows = Array.from({ length: PRICE_HISTORY_LIMIT + 5 }, (_, i) => row({ id: `a${i}` }));
      expect(priceHistory(rows, { usuarioId: owner.id, todo: true })).toHaveLength(
        PRICE_HISTORY_LIMIT,
      );
    });
  });
});
