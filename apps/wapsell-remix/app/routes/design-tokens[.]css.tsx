import { getApiBaseUrl } from '~/services/api.server';

/**
 * DSM-WAPSELL-001 §9.1/§9.5 — the published design tokens, same-origin. The panel server asks
 * the API (internal URL) and keeps the answer 60 seconds; the browser keeps it 60 seconds too.
 * Loaded after wapsell.css, so it only overrides values. If the API fails or answers something
 * that is not a plain `:root{…}` block, it serves an empty sheet: the bundled wapsell.css
 * values stay (static fallback, §9.2).
 */
let cache: { css: string; at: number } | null = null;
const TTL_MS = 60_000;
const MAX_BYTES = 64 * 1024;
const SAFE = /^:root\{(?:--[a-z0-9-]+:[^;{}<>@\\]+;)*\}\s*$/;

async function publishedCss(now: number): Promise<string> {
  if (cache && now - cache.at < TTL_MS) return cache.css;
  try {
    const response = await fetch(`${getApiBaseUrl()}/design-system/tokens.css`, {
      signal: AbortSignal.timeout(2000),
    });
    const text = response.ok ? await response.text() : '';
    const css = text.length <= MAX_BYTES && SAFE.test(text) ? text : '';
    cache = { css, at: now };
    return css;
  } catch {
    return cache?.css ?? '';
  }
}

export async function loader() {
  return new Response(await publishedCss(Date.now()), {
    headers: {
      'Content-Type': 'text/css; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** For tests: forget the cached sheet. */
export const resetDesignTokensCache = () => {
  cache = null;
};
