import { describe, expect, it } from 'vitest';
import { dayKey, deltaVsYesterday, inPeriod, matchesSearch, pageNumbers, paginate, parsePeriod, todayVsYesterday } from '../app/utils/panel-list';

// 2026-12-01 15:00 in Buenos Aires (UTC-3).
const now = new Date('2026-12-01T18:00:00Z');

describe('Argentine days', () => {
  it('counts a late-night order on the Argentine day, not the UTC one', () => {
    expect(dayKey('2026-12-02T01:30:00Z')).toBe('2026-12-01'); // 22:30 in Argentina
    expect(dayKey('2026-12-01T03:30:00Z')).toBe('2026-12-01'); // 00:30 in Argentina
  });

  it('filters by period ending today', () => {
    expect(inPeriod('2026-12-01T04:00:00Z', 'hoy', now)).toBe(true);
    expect(inPeriod('2026-11-30T20:00:00Z', 'hoy', now)).toBe(false);
    expect(inPeriod('2026-11-25T12:00:00Z', '7d', now)).toBe(true);
    expect(inPeriod('2026-11-24T12:00:00Z', '7d', now)).toBe(false);
    expect(inPeriod('2026-11-02T12:00:00Z', '30d', now)).toBe(true);
    expect(inPeriod('2026-11-01T12:00:00Z', '30d', now)).toBe(false);
    expect(inPeriod('2020-01-01T12:00:00Z', 'todo', now)).toBe(true);
  });

  it('falls back to 30 days for an unknown period', () => {
    expect(parsePeriod('semana')).toBe('30d');
    expect(parsePeriod('hoy')).toBe('hoy');
  });
});

describe('today vs. yesterday', () => {
  it('counts both days', () => {
    const items = ['2026-12-01T12:00:00Z', '2026-12-01T13:00:00Z', '2026-11-30T12:00:00Z', '2026-11-20T12:00:00Z'];
    expect(todayVsYesterday(items, (x) => x, now)).toEqual({ today: 2, yesterday: 1 });
  });

  it('never invents a percentage without yesterday', () => {
    expect(deltaVsYesterday(5, 0)).toBeNull();
    expect(deltaVsYesterday(28, 25)).toEqual({ text: '+12% vs. ayer', trend: 'up' });
    expect(deltaVsYesterday(4, 5)).toEqual({ text: '-20% vs. ayer', trend: 'down' });
    expect(deltaVsYesterday(3, 3)).toEqual({ text: '= que ayer', trend: 'flat' });
  });
});

describe('search', () => {
  it('ignores accents and case, and empty matches all', () => {
    expect(matchesSearch('maria gonz', 'María González')).toBe(true);
    expect(matchesSearch('128', 1287)).toBe(true);
    expect(matchesSearch('', null)).toBe(true);
    expect(matchesSearch('pedro', 'Lucía', null)).toBe(false);
  });
});

describe('pages', () => {
  const items = Array.from({ length: 28 }, (_, i) => i + 1);

  it('shows «Mostrando 1–10 de 28»', () => {
    const page = paginate(items, null);
    expect([page.page, page.pages, page.from, page.to, page.total]).toEqual([1, 3, 1, 10, 28]);
  });

  it('lands an out-of-range page on the last one', () => {
    const page = paginate(items, '99');
    expect([page.page, page.from, page.to]).toEqual([3, 21, 28]);
    expect(paginate(items, 'x').page).toBe(1);
  });

  it('handles an empty list', () => {
    expect(paginate([], '2')).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });

  it('collapses long page lists', () => {
    expect(pageNumbers(1, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pageNumbers(1, 20)).toEqual([1, 2, 3, 4, '…', 20]);
    expect(pageNumbers(10, 20)).toEqual([1, '…', 9, 10, 11, '…', 20]);
    expect(pageNumbers(20, 20)).toEqual([1, '…', 17, 18, 19, 20]);
  });
});
