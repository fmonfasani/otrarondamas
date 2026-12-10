import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The SDD documentation keeps 16 fixed folders (00–15) and only README.md at its root
 * (docs/WAPSELL-DOCUMENTATION/README.md, «¿Dónde va mi archivo?»; reorganization 2026-12-09).
 * New documents go inside one of these folders; a new top-level folder or a loose file fails
 * here, so the structure cannot drift again without someone deciding it in 00-GOVERNANCE.
 */
const ROOT = join(__dirname, '../../../docs/WAPSELL-DOCUMENTATION');
const FOLDERS = [
  '00-GOVERNANCE',
  '01-SOURCES',
  '02-DISCOVERY',
  '03-DECISIONS',
  '04-ASIS',
  '05-REQUIREMENTS',
  '06-SPECIFICATIONS',
  '07-DESIGN',
  '08-TOBE',
  '09-TRANSFORMATION',
  '10-TRACEABILITY',
  '11-IMPLEMENTATION-READINESS',
  '12-DOMAIN-WORK',
  '13-AUDIT',
  '14-OPERATIONS',
  '15-HISTORY',
];

const entries = existsSync(ROOT) ? readdirSync(ROOT) : [];
const dirs = entries.filter((e) => statSync(join(ROOT, e)).isDirectory());
const files = entries.filter((e) => !statSync(join(ROOT, e)).isDirectory());

describe('SDD documentation structure', () => {
  it('has exactly the 16 fixed folders', () => {
    expect([...dirs].sort((a, b) => a.localeCompare(b))).toEqual(FOLDERS);
  });

  it('keeps only README.md at the root', () => {
    expect(files).toEqual(['README.md']);
  });

  it('never repeats a folder number', () => {
    const numbers = dirs.map((d) => d.slice(0, 2));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it.each(FOLDERS)('%s has a README that says what goes in it', (folder) => {
    expect(existsSync(join(ROOT, folder, 'README.md'))).toBe(true);
  });
});
