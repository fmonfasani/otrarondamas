#!/usr/bin/env node
/**
 * Matriz de procesos por módulo (Wapsell).
 *
 * Lee el backlog SSD (43 módulos), el catálogo de procesos (§13), los casos de uso (§14) y las
 * excepciones (§17) de cada SPEC/SSD, más los procesos cargados a mano en config.json para los
 * módulos sin catálogo, y escribe:
 *   - docs/WAPSELL-DOCUMENTATION/10-TRACEABILITY/13-MATRIZ-PROCESOS.json (para las herramientas)
 *   - docs/WAPSELL-DOCUMENTATION/10-TRACEABILITY/13-MATRIZ-PROCESOS-v0.1.md (para leer)
 *
 * También busca en los *.spec.ts de apps/api/src las etiquetas de variante ([UC-CASH-01.V2]) y
 * marca qué variantes ya tienen un test.
 *
 * Uso (desde la raíz del repo): node scripts/process-matrix/build-matrix.mjs [--check]
 * Con --check no escribe nada y sale con código 1 si los archivos generados están desactualizados.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const HERE = 'scripts/process-matrix';
const config = JSON.parse(readFileSync(join(ROOT, HERE, 'config.json'), 'utf8'));
const OUT_DIR = 'docs/WAPSELL-DOCUMENTATION/10-TRACEABILITY';
const OUT_JSON = join(OUT_DIR, '13-MATRIZ-PROCESOS.json');
const OUT_MD = join(OUT_DIR, '13-MATRIZ-PROCESOS-v0.1.md');
const CHECK = process.argv.includes('--check');

/** Etiqueta que un test pone en su título para decir qué variante prueba. */
export const TAG_RE = /\[((?:UC|CU)-[A-Z0-9-]+?-\d+(?:\.(?:V\d+|X\d+))?)\]/g;

/** Variantes transversales: valen para todo proceso que las admita (ver la sección 3 del .md). */
const CROSS_VARIANTS = [
  ['X01', 'permiso', 'Sin sesión → 401'],
  ['X02', 'permiso', 'Sin el permiso canónico o el rol que pide el endpoint → 403'],
  ['X03', 'permiso', 'Persona con legajo pendiente o bloqueado (D-ORG-08) → 403'],
  ['X04', 'aislamiento', 'Recurso de otro negocio → 404, nunca sus datos'],
  ['X05', 'idempotencia', 'Reintento con la misma clave → el mismo resultado, sin duplicar'],
  [
    'X06',
    'concurrencia',
    'Dos operaciones a la vez sobre lo mismo → una gana, la otra recibe 400/409 y relee',
  ],
];

/** Orden estable de textos (nombres de archivo, etiquetas). */
const byText = (a, b) => a.localeCompare(b);

// ---------- lectura de markdown ----------

function splitRow(line) {
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '`') inCode = !inCode;
    if (ch === '\\' && line[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells.slice(1, -1);
}

/** Las líneas de la sección "## N." hasta la próxima sección de nivel 2. */
function section(md, num) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^## ${num}\\.`).test(l));
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return end < 0 ? rest : rest.slice(0, end);
}

function tables(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    if (/^\s*\|/.test(lines[i]) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const header = splitRow(lines[i]);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      out.push({ header, rows });
    } else i++;
  }
  return out;
}

const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const col = (header, ...names) => {
  const h = header.map(norm);
  for (const n of names) {
    const idx = h.findIndex((x) => x === norm(n) || x.startsWith(norm(n)));
    if (idx >= 0) return idx;
  }
  return -1;
};
const cell = (row, idx) => (idx >= 0 ? (row[idx] ?? '').trim() : '');
const isDash = (s) => !s || /^[—–-]+$/.test(s.trim());
const looksLikeId = (s) => /^[A-Z]{1,5}-?[A-Z0-9]*-?[A-Z]*-?\d/.test(s.replace(/\*/g, ''));

