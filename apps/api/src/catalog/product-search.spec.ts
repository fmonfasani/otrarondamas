import {
  PRODUCTS_PAGE,
  WITHOUT,
  productSearchParams,
  searchProducts,
  stockLevel,
  type ProductSearchNames,
  type ProductSearchRow,
} from './product-search';
import { hideCost, canSeeCost } from './cost-visibility';

const names: ProductSearchNames = {
  categoria: new Map([
    ['beb', 'Bebidas'],
    ['alm', 'Almacén'],
  ]),
  subcategoria: new Map([
    ['gas', 'Gaseosas'],
    ['cer', 'Cervezas'],
    ['gen', ''],
  ]),
  tipo: new Map([['t', '']]),
  subtipo: new Map([['s', '']]),
  proveedor: new Map([
    ['p1', 'Distribuidora Sur'],
    ['p2', 'Golosinas Norte'],
  ]),
};

let n = 0;
const row = (changes: Partial<ProductSearchRow>): ProductSearchRow => {
  n += 1;
  return {
    id: `id-${n}`,
    nombre: `Producto ${n}`,
    codigoInterno: `ORM-${100 + n}`,
    codigos: [],
    marca: null,
    familiaId: 'alm',
    subfamiliaId: 'gen',
    tipoId: 't',
    subtipoId: 's',
    unidadBase: 'UNIDAD',
    precio: 100,
    activo: true,
    publicado: false,
    destacado: false,
    suspendido: false,
    porRevisar: false,
    precioARevisar: false,
    tieneCodigoBarras: false,
    alicuotaIva: 'IVA_21',
    ivaRevisado: true,
    fotos: 1,
    disponible: 10,
    stockMinimo: 0,
    atributos: [],
    proveedores: [],
    codigosProveedor: [],
    creado: 0,
    modificado: 0,
    ...changes,
  };
};

const coca = row({
  nombre: 'Coca-Cola 2,25 l',
  codigoInterno: 'ORM-108',
  codigos: ['7790895000997'],
  tieneCodigoBarras: true,
  marca: 'Coca-Cola',
  familiaId: 'beb',
  subfamiliaId: 'gas',
  precio: 3600,
  publicado: true,
  proveedores: ['p1'],
  codigosProveedor: ['CC-225'],
  atributos: [{ nombre: 'Envase', valor: 'Botella' }],
});
const zero = row({
  nombre: 'Coca-Cola Zero 1,5 l',
  codigoInterno: 'ORM-109',
  marca: 'COCA COLA',
  familiaId: 'beb',
  subfamiliaId: 'gas',
  precio: 2800,
  disponible: 0,
  proveedores: ['p1'],
});
const beer = row({
  nombre: 'Cerveza Quilmes lata',
  codigoInterno: 'ORM-1080',
  marca: 'Quilmes',
  familiaId: 'beb',
  subfamiliaId: 'cer',
  precio: 1600,
  disponible: 5,
  stockMinimo: 6,
  proveedores: ['p2'],
  atributos: [{ nombre: 'Envase', valor: 'Lata' }],
});
const salt = row({ nombre: 'Sal fina', precio: 700, fotos: 0, publicado: true });
const off = row({ nombre: 'Vino viejo', marca: 'Quilmes', activo: false });
const all = [salt, beer, zero, coca, off];
const run = (query: Record<string, unknown>, rows = all) =>
  searchProducts(rows, names, productSearchParams(query), { now: 100 * 86_400_000 });
const found = (query: Record<string, unknown>, rows = all) => run(query, rows).ids;

