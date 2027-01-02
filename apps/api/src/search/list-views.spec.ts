import { searchCategories, type CategoryRow } from '../catalog/category-search.service';
import { searchSessions, type SessionSearchRow } from '../inventory/session-search.service';
import { periodStart } from '../auditoria/activity-search.service';

const DAY = 86_400_000;

describe('SSD-SRC-001 stage 2 — Categorías', () => {
  const sub = (nombre: string, productos = 0) => ({ id: nombre, nombre, activo: true, productos });
  const rows: CategoryRow[] = [
    {
      id: 'b',
      nombre: 'Bebidas',
      activo: true,
      productos: 5,
      lugar: 0,
      subcategorias: [sub('General'), sub('Gaseosas', 5)],
    },
    {
      id: 'a',
      nombre: 'Almacén',
      activo: true,
      productos: 9,
      lugar: 1,
      subcategorias: [sub('General', 9)],
    },
    { id: 'v', nombre: 'Viejos', activo: false, productos: 0, lugar: 2, subcategorias: [] },
  ];
  const ids = (query: Record<string, unknown>) =>
    searchCategories(rows, query).filas.map((r) => r.id);

  it('keeps the own order, or goes by name or products', () => {
    expect(ids({})).toEqual(['b', 'a', 'v']);
    expect(ids({ orden: 'nombre' })).toEqual(['a', 'b', 'v']);
    expect(ids({ orden: 'productos' })).toEqual(['a', 'b', 'v']);
  });

  it('finds by the name of a subcategory, and filters', () => {
    expect(ids({ q: 'gaseosa' })).toEqual(['b']);
    expect(ids({ q: 'almacen' })).toEqual(['a']);
    expect(ids({ subcategorias: 'sin' })).toEqual(['a', 'v']);
    expect(ids({ activa: 'no', productos: 'sin' })).toEqual(['v']);
    expect(searchCategories(rows, { activa: 'no' }).tarjetas).toEqual({
      todas: 3,
      activas: 2,
      vacias: 1,
      sinSubcategorias: 2,
    });
  });
});

describe('SSD-SRC-001 stage 2 — Inventarios', () => {
  const now = 100 * DAY;
  const session = (id: string, changes: Partial<SessionSearchRow>): SessionSearchRow => ({
    id,
    estado: 'APROBADA',
    nota: null,
    createdAt: now,
    cerradaAt: null,
    aprobadaAt: null,
    anuladaAt: null,
    ubicacion: 'Local',
    creadaPor: { id: 'u1', nombre: 'Ana' },
    productos: 1,
    conDiferencia: 0,
    categorias: [],
    ...changes,
  });
  const rows = [
    session('viejo', { createdAt: now - 40 * DAY, conDiferencia: 2, categorias: ['beb'] }),
    session('hoy', { estado: 'ABIERTA', conDiferencia: null, nota: 'Góndola de bebidas' }),
    session('ayer', {
      estado: 'CERRADA',
      createdAt: now - DAY,
      creadaPor: { id: 'u2', nombre: 'Beto' },
    }),
  ];
  const search = (query: Record<string, unknown>) =>
    searchSessions(rows, new Map([['beb', 'Bebidas']]), query, now);
  const ids = (query: Record<string, unknown>) => search(query).filas.map((r) => r.id);

  it('goes newest first, and filters by state, person, differences, category and period', () => {
    expect(ids({})).toEqual(['hoy', 'ayer', 'viejo']);
    expect(ids({ orden: 'viejos' })).toEqual(['viejo', 'ayer', 'hoy']);
    expect(ids({ estado: ['ABIERTA', 'CERRADA'] })).toEqual(['hoy', 'ayer']);
    expect(ids({ persona: 'u2' })).toEqual(['ayer']);
    // One still being counted is neither with nor without differences.
    expect(ids({ diferencias: 'sin' })).toEqual(['ayer']);
    expect(ids({ categoria: 'beb' })).toEqual(['viejo']);
    expect(ids({ periodo: '30d' })).toEqual(['hoy', 'ayer']);
    expect(ids({ q: 'bebidas' })).toEqual(['hoy', 'viejo']);
  });

  it('counts the cards over everything, and does not send the categories', () => {
    const found = search({ estado: 'ABIERTA' });
    expect(found.tarjetas).toEqual({ todos: 3, contando: 1, porAprobar: 1, conDiferencias: 1 });
    expect(found.filas[0]).not.toHaveProperty('categorias');
  });
});

describe('SSD-SRC-001 stage 2 — Actividad', () => {
  it('starts the day at midnight in Argentina', () => {
    const at = (iso: string) => periodStart('hoy', Date.parse(iso))?.toISOString();
    expect(at('2027-01-02T02:59:00Z')).toBe('2027-01-01T03:00:00.000Z');
    expect(at('2027-01-02T03:00:00Z')).toBe('2027-01-02T03:00:00.000Z');
    expect(periodStart('7d', Date.parse('2027-01-08T12:00:00Z'))?.toISOString()).toBe(
      '2027-01-02T03:00:00.000Z',
    );
    expect(periodStart('toString')).toBeNull();
  });
});
