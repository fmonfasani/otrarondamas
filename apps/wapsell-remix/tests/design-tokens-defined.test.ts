import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * DSM-WAPSELL-001 — every custom property a stylesheet reads with var(--name) is defined
 * somewhere in the app's stylesheets. A merge that drops a token block (it happened with the
 * Tabs tokens in #367) leaves the rules reading nothing; this catches it before deploy.
 * var(--x, fallback) with a fallback is allowed to be undefined (the fallback is the intent).
 */
const dir = join(__dirname, '../app/styles');
const sheets = [
  ...readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => join(dir, f)),
  join(__dirname, '../app/app.css'),
];
const css = sheets.map((f) => [f, readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')] as const);
const defined = new Set(css.flatMap(([, s]) => [...s.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
// Set at runtime by code, not by a stylesheet (per-Business brand, inline styles).
const RUNTIME = /^--(store|fc|lp|nav|brand|map|chart|progress|bar|pct|w|h|x|y|i|n|delay|color|accent)\b/;

describe('design tokens are defined where they are read', () => {
  it.each(css.map(([f, s]) => [f.split(/[\/]/).pop()!, s]))('%s reads only defined tokens', (_name, s) => {
    const missing = [...s.matchAll(/var\((--[\w-]+)\s*\)/g)]
      .map((m) => m[1])
      .filter((v) => !defined.has(v) && !RUNTIME.test(v));
    expect([...new Set(missing)]).toEqual([]);
  });
});
