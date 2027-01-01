import { describe, expect, it } from 'vitest';
import {
  calculate,
  cannotSave,
  cartCombos,
  comboWhat,
  withProduct,
  withQuantity,
  type DraftPart,
  type StoreCombo,
} from '../app/utils/combos';

/** SSD-CAT-COMBO-001 — the Combos tab's calculator and the store cart's estimate. */
const speed: DraftPart = {
  productoId: 'speed',
  nombre: 'Speed',
  codigo: 'SPD',
  unidadBase: 'UNIDAD',
  precio: '2500.00',
  costo: '1600.00',
  disponible: 10,
  cantidad: 3,
};
const vodka: DraftPart = {
  productoId: 'vodka',
  nombre: 'Vodka',
  codigo: 'VDK',
  unidadBase: 'UNIDAD',
  precio: '5100.00',
  costo: '3300.00',
  disponible: 2,
  cantidad: 1,
};

describe('combo calculator (COMBO-V02)', () => {
  it('works out the percent from a total price', () => {
    const calc = calculate([speed, vodka], 'PRECIO', '10900');
    expect(calc.separado).toBe(1_260_000);
    expect(calc.precio).toBe(1_090_000);
    expect(calc.descuento).toBe(13.5);
    expect(calc.ahorro).toBe(170_000);
    expect(calc.costo).toBe(810_000);
    expect(calc.ganancia).toBe(280_000);
    expect(calc.gananciaPorcentaje).toBe(34.6);
    expect(calc.alcanzan).toBe(2);
  });

  it('works out the price from a percent, like the API', () => {
    expect(calculate([speed, vodka], 'PORCENTAJE', '15').precio).toBe(1_071_000);
    expect(calculate([speed, vodka], 'PORCENTAJE', '95').precio).toBeNull();
  });

  it('takes Argentine numbers and shows no cost to who cannot see it', () => {
    expect(calculate([speed, vodka], 'PRECIO', '10.900,50').precio).toBe(1_090_050);
    const { costo: _a, ...noCost } = speed;
    void _a;
    expect(calculate([noCost, vodka], 'PRECIO', '10900').ganancia).toBeNull();
  });

  it('asks for a name, two units and a price before saving', () => {
    expect(cannotSave('', calculate([speed, vodka], 'PRECIO', '1'))).toBe('Poné un nombre.');
    expect(cannotSave('x', calculate([{ ...vodka }], 'PRECIO', '1'))).toBe('Un combo lleva al menos 2 unidades.');
    expect(cannotSave('x', calculate([speed, vodka], 'PRECIO', ''))).toBe('Poné el precio total o el descuento.');
    expect(cannotSave('x', calculate([speed, vodka], 'PRECIO', '9000'))).toBeNull();
  });

  it('adds a product once and steps its quantity in whole units', () => {
    const { cantidad: _c, ...product } = speed;
    void _c;
    const once = withProduct([], product);
    const twice = withProduct(once, product);
    expect(twice).toHaveLength(1);
    expect(twice[0].cantidad).toBe(2);
    expect(withQuantity(twice, 'speed', 2.6)[0].cantidad).toBe(3);
    expect(withQuantity(twice, 'speed', 0)[0].cantidad).toBe(1);
    expect(comboWhat([{ cantidad: 3, nombre: 'Speed' }, { cantidad: 1, nombre: 'Vodka' }])).toBe('3 × Speed · 1 × Vodka');
  });
});

describe('combos in the store cart (COMBO-V03)', () => {
  const combo: StoreCombo = {
    id: 'c1',
    nombre: 'Speed + vodka',
    descripcion: null,
    precio: '10900.00',
    precioPorSeparado: '12600.00',
    ahorro: '1700.00',
    descuentoPorcentaje: 13.5,
    alcanzan: 2,
    componentes: [
      { productoId: 'speed', nombre: 'Speed', cantidad: 3, precio: '2500.00', foto: null },
      { productoId: 'vodka', nombre: 'Vodka', cantidad: 1, precio: '5100.00', foto: null },
    ],
  };

  it('counts whole combos and what they save', () => {
    const lines = [
      { productoId: 'speed', cantidad: 7, precio: '2500.00' },
      { productoId: 'vodka', cantidad: 2, precio: '5100.00' },
    ];
    expect(cartCombos(lines, [combo])).toEqual([{ id: 'c1', nombre: 'Speed + vodka', veces: 2, ahorro: 340_000 }]);
  });

  it('leaves out packs and combos an offer already beats', () => {
    expect(cartCombos([{ productoId: 'speed', presentacionId: 'x6', cantidad: 3, precio: '2500' }, { productoId: 'vodka', cantidad: 1, precio: '5100' }], [combo])).toEqual([]);
    expect(cartCombos([{ productoId: 'speed', cantidad: 3, precio: '2000' }, { productoId: 'vodka', cantidad: 1, precio: '4500' }], [combo])).toEqual([]);
  });
});