// ---------- procesos, casos y variantes ----------

function parseProcesses(md, code) {
  const out = [];
  let n = 0;
  for (const t of tables(section(md, 13))) {
    const h = t.header;
    const first = norm(h[0]);
    if (!['id', 'proceso', '#'].includes(first)) continue;
    const idIsProceso = first === 'proceso';
    const nameCol = idIsProceso ? col(h, 'Subprocesos') : col(h, 'Proceso', 'Nombre', 'Subproceso');
    const detailCol = idIsProceso ? -1 : col(h, 'Subprocesos', 'Disparador', 'Inicio');
    const actorCol = col(h, 'Actor');
    const statusCol = col(h, 'Estado', 'AS-IS', 'Tipo');
    const bpmnCol = col(h, 'BPMN');
    const resultCol = col(h, 'Resultado', 'Fin');
    for (const r of t.rows) {
      let id = cell(r, 0).replace(/\*/g, '');
      let name = cell(r, nameCol);
      if (!looksLikeId(id)) {
        n++;
        name = name ? `${id}: ${name}` : id;
        id = `P-${code}-X${n}`;
      }
      out.push({
        id,
        name,
        detail: [cell(r, detailCol), cell(r, resultCol) && `→ ${cell(r, resultCol)}`]
          .filter(Boolean)
          .join(' '),
        actor: cell(r, actorCol),
        status: cell(r, statusCol),
        bpmn: cell(r, bpmnCol),
      });
    }
  }
  return out;
}

function splitAlternatives(text) {
  if (isDash(text)) return [];
  return text
    .split(/;\s+|\s+·\s+(?=[A-ZÁÉÍÓÚÑ«])/)
    .map((s) => s.trim().replace(/\.$/, ''))
    .filter((s) => s && !isDash(s));
}

function kindOf(text) {
  const t = norm(text);
  if (/\b40[13]\b|sin permiso|no autoriz|otro rol|bloquead|auto-autoriz/.test(t)) return 'permiso';
  if (/otro negocio|otra tienda|de otro comercio/.test(t)) return 'aislamiento';
  if (/\b(4\d\d|5\d\d)\b|rechaz|error|invalid|no se puede|falla|vencid|insuficiente/.test(t))
    return 'error';
  if (/misma clave|repetid|reintent|dos veces|idempot/.test(t)) return 'idempotencia';
  if (/carrera|concurren|al mismo tiempo|simultane/.test(t)) return 'concurrencia';
  return 'alternativa';
}

function parseCases(md) {
  const sec = section(md, 14);
  const out = [];
  for (const t of tables(sec)) {
    const h = t.header;
    if (norm(h[0]) !== 'id') continue;
    const nameCol = col(h, 'Caso de uso', 'Caso', 'Escenario');
    const mainCol = col(
      h,
      'Escenario principal',
      'Camino feliz',
      'Principal',
      'Resultado esperado',
      'Resultado',
      'Post',
      'Escenario de las muestras',
    );
    const altCol = col(h, 'Escenarios alternativos', 'Alternativ', 'Excepciones');
    const procCol = col(h, 'Proceso');
    const statusCol = col(h, 'Estado');
    const preCol = col(h, 'Pre');
    for (const r of t.rows) {
      const id = cell(r, 0).replace(/\*/g, '');
      if (!looksLikeId(id)) continue;
      const pre = cell(r, preCol);
      const main = [pre && !isDash(pre) ? `Con ${pre}:` : '', cell(r, mainCol)]
        .filter(Boolean)
        .join(' ');
      out.push({
        id,
        name: cell(r, nameCol),
        process: cell(r, procCol),
        status: cell(r, statusCol),
        main,
        alternatives: splitAlternatives(cell(r, altCol)),
      });
    }
  }
  // SPEC-SAL-001 pone las excepciones clave en un párrafo bajo la tabla.
  const para = sec.find((l) => /^Escenarios de excepci[oó]n/i.test(l));
  const moduleExceptions = para
    ? para
        .replace(/^[^:]*:\s*/, '')
        .split(/\),\s+/)
        .map((s) => s.trim().replace(/\.$/, ''))
        .map((s) => (s.includes('(') && !s.endsWith(')') ? `${s})` : s))
    : [];
  return { cases: out, moduleExceptions };
}

