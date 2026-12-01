/**
 * Helpers for the panel's list screens (KPI cards, filters and pages), from the Owner's
 * mockups: «28 Entregas hoy · +12% vs. ayer», «Últimos 30 días», «Mostrando 1–5 de 28».
 * Days are counted in Argentina's time, like every date the panel shows.
 */

const TZ = 'America/Argentina/Buenos_Aires';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** «2026-12-01» for the Argentine calendar day of a moment. */
export function dayKey(value: string | Date): string {
  return dayFormat.format(new Date(value));
}

/** The Argentine calendar day `days` days before `now` (0 = today). */
export function dayKeyBefore(now: Date, days: number): string {
  return dayKey(new Date(now.getTime() - days * 86_400_000));
}

export const PERIODS = [
  { value: 'hoy', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: 'todo', label: 'Todo' },
] as const;
export type Period = (typeof PERIODS)[number]['value'];

/** Days before today each bounded period reaches back. */
const PERIOD_DAYS: Record<Exclude<Period, 'todo'>, number> = { hoy: 0, '7d': 6, '30d': 29 };

export function parsePeriod(value: string | null, fallback: Period = '30d'): Period {
  return PERIODS.some((period) => period.value === value) ? (value as Period) : fallback;
}

/** Whether a moment falls in the period that ends today (calendar days, Argentina). */
export function inPeriod(value: string | Date, period: Period, now = new Date()): boolean {
  if (period === 'todo') return true;
  const span = PERIOD_DAYS[period];
  const key = dayKey(value);
  return key >= dayKeyBefore(now, span) && key <= dayKey(now);
}

/** How many items fall today and yesterday (Argentine days). */
export function todayVsYesterday<T>(items: readonly T[], when: (item: T) => string | Date, now = new Date()) {
  const today = dayKey(now);
  const yesterday = dayKeyBefore(now, 1);
  let t = 0;
  let y = 0;
  for (const item of items) {
    const key = dayKey(when(item));
    if (key === today) t += 1;
    else if (key === yesterday) y += 1;
  }
  return { today: t, yesterday: y };
}

/**
 * «+12% vs. ayer» — null when there is nothing to compare against (no items yesterday),
 * so the card never shows a made-up percentage.
 */
export function deltaVsYesterday(today: number, yesterday: number): { text: string; trend: 'up' | 'down' | 'flat' } | null {
  if (yesterday === 0) return null;
  const pct = Math.round(((today - yesterday) / yesterday) * 100);
  if (pct === 0) return { text: '= que ayer', trend: 'flat' };
  return { text: `${pct > 0 ? '+' : ''}${pct}% vs. ayer`, trend: pct > 0 ? 'up' : 'down' };
}

/** Accent-insensitive "contains" for the search box. */
export function matchesSearch(query: string, ...fields: Array<string | number | null | undefined>): boolean {
  const norm = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const q = norm(query);
  if (!q) return true;
  return fields.some((field) => field !== null && field !== undefined && norm(String(field)).includes(q));
}

export interface Page<T> {
  rows: T[];
  page: number;
  pages: number;
  total: number;
  from: number;
  to: number;
}

/** One page of a list (1-based; an out-of-range page lands on the nearest valid one). */
export function paginate<T>(items: readonly T[], requested: string | number | null, size = 10): Page<T> {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const asked = Math.trunc(Number(requested));
  const page = Number.isFinite(asked) && asked >= 1 ? Math.min(asked, pages) : 1;
  const start = (page - 1) * size;
  const rows = items.slice(start, start + size);
  return { rows, page, pages, total, from: total === 0 ? 0 : start + 1, to: start + rows.length };
}

/** Page numbers to show, with «…» gaps: 1 2 3 … 6. */
export function pageNumbers(page: number, pages: number): Array<number | '…'> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => keep.add(n));
  const sorted = [...keep].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: Array<number | '…'> = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}
