import {
  PRODUCTS_PAGE,
  PRODUCT_VIEWS,
  productSearchParams,
  searchProducts,
  type OfferInView,
  type ProductSearchNames,
  type ProductSearchRow,
  type ProductView,
} from './product-search';

const DAY = 86_400_000;
const now = 1000 * DAY + 15 * 3_600_000;
const none = new Map<string, string>();
const names: ProductSearchNames = {
  categoria: none,
  subcategoria: none,
  tipo: none,
  subtipo: none,
  proveedor: none,
};
const row = (id: string, changes: Partial<ProductSearchRow> = {}): ProductSearchRow => ({
  id,
  nombre: id,
  codigoInterno: id,
  codigos: [],
  marca: null,
  familiaId: 'f',
  subfamiliaId: 's',
  tipoId: 't',
  subtipoId: 'u',
  unidadBase: 'UNIDAD',
  precio: 100,
  activo: true,
  publicado: false,
  destacado: false,
  suspendido: false,
  porRevisar: false,
  precioARevisar: false,
  tieneCodigoBarras: false,
  fotos: 0,
  disponible: 10,
  stockMinimo: 0,
  atributos: [],
  proveedores: [],
  codigosProveedor: [],
  creado: 0,
  modificado: 0,
  ...changes,
});
const run = (view: ProductView, rows: ProductSearchRow[], query: Record<string, unknown> = {}) =>
  searchProducts(rows, names, productSearchParams(query, view), { view, now, noticeDays: 7 });
const offer = (changes: Partial<OfferInView>): OfferInView => ({
  nombre: 'o',
  estado: 'vigente',
  tipo: 'PORCENTAJE',
  descuentoPorcentaje: 10,
  precioOferta: null,
  ...changes,
});

describe('SSD-SRC-001 stage 2 — the screens of products', () => {
  it('Stock: the low ones are all found, past the first page (A6)', () => {
    const low = Array.from({ length: PRODUCTS_PAGE + 20 }, (_, i) =>
      row(`bajo-${i}`, { disponible: 1, stockMinimo: 5 }),
    );
    const rows = [...Array.from({ length: 80 }, (_, i) => row(`a-${i}`)), ...low];
    const first = run('stock', rows, { stock: 'bajo' });
    expect([first.total, first.paginas, first.pageIds.length]).toEqual([70, 2, 50]);
    expect(first.tarjetasVista['stock:bajo']).toBe(70);
    expect(run('stock', rows, { stock: 'bajo', pagina: '2' }).pageIds).toHaveLength(20);
  });

  it('Stock: by expiry (today is soon, not expired) and by the last inventory', () => {
    const today = 1000 * DAY;
    const rows = [
      row('hoy', { vencimientos: [today] }),
      row('ayer', { vencimientos: [today - DAY, today + 90 * DAY], contado: now - 2 * DAY }),
      row('lejos', { vencimientos: [today + 30 * DAY], contado: now - 60 * DAY }),
      row('sin'),
    ];
    const ids = (query: Record<string, unknown>) => run('stock', rows, query).ids;
    expect(ids({ vencimiento: 'vencido' })).toEqual(['ayer']);
    expect(ids({ vencimiento: 'pronto' })).toEqual(['hoy']);
    expect(ids({ vencimiento: 'despues' }).sort()).toEqual(['ayer', 'lejos']);
    expect(ids({ vencimiento: 'sin-fecha' })).toEqual(['sin']);
    expect(ids({ orden: 'vencimiento' })).toEqual(['ayer', 'hoy', 'lejos', 'sin']);
    expect(ids({ inventario: '30d' })).toEqual(['ayer']);
    expect(ids({ inventario: 'nunca' })).toEqual(['hoy', 'sin']);
    expect(run('stock', rows).tarjetasVista).toMatchObject({
      activos: 4,
      'vencimiento:vencido': 1,
      'vencimiento:pronto': 1,
    });
  });

  it('Etiquetas: by QR and by what was printed', () => {
    const rows = [row('a', { conQr: true, impresa: true }), row('b', { conQr: true }), row('c')];
    expect(run('etiquetas', rows, { qr: 'con', impresa: 'no' }).ids).toEqual(['b']);
    expect(run('etiquetas', rows).tarjetasVista).toMatchObject({ 'qr:con': 2, 'qr:sin': 1 });
  });

  it('Ofertas: one that ended leaves the product without offer', () => {
    const rows = [
      row('a', { ofertas: [offer({}), offer({ estado: 'programada', tipo: 'PRECIO' })] }),
      row('b', { ofertas: [offer({ estado: 'terminada' })] }),
      row('c'),
    ];
    const ids = (query: Record<string, unknown>) => run('ofertas', rows, query).ids;
    expect(ids({ oferta: 'vigente' })).toEqual(['a']);
    expect(ids({ oferta: 'sin' })).toEqual(['b', 'c']);
    expect(ids({ oferta: 'terminada' })).toEqual(['b']);
    expect(ids({ tipo_oferta: 'PRECIO' })).toEqual(['a']);
  });

  it('Precios: by what it earns over the cost', () => {
    const rows = [
      row('perdida', { costo: 120 }),
      row('baja', { costo: 95 }),
      row('media', { costo: 80 }),
      row('alta', { costo: 50, precioARevisar: true }),
      row('sin', { costo: 0 }),
    ];
    const ids = (query: Record<string, unknown>) => run('precios', rows, query).ids;
    expect(ids({ ganancia: 'perdida' })).toEqual(['perdida']);
    expect(ids({ ganancia: 'baja' })).toEqual(['baja', 'perdida']);
    expect(ids({ ganancia: ['media', 'alta'] })).toEqual(['alta', 'media']);
    expect(ids({ costo: 'cambio' })).toEqual(['alta']);
    expect(ids({ costo: 'sin' })).toEqual(['sin']);
    expect(ids({ orden: 'ganancia' })).toEqual(['perdida', 'baja', 'media', 'alta', 'sin']);
  });

  it.each(PRODUCT_VIEWS.filter((v) => v !== 'productos'))(
    '%s: only active products, and no filter of another screen',
    (view) => {
      const rows = [row('a'), row('b', { activo: false })];
      const found = run(view, rows, { estado: 'todos', foto: 'con' });
      expect(found.ids).toEqual(['a']);
      expect(found.opciones).not.toHaveProperty('foto');
      expect(found.tarjetasVista.activos).toBe(1);
    },
  );
});