describe('SSD-SRC-001 — the search of products', () => {
  it('finds by name with slips, by brand, category, supplier, attribute and any code', () => {
    expect(found({ q: 'koka' })).toEqual([coca.id, zero.id]);
    expect(found({ q: 'cocacola zero' })).toEqual([zero.id]);
    expect(found({ q: 'quilmez' })).toEqual([beer.id]);
    expect(found({ q: 'gaseosas' }).sort()).toEqual([coca.id, zero.id].sort());
    expect(found({ q: 'distribuidora sur' }).sort()).toEqual([coca.id, zero.id].sort());
    expect(found({ q: 'botella' })).toEqual([coca.id]);
    expect(found({ q: '7790895000997' })).toEqual([coca.id]);
    expect(found({ q: 'CC-225' })[0]).toBe(coca.id);
    expect(found({ q: 'zzzz' })).toEqual([]);
  });

  it('puts an exact code first and allows no slips in numbers', () => {
    expect(found({ q: 'ORM-108' })).toEqual([coca.id, beer.id]);
    expect(found({ q: '109' })).toEqual([zero.id]);
    expect(found({ q: '107' })).toEqual([]);
    expect(found({ q: 'orm 109' })).toEqual([zero.id]);
  });

  it('adds the values of one filter and combines different filters (BR-SRC-002)', () => {
    expect(found({ marca: ['coca cola', 'quilmes'] }).sort()).toEqual(
      [coca.id, zero.id, beer.id].sort(),
    );
    expect(found({ marca: ['coca cola', 'quilmes'], stock: 'sin' })).toEqual([zero.id]);
    expect(found({ marca: WITHOUT })).toEqual([salt.id]);
    expect(found({ atributo: 'envase:lata' })).toEqual([beer.id]);
    expect(found({ precio_min: '1600', precio_max: '2800' })).toEqual([beer.id, zero.id]);
  });

  it('counts what each option would leave with the other filters on (BR-SRC-003, 004)', () => {
    const { opciones, total } = run({ marca: 'quilmes', categoria: 'beb' });
    expect(total).toBe(1);
    const count = (list: typeof opciones.marca) =>
      Object.fromEntries(list.map((o) => [o.etiqueta, o.cantidad]));
    expect(count(opciones.marca)).toEqual({ 'COCA COLA': 2, Quilmes: 1, 'Sin marca': 0 });
    expect(count(opciones.stock)).toEqual({ 'Sin stock': 0, 'Bajo mínimo': 1, 'Con stock': 0 });
    expect(count(opciones.categoria)).toEqual({ Bebidas: 1, Almacén: 0 });
  });

  it('filters before cutting the page: more than 50 with a filter are all counted (A5)', () => {
    const many = Array.from({ length: 130 }, (_, i) =>
      row({ nombre: `Galletita ${i}`, disponible: i >= 60 ? 0 : 5 }),
    );
    const first = run({ q: 'galletita', stock: 'sin' }, many);
    expect(first).toMatchObject({ total: 70, paginas: 2, pagina: 1 });
    expect(first.pageIds).toHaveLength(PRODUCTS_PAGE);
    expect(run({ q: 'galletita', stock: 'sin', pagina: '2' }, many).pageIds).toHaveLength(20);
    expect(run({ pagina: '99' }, many).pagina).toBe(3);
  });

  it('keeps the cards on the whole Business and shows active products unless asked', () => {
    expect(run({ q: 'koka' }).tarjetas).toEqual({
      activos: 4,
      enTienda: 2,
      sinPublicar: 2,
      sinFoto: 1,
      faltaFoto: 1,
      precioARevisar: 0,
      ivaSinRevisar: 0,
    });
    expect(found({})).not.toContain(off.id);
    expect(found({ estado: 'inactivos' })).toEqual([off.id]);
    expect(found({ estado: 'todos' })).toHaveLength(5);
    expect(found({ tienda: 'falta-foto' })).toEqual([salt.id]);
  });

  it('separates what is at zero from what is under its minimum', () => {
    expect(stockLevel({ disponible: 0, stockMinimo: 5 })).toBe('sin');
    expect(stockLevel({ disponible: 5, stockMinimo: 5 })).toBe('bajo');
    expect(stockLevel({ disponible: 1, stockMinimo: 0 })).toBe('con');
  });

  it('suggests the filters that look like what is typed', () => {
    expect(run({ q: 'koka' }).sugerencias).toMatchObject([{ filtro: 'marca', valor: 'coca cola' }]);
    expect(run({ q: 'gase' }).sugerencias).toMatchObject([
      { filtro: 'subcategoria', valor: 'gas' },
    ]);
  });

  it('ignores filters it does not know and wrong values', () => {
    expect(
      productSearchParams({
        estado: 'x',
        stock: 'nada',
        precio_min: '-3',
        alta: 'constructor',
        orden: 'DROP',
        pagina: '-1',
        otro: '1',
        q: { a: 1 },
      }),
    ).toEqual({
      q: '',
      lists: {},
      estado: 'activos',
      precioARevisar: false,
      precioMin: null,
      precioMax: null,
      alta: null,
      modificado: null,
      orden: 'nombre',
      pagina: 1,
    });
  });
});

describe('SSD-SRC-001 D-SRC-05 A — who sees the cost', () => {
  it('hides the cost fields from the Vendedor only', () => {
    const sees = (role: string) => canSeeCost({ role, storedPermissions: null });
    expect(['OWNER', 'ADMIN', 'GESTOR_DE_STOCK'].every(sees)).toBe(true);
    expect(sees('VENDEDOR')).toBe(false);
    const product = { id: '1', costo: 1, costoPromedio: 2, precioSugerido: 3, precioMinorista: 4 };
    expect(hideCost(product, false)).toEqual({ id: '1', precioMinorista: 4 });
    expect(hideCost(product, true)).toBe(product);
  });
});

describe('product search: the IVA rate (D-CAT-01)', () => {
  it('«Sin revisar» finds the rates nobody chose, and each rate finds its products', () => {
    const pending = row({ nombre: 'Yerba 1 kg', ivaRevisado: false });
    const reduced = row({ nombre: 'Pan lactal', alicuotaIva: 'IVA_10_5' });
    const normal = row({ nombre: 'Lavandina 1 l' });
    const rows = [pending, reduced, normal];
    const result = (query: Record<string, unknown>) =>
      searchProducts(rows, names, productSearchParams(query));
    expect(result({ iva: 'sin-revisar' }).ids).toEqual([pending.id]);
    expect(result({ iva: 'IVA_10_5' }).ids).toEqual([reduced.id]);
    // The pending one still has its rate: 21 % until someone reviews it.
    expect(result({ iva: 'IVA_21' }).ids.sort()).toEqual([normal.id, pending.id].sort());
    expect(result({}).tarjetas.ivaSinRevisar).toBe(1);
    const options = Object.fromEntries(
      result({}).opciones.iva.map((o) => [o.etiqueta, o.cantidad]),
    );
    expect(options).toMatchObject({ 'Sin revisar': 1, '21 %': 2, '10,5 %': 1, Exento: 0 });
  });
});
