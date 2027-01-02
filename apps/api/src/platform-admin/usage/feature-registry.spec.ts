import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS } from '../../auditoria/audit-catalog';
import {
  MODULES,
  NOT_USAGE_ACTIONS,
  SCREEN_PATHS,
  flatSubfunctions,
  includedIn,
} from './feature-registry';

/** PLAN-PLT-USO-002 §6 — every screen and every audited action has its place in the map. */
describe('feature registry', () => {
  const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8');
  const APP_SHELL = readFileSync(
    join(process.cwd(), '..', 'wapsell-remix', 'app', 'components', 'panel', 'AppShell.tsx'),
    'utf8',
  );

  /** The columns of a Prisma model, by name. */
  function columns(model: string): Set<string> | undefined {
    const block = new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, 'm').exec(SCHEMA)?.[1];
    if (!block) return undefined;
    return new Set(
      block
        .split('\n')
        .map((line) => /^\s{2}(\w+)\s+\S/.exec(line)?.[1])
        .filter((x): x is string => Boolean(x)),
    );
  }

  it('has every screen of the panel menu as a función, and no screen twice', () => {
    const menu = [...APP_SHELL.matchAll(/to: (?:base|`\$\{base\}([^`]*)`)/g)].map(
      (m) => m[1] ?? '',
    );
    expect(menu.length).toBeGreaterThan(30);
    const routes = MODULES.flatMap((m) => m.funciones.map((f) => f.ruta));
    expect(new Set(routes).size).toBe(routes.length);
    for (const path of menu) expect(routes).toContain(path);
  });

  it('places every audited action in a subfunción or marks it as not usage', () => {
    const placed = new Set(
      flatSubfunctions().flatMap(({ subfuncion }) =>
        subfuncion.senales.flatMap((s) => (s.tipo === 'auditoria' ? s.acciones : [])),
      ),
    );
    const missing = Object.keys(ACTIONS).filter(
      (a) => !placed.has(a) && !NOT_USAGE_ACTIONS.includes(a),
    );
    expect(missing).toEqual([]);
    for (const a of placed) expect(Object.keys(ACTIONS)).toContain(a);
  });

  it('reads only tables and columns that exist, with the business column', () => {
    for (const { subfuncion } of flatSubfunctions())
      for (const s of subfuncion.senales) {
        if (s.tipo !== 'tabla') continue;
        const cols = columns(s.tabla);
        expect({ tabla: s.tabla, existe: Boolean(cols) }).toEqual({ tabla: s.tabla, existe: true });
        for (const c of ['businessId', s.fecha, s.persona].filter(Boolean) as string[])
          expect({ tabla: s.tabla, columna: c, existe: cols!.has(c) }).toMatchObject({
            existe: true,
          });
        for (const quoted of (s.filtro ?? '').matchAll(/"(\w+)"/g))
          expect({
            tabla: s.tabla,
            columna: quoted[1],
            existe: cols!.has(quoted[1]),
          }).toMatchObject({
            existe: true,
          });
      }
  });

  it('keeps keys unique and filters free of statement separators', () => {
    const keys = flatSubfunctions().map(({ subfuncion }) => subfuncion.clave);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { subfuncion } of flatSubfunctions())
      for (const s of subfuncion.senales)
        if (s.tipo === 'tabla') expect(s.filtro ?? '').not.toMatch(/;|--/);
  });

  it('includes a subfunción from its plan on', () => {
    const encuestas = flatSubfunctions().find((x) => x.subfuncion.clave === 'mensajes.encuestas')!;
    expect(includedIn(encuestas.subfuncion, 'NEGOCIO')).toBe(false);
    expect(includedIn(encuestas.subfuncion, 'CADENA')).toBe(true);
    expect(includedIn(encuestas.subfuncion, 'HOLDING')).toBe(true);
  });

  it('counts each screen at its own path, and the panel tags every one of them', () => {
    for (const { funcion, subfuncion } of flatSubfunctions())
      for (const s of subfuncion.senales)
        if (s.tipo === 'pantalla') expect(s.ruta).toBe(funcion.ruta || '/');
    expect(SCREEN_PATHS.size).toBe(13);
    const routes = join(process.cwd(), '..', 'wapsell-remix', 'app');
    const tagged = new Set(
      ['routes', 'services']
        .flatMap((dir) =>
          readdirSync(join(routes, dir))
            .filter((f) => /\.tsx?$/.test(f))
            .map((f) => readFileSync(join(routes, dir, f), 'utf8')),
        )
        .flatMap((text) => [...text.matchAll(/screenVisit\('([^']*)'\)/g)].map((m) => m[1])),
    );
    expect([...SCREEN_PATHS].filter((path) => !tagged.has(path))).toEqual([]);
  });
});
