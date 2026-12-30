#!/usr/bin/env node
/**
 * Junta el resultado de una corrida de tests con la matriz de procesos.
 *
 * Lee el JSON que deja Jest (--json --outputFile=…) y la matriz generada por build-matrix.mjs, y
 * escribe un informe por corrida: qué variantes se probaron, cuáles pasaron, cuáles fallaron y qué
 * etiquetas no existen en la matriz. Así cada corrida suma un punto de información.
 *
 * Uso (desde la raíz):
 *   node scripts/process-matrix/collect-results.mjs --jest <resultado.json> [--out <carpeta>] [--history <archivo.jsonl>]
 *
 * Escribe <out>/<corrida>.json y <out>/<corrida>.md. Con --history agrega una línea con el resumen.
 * Si existe GITHUB_STEP_SUMMARY, también escribe el resumen ahí. Sale con 1 si algún test etiquetado falló.
 */
import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = process.cwd();
const MATRIX = 'docs/WAPSELL-DOCUMENTATION/10-TRACEABILITY/13-MATRIZ-PROCESOS.json';
const TAG_RE = /\[((?:UC|CU)-[A-Z0-9-]+?-\d+(?:\.(?:V\d+|X\d+))?)\]/g;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const jestFile = arg('jest');
if (!jestFile) {
  console.error('Falta --jest <resultado.json> (jest --json --outputFile=…).');
  process.exit(2);
}
const outDir = arg('out', 'test-results/procesos');
const historyFile = arg('history');
const corrida =
  process.env.TEST_RUN_ID ??
  (process.env.GITHUB_RUN_ID
    ? `gh-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? '1'}`
    : `local-${new Date().toISOString().replace(/[:.]/g, '-')}`);

const matrix = JSON.parse(readFileSync(join(ROOT, MATRIX), 'utf8'));
const jest = JSON.parse(readFileSync(resolve(ROOT, jestFile), 'utf8'));

// Qué módulo y qué caso es cada ID conocido.
const known = new Map();
for (const m of matrix.modules) {
  for (const c of m.cases) {
    known.set(c.id, { module: m.id, case: c.id });
    for (const v of c.variants) known.set(v.id, { module: m.id, case: c.id });
    for (const [x] of matrix.crossVariants) known.set(`${c.id}.${x}`, { module: m.id, case: c.id });
  }
}

const results = [];
for (const suite of jest.testResults ?? []) {
  const file = relative(ROOT, suite.name ?? suite.testFilePath ?? '');
  for (const a of suite.assertionResults ?? []) {
    const name = a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(' ');
    const tags = [...new Set([...name.matchAll(TAG_RE)].map((m) => m[1]))];
    if (!tags.length) continue;
    results.push({ file, name, status: a.status, durationMs: a.duration ?? null, tags });
  }
}

const byTag = new Map();
for (const r of results) {
  for (const t of r.tags) {
    const entry = byTag.get(t) ?? { tag: t, passed: 0, failed: 0, other: 0, tests: [] };
    if (r.status === 'passed') entry.passed++;
    else if (r.status === 'failed') entry.failed++;
    else entry.other++;
    entry.tests.push({ name: r.name, status: r.status, file: r.file });
    byTag.set(t, entry);
  }
}

const unknownTags = [...byTag.keys()]
  .filter((t) => !known.has(t))
  .sort((a, b) => a.localeCompare(b));
const perModule = matrix.modules.map((m) => {
  const variantIds = m.cases.flatMap((c) => c.variants.map((v) => v.id));
  const touched = [...byTag.values()].filter((e) => known.get(e.tag)?.module === m.id);
  return {
    module: m.id,
    name: m.name,
    variants: variantIds.length,
    variantsRun: variantIds.filter((id) => byTag.has(id)).length,
    tagsRun: touched.length,
    failedTags: touched.filter((e) => e.failed > 0).map((e) => e.tag),
  };
});

const failed = results.filter((r) => r.status === 'failed');
const summary = {
  corrida,
  fecha: new Date().toISOString(),
  commit: process.env.GITHUB_SHA ?? null,
  tests: results.length,
  passed: results.filter((r) => r.status === 'passed').length,
  failed: failed.length,
  variantsRun: perModule.reduce((a, m) => a + m.variantsRun, 0),
  variantsTotal: perModule.reduce((a, m) => a + m.variants, 0),
  modulesWithTests: perModule.filter((m) => m.tagsRun > 0).length,
  unknownTags,
};

const md = [];
md.push(`## Matriz de procesos — corrida ${corrida}`);
md.push('');
md.push(
  `${summary.tests} tests etiquetados: ${summary.passed} pasan, ${summary.failed} fallan. Variantes probadas: ${summary.variantsRun} de ${summary.variantsTotal}, en ${summary.modulesWithTests} módulos.`,
);
md.push('');
md.push('| Módulo | Variantes probadas | Etiquetas que fallan |');
md.push('|---|---|---|');
for (const m of perModule.filter((x) => x.tagsRun > 0)) {
  md.push(
    `| ${m.module} ${m.name} | ${m.variantsRun} de ${m.variants} | ${m.failedTags.join(', ') || '—'} |`,
  );
}
if (failed.length) {
  md.push('');
  md.push('**Fallan:**');
  for (const f of failed) md.push(`- ${f.name} (\`${f.file}\`)`);
}
if (unknownTags.length) {
  md.push('');
  md.push(
    `**Etiquetas que no están en la matriz** (¿falta regenerarla o el ID está mal?): ${unknownTags.join(', ')}`,
  );
}
md.push('');
const mdText = md.join('\n');

mkdirSync(resolve(ROOT, outDir), { recursive: true });
writeFileSync(
  resolve(ROOT, outDir, `${corrida}.json`),
  JSON.stringify({ summary, perModule, tags: [...byTag.values()] }, null, 2) + '\n',
);
writeFileSync(resolve(ROOT, outDir, `${corrida}.md`), mdText);
if (historyFile) {
  const path = resolve(ROOT, historyFile);
  if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(summary) + '\n');
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, mdText + '\n');
console.log(mdText);
process.exit(failed.length ? 1 : 0);
