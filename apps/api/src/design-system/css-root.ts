/**
 * DSM Stage 1 (DSM-WAPSELL-001 §9-§10): reads the custom properties of the first `:root { … }`
 * block of a stylesheet, in order. Used to keep the token registry mechanically aligned with
 * `apps/wapsell-remix/app/styles/wapsell.css`, which stays the compiled baseline (DS20 §7).
 */
export function readRootTokens(css: string): Array<[string, string]> {
  const start = css.indexOf(':root');
  if (start < 0) return [];
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const body = css.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Array<[string, string]> = [];
  for (const decl of body.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const name = decl.slice(0, i).trim();
    if (!name.startsWith('--')) continue;
    out.push([
      name,
      decl
        .slice(i + 1)
        .trim()
        .replace(/\s+/g, ' '),
    ]);
  }
  return out;
}
