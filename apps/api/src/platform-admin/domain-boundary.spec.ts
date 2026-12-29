import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Platform and Businesses are separate domains (Owner, 2026-12-29). In the API that means:
 * - A file declares controllers of one domain only: Platform (`platform-admin/...`) or not.
 * - Every Platform controller carries PlatformAdminGuard on the class, not per route.
 * - PlatformAdminGuard appears only in Platform controllers, so every Platform route lives
 *   under `/platform-admin` (what nginx closes on the public API host).
 */
const SRC = join(process.cwd(), 'src');
const CONTROLLER = /((?:@\w+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*)+)export class (\w+)/g;

type ControllerClass = { file: string; name: string; prefix: string; guarded: boolean };

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !/(\.spec|e2e-spec)\.ts$/.test(name) ? [path] : [];
  });
}

function controllers(): ControllerClass[] {
  return sourceFiles(SRC).flatMap((path) => {
    const text = readFileSync(path, 'utf8');
    const file = relative(SRC, path).split(sep).join('/');
    return [...text.matchAll(CONTROLLER)]
      .filter(([, decorators]) => /@Controller\(/.test(decorators))
      .map(([, decorators, name]) => ({
        file,
        name,
        prefix: /@Controller\(\s*['"`]([^'"`]*)['"`]/.exec(decorators)?.[1] ?? '',
        guarded: /@UseGuards\([^)]*\bPlatformAdminGuard\b/.test(decorators),
      }));
  });
}

const isPlatform = (c: ControllerClass) => /^\/?platform-admin(\/|$)/.test(c.prefix);

describe('Platform and Businesses stay apart in the API', () => {
  const all = controllers();
  const platform = all.filter(isPlatform);

  it('finds the controllers of both domains', () => {
    expect(platform.length).toBeGreaterThan(5);
    expect(all.length - platform.length).toBeGreaterThan(5);
  });

  it('no file mixes Platform and Business controllers', () => {
    const files = [...new Set(all.map((c) => c.file))];
    const mixed = files.filter((file) => {
      const kinds = new Set(all.filter((c) => c.file === file).map(isPlatform));
      return kinds.size > 1;
    });
    expect(mixed).toEqual([]);
  });

  it('every Platform controller is guarded by PlatformAdminGuard on the class', () => {
    expect(platform.filter((c) => !c.guarded).map((c) => `${c.file} ${c.name}`)).toEqual([]);
  });

  it('PlatformAdminGuard guards only routes under /platform-admin', () => {
    const files = new Set(platform.map((c) => c.file));
    const outside = [...new Set(all.filter((c) => !isPlatform(c)).map((c) => c.file))]
      .filter((file) => !files.has(file))
      .filter((file) => /\bPlatformAdminGuard\b/.test(readFileSync(join(SRC, file), 'utf8')));
    expect(outside).toEqual([]);
  });
});