function parseErrors(md, code) {
  const out = [];
  let n = 0;
  for (const t of tables(section(md, 17))) {
    const h = t.header;
    // «Código» es el HTTP en SSD-CAT-FOTO-001 (en CASH, «Código propuesto» viene después de HTTP).
    const httpCol = col(h, 'HTTP', 'Código');
    const isCaseTable = col(h, 'Validación') >= 0 && col(h, 'Respuesta') >= 0;
    const firstIsId = norm(h[0]) === 'id';
    const isValidation = firstIsId && t.rows.some((r) => cell(r, 0).startsWith('VAL-'));
    if (httpCol < 0 && !isValidation && !isCaseTable) continue;
    const whenCol = col(h, 'Situación', 'Cuándo', 'Cuando', 'Campo', 'Condición', 'Caso', 'Regla');
    const msgCol = col(h, 'Mensaje actual', 'Mensaje', 'Código propuesto', 'Error', 'Respuesta');
    const recCol = col(h, 'Recuperación');
    for (const r of t.rows) {
      const raw = firstIsId ? cell(r, 0) : '';
      const id = looksLikeId(raw) ? raw : `ERR-${code}-${String(++n).padStart(2, '0')}`;
      out.push({
        id,
        kind: id.startsWith('VAL-') || isCaseTable ? 'validación' : 'error',
        http: cell(r, httpCol),
        when: cell(r, whenCol) || cell(r, firstIsId ? 1 : 0),
        message: cell(r, msgCol),
        recovery: cell(r, recCol),
      });
    }
  }
  return out;
}

function withVariants(c) {
  const variants = [{ id: `${c.id}.V0`, kind: 'principal', text: c.main || c.name }];
  c.alternatives.forEach((a, i) =>
    variants.push({ id: `${c.id}.V${i + 1}`, kind: kindOf(a), text: a }),
  );
  return { ...c, variants };
}

/** Une "P01" (columna Proceso del caso) con "CASH-P01" del catálogo. */
function linkProcess(c, processes) {
  if (!c.process) return c;
  const ids = c.process.split(/[,·]\s*/).map((s) => s.trim().split(' ')[0]);
  const found = ids
    .map((p) => processes.find((x) => x.id === p || x.id.endsWith(`-${p}`) || x.id.startsWith(p)))
    .filter(Boolean)
    .map((x) => x.id);
  return { ...c, process: found.length ? found.join(', ') : c.process };
}

// ---------- backlog y código ----------

function backlogRows() {
  const md = readFileSync(join(ROOT, config.backlog), 'utf8');
  const rows = {};
  for (const t of tables(md.split('\n'))) {
    if (norm(t.header[0]) !== '#' || col(t.header, 'Módulo') < 0) continue;
    const h = t.header;
    for (const r of t.rows) {
      rows[cell(r, 0)] = {
        name: cell(r, col(h, 'Módulo')),
        document: cell(r, col(h, 'Documento')),
        surface: cell(r, col(h, 'Se usa en')),
        level: cell(r, col(h, 'Nivel SSD')),
        decisions: cell(r, col(h, 'Decisiones')),
        implementation: cell(r, col(h, 'Implementación')),
        priority: cell(r, col(h, 'Prioridad')).replace(/\*/g, ''),
      };
    }
  }
  return rows;
}

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules') continue;
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

function apiInfo(folders) {
  const src = join(ROOT, config.apiSrc);
  return folders.map((f) => {
    const files = walk(join(src, f));
    return {
      folder: `${config.apiSrc}/${f}`,
      exists: existsSync(join(src, f)),
      unitSpecs: files.filter((p) => p.endsWith('.spec.ts')).length,
    };
  });
}

/** Etiquetas [UC-…] que ya aparecen en los tests unitarios de la API. */
function taggedTests() {
  const tags = new Map();
  for (const p of walk(join(ROOT, config.apiSrc))) {
    if (!p.endsWith('.spec.ts')) continue;
    const text = readFileSync(p, 'utf8');
    for (const m of text.matchAll(TAG_RE)) {
      const list = tags.get(m[1]) ?? new Set();
      list.add(relative(ROOT, p));
      tags.set(m[1], list);
    }
  }
  return tags;
}

// ---------- armado ----------

function build() {
  const backlog = backlogRows();
  const tags = taggedTests();
  const modules = [];
  for (const [mid, mcfg] of Object.entries(config.modules)) {
    const meta = backlog[mid] ?? {};
    let processes = [];
    let cases = [];
    let errors = [];
    let moduleExceptions = [];
    const sources = [];
    for (const file of mcfg.specs) {
      const path = join(config.specDir, file);
      const md = readFileSync(join(ROOT, path), 'utf8');
      const code = file
        .split('_')[0]
        .replace(/^(SPEC|SSD)-/, '')
        .replace(/-\d{3}$/, '');
      const ps = parseProcesses(md, code);
      const cs = parseCases(md);
      processes.push(...ps);
      cases.push(...cs.cases.map((c) => linkProcess(c, ps)));
      moduleExceptions.push(
        ...cs.moduleExceptions.map((text, i) => ({
          id: `EXC14-${code}-${String(i + 1).padStart(2, '0')}`,
          kind: 'error',
          http: (text.match(/\b(\d{3})\b/) ?? [])[1] ?? '',
          when: text,
          message: '',
          recovery: '',
        })),
      );
      errors.push(...parseErrors(md, code));
      sources.push(path);
    }
    const manual = config.manual[mid];
    if (manual) {
      processes.push(...manual.processes);
      cases.push(...manual.cases.map((c) => ({ status: '', ...c })));
      sources.push(manual.source);
    }
    cases = cases.map(withVariants).map((c) => ({
      ...c,
      variants: c.variants.map((v) => ({ ...v, tests: [...(tags.get(v.id) ?? [])].sort(byText) })),
      // [UC-CASH-08] sin variante: el test prueba algo del caso que el SPEC no lista.
      extraTests: [...(tags.get(c.id) ?? [])].sort(byText),
      crossTests: Object.fromEntries(
        CROSS_VARIANTS.map(([x]) => [x, [...(tags.get(`${c.id}.${x}`) ?? [])].sort(byText)]).filter(
          ([, t]) => t.length,
        ),
      ),
    }));
    if (processes.length === 0) {
      throw new Error(`${mid} quedó sin procesos: revisá su SPEC o config.manual`);
    }
    modules.push({
      id: mid,
      ...meta,
      sources,
      api: apiInfo(mcfg.api),
      processes,
      cases,
      errors: [...moduleExceptions, ...errors],
    });
  }
  return { version: '0.1', crossVariants: CROSS_VARIANTS, modules };
}

// ---------- salida ----------

const esc = (s) =>
  String(s ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');
const count = (m) => ({
  processes: m.processes.length,
  cases: m.cases.length,
  variants: m.cases.reduce((a, c) => a + c.variants.length, 0),
  errors: m.errors.length,
  tested: m.cases.reduce((a, c) => a + c.variants.filter((v) => v.tests.length).length, 0),
  extra: m.cases.filter((c) => c.extraTests.length || Object.keys(c.crossTests).length).length,
});

function renderMd(matrix) {
  const L = [];
  const totals = matrix.modules.map(count).reduce(
    (a, c) => ({
      processes: a.processes + c.processes,
      cases: a.cases + c.cases,
      variants: a.variants + c.variants,
      errors: a.errors + c.errors,
      tested: a.tested + c.tested,
    }),
    { processes: 0, cases: 0, variants: 0, errors: 0, tested: 0 },
  );
  L.push('# Matriz de procesos por módulo — Wapsell (v0.1)');
  L.push('');
  L.push(
    '**Estado:** DRAFT. Archivo **generado** por `scripts/process-matrix/build-matrix.mjs`: no se edita a mano.',
  );
  L.push(
    'Para cambiarlo se corrige el SPEC/SSD del módulo (§13, §14, §17) o `scripts/process-matrix/config.json`, y se vuelve a generar.',
  );
  L.push('Este documento no aprueba nada: refleja lo que dicen los SPEC y dónde está el código.');
  L.push('');
  L.push('## 1. Cómo se lee');
  L.push('');
  L.push(
    '- **Proceso**: fila del catálogo §13 del SPEC/SSD del módulo. Los módulos o documentos sin catálogo (M13, M36, M38, M41, M42, M43, M44 y la cuenta corriente de M33, SSD-CTA-001) se cargan a mano en `config.json`, citando su fuente; M41 y M42 salen del código porque no tienen SPEC. Un módulo puede sumar varios documentos (M10 suma SSD-INV-QR-001 y SSD-PINV-001; M11 suma SSD-CAT-FOTO-001).',
  );
  L.push(
    '- **Caso**: fila de §14. Cada caso se abre en **variantes**: `.V0` es el escenario principal (camino feliz) y `.V1…Vn` son los alternativos y las excepciones del mismo caso, en el orden del SPEC.',
  );
  L.push(
    '- **Tipo de variante**: `principal`, `alternativa`, `error`, `permiso`, `aislamiento`, `idempotencia`, `concurrencia`. Se infiere del texto: es una ayuda para elegir tests, no una clasificación aprobada.',
  );
  L.push(
    '- **Errores y validaciones**: filas de §17 con código HTTP o de error, `VAL-` o tablas de validación y respuesta (y el párrafo de excepciones de §14 de Ventas, como `EXC14-SAL-NN`). Son variantes de error que el SPEC no ata a un caso: un test las etiqueta con el caso más cercano y las nombra en el título.',
  );
  L.push(
    '- **Test**: archivo `*.spec.ts` que tiene la etiqueta de esa variante en el título (ver §4).',
  );
  L.push(
    '- **Estado** de procesos y casos: el que pone el SPEC (`EXISTENTE`, `PROPUESTO`, `PENDIENTE`…). Los SPEC lo verificaron contra el código cuando se escribieron; esta matriz no lo vuelve a verificar fila por fila. Las diferencias encontradas al escribir los tests están en §5.',
  );
  L.push('');
  L.push('## 2. Resumen');
  L.push('');
  L.push(
    `**${matrix.modules.length} módulos · ${totals.processes} procesos · ${totals.cases} casos · ${totals.variants} variantes de caso · ${totals.errors} errores y validaciones de §17 · ${totals.tested} variantes con test etiquetado.**`,
  );
  L.push('');
  L.push(
    '| # | Módulo | Prioridad | Nivel SSD | Implementación (backlog) | Código API | Tests unitarios en esas carpetas | Procesos | Casos | Variantes | §17 | Variantes con test |',
  );
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const m of matrix.modules) {
    const c = count(m);
    const api = m.api.length
      ? m.api
          .map(
            (a) =>
              `\`${a.folder.replace(`${config.apiSrc}/`, '')}\`${a.exists ? '' : ' (no existe)'}`,
          )
          .join(', ')
      : '— (sin código)';
    const specs = m.api.reduce((a, x) => a + x.unitSpecs, 0);
    const impl = esc((m.implementation ?? '').split(' (')[0]);
    L.push(
      `| ${m.id} | [${esc(m.name)}](#${m.id.toLowerCase()}) | ${m.priority ?? ''} | ${m.level ?? ''} | ${impl} | ${api} | ${m.api.length ? specs : '—'} | ${c.processes} | ${c.cases} | ${c.variants} | ${c.errors} | ${c.tested} |`,
    );
  }
  L.push('');
  L.push('## 3. Variantes transversales');
  L.push('');
  L.push(
    'Valen para todo proceso que las admita, aunque el SPEC no las repita en cada caso. Se etiquetan con el ID del caso: `[UC-CASH-01.X04]`.',
  );
  L.push('');
  L.push('| ID | Tipo | Variante |');
  L.push('|---|---|---|');
  for (const [id, kind, text] of matrix.crossVariants) L.push(`| ${id} | ${kind} | ${text} |`);
  L.push('');
  L.push('## 4. Cómo un test se ata a una variante');
  L.push('');
  L.push(
    "El título del `describe` o del `it` lleva la etiqueta entre corchetes: `it('[UC-CASH-01.V1] ya hay una apertura → 409', …)`. Un test puede llevar varias. `build-matrix.mjs` las encuentra en el código y `collect-results.mjs` lee el resultado de cada corrida. Detalle y convención de datos de prueba: `apps/api/test/procesos/README.md`.",
  );
  L.push('');
  L.push('## 5. Diferencias entre SPEC y código encontradas al escribir los tests');
  L.push('');
  L.push(
    'Se lee el código como fuente del AS-IS (CLAUDE.md). Ninguna se corrige en este PR: quedan para el SPEC o para una decisión.',
  );
  L.push('');
  for (const d of DIVERGENCES) L.push(`- **${d[0]}**: ${d[1]}`);
  L.push('');
  L.push('## 6. Detalle por módulo');
  for (const m of matrix.modules) {
    L.push('');
    L.push(`### ${m.id}`);
    L.push('');
    L.push(
      `**${esc(m.name)}** · ${esc(m.surface)} · ${m.priority ?? ''} · Fuente: ${m.sources.map((s) => (s.endsWith('.md') ? `\`${s.split('/').pop()}\`` : s)).join(' + ')}`,
    );
    L.push('');
    L.push('| Proceso | Nombre | Detalle | Actor | Estado (SPEC) | BPMN |');
    L.push('|---|---|---|---|---|---|');
    for (const p of m.processes)
      L.push(
        `| ${esc(p.id)} | ${esc(p.name)} | ${esc(p.detail)} | ${esc(p.actor)} | ${esc(p.status)} | ${esc(p.bpmn)} |`,
      );
    if (m.cases.length) {
      L.push('');
      L.push('| Variante | Caso | Proceso | Tipo | Escenario | Test |');
      L.push('|---|---|---|---|---|---|');
      for (const c of m.cases) {
        for (const v of c.variants) {
          const tests = v.tests.map((t) => `\`${t.split('/').pop()}\``).join(', ') || '—';
          L.push(
            `| ${v.id} | ${v.kind === 'principal' ? esc(c.name) : ''} | ${v.kind === 'principal' ? esc(c.process) : ''} | ${v.kind} | ${esc(v.text)} | ${tests} |`,
          );
        }
        if (c.extraTests.length) {
          L.push(
            `| ${c.id} | | | fuera del SPEC | Reglas del caso que §14 no lista (ver el título de cada test) | ${c.extraTests.map((t) => `\`${t.split('/').pop()}\``).join(', ')} |`,
          );
        }
        const cross = Object.entries(c.crossTests);
        if (cross.length) {
          L.push(
            `| ${c.id}.X* | | | transversal | ${cross.map(([x]) => x).join(', ')} | ${[...new Set(cross.flatMap(([, t]) => t))].map((t) => `\`${t.split('/').pop()}\``).join(', ')} |`,
          );
        }
      }
    }
    if (m.errors.length) {
      L.push('');
      L.push('<details><summary>Errores y validaciones de §17 (' + m.errors.length + ')</summary>');
      L.push('');
      L.push('| ID | Tipo | HTTP / código | Cuándo | Mensaje / respuesta | Recuperación |');
      L.push('|---|---|---|---|---|---|');
      for (const e of m.errors)
        L.push(
          `| ${esc(e.id)} | ${e.kind} | ${esc(e.http)} | ${esc(e.when)} | ${esc(e.message)} | ${esc(e.recovery)} |`,
        );
      L.push('');
      L.push('</details>');
    }
  }
  L.push('');
  return L.join('\n');
}

/** Curadas a mano al escribir los tests de este PR (código = AS-IS). */
const DIVERGENCES = [
  [
    'UC-CASH-01 / VAL-CASH-01',
    'el SPEC dice «monto inicial > 0»; el código acepta $0 (`OpenCashRegisterDto`: `@Min(0)`, D-CASH-06). Gana el código y la decisión D-CASH-06; el SPEC §14 y §17 quedaron viejos.',
  ],
  [
    'VAL-CASH-05',
    'el SPEC la marca `PROPUESTO`; el código ya la aplica (`cash-register.service.ts`, `REASON_REQUIRED_TYPES`: Gasto, Egreso y Retiro piden al menos 3 caracteres).',
  ],
  [
    'UC-CASH-08',
    'el SPEC lista dos rechazos del cierre (sin arqueo, diferencia sin autorizar); el código tiene un tercero: la diferencia del último arqueo fue rechazada → 400 «hay que volver a contar antes de cerrar». Y un arqueo sin relevo sobre el umbral cierra sin autorización (D-CASH-22).',
  ],
  [
    'UC-CASH-05',
    'el SPEC dice «entrante de otro negocio → 404»; el código responde 404 «Usuario entrante no encontrado» porque el cliente con alcance de negocio no lo encuentra. Coincide, pero además exige el PIN del entrante (D-CASH-05), que §14 no menciona.',
  ],
  [
    'CASH-P12',
    'el catálogo §13 de SPEC-CASH-001 sigue diciendo `PENDIENTE` (D-CASH-09), pero su §5 ya lo da por EXISTENTE desde OR-B4-081, y el código lo hace (`cuenta-corriente.service.ts` registra `DeudaCobro` en la caja). El SPEC se contradice: §13 quedó viejo.',
  ],
  [
    'M42 Ofertas',
    'no tiene SPEC (D-OFL-07 A). Sus procesos salen del código (`offers.controller.ts`); la regla de crear vive en el controlador, no en un servicio.',
  ],
  [
    'M39 Alta rápida',
    'el backlog dice `NOT_STARTED`, pero existe `apps/api/test/integration/p60-alta-rapida-sugerencia-codigo.integration-spec.ts` (el propio backlog lo marca «a verificar»). No se revisó qué parte cubre.',
  ],
];

const matrix = build();
const json = JSON.stringify(matrix, null, 2) + '\n';
const md = renderMd(matrix);

if (CHECK) {
  const same = (p, s) => existsSync(join(ROOT, p)) && readFileSync(join(ROOT, p), 'utf8') === s;
  if (!same(OUT_JSON, json) || !same(OUT_MD, md)) {
    console.error(
      'La matriz de procesos está desactualizada: corré node scripts/process-matrix/build-matrix.mjs',
    );
    process.exit(1);
  }
  console.log('Matriz de procesos al día.');
} else {
  writeFileSync(join(ROOT, OUT_JSON), json);
  writeFileSync(join(ROOT, OUT_MD), md);
  const t = matrix.modules.map(count).reduce((a, c) => {
    for (const k of Object.keys(c)) a[k] = (a[k] ?? 0) + c[k];
    return a;
  }, {});
  console.log(
    `${matrix.modules.length} módulos, ${t.processes} procesos, ${t.cases} casos, ${t.variants} variantes, ${t.errors} de §17, ${t.tested} con test.`,
  );
}
