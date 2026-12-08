import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { loader } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.planificacion';
import { describeAnyEvent, ganttBar, ganttRange, monthGrid, shiftMonth } from '../app/utils/desarrollo';

describe('planning helpers', () => {
  it('a Gantt range covers every date and today, padded', () => {
    const today = new Date('2027-01-10T00:00:00Z');
    const r = ganttRange(['2027-01-04T00:00:00Z', null, '2027-01-29T00:00:00Z'], today);
    expect(r).not.toBeNull();
    expect(new Date(r!.from).toISOString().slice(0, 10)).toBe('2027-01-01');
    expect(new Date(r!.to).toISOString().slice(0, 10)).toBe('2027-02-01');
    expect(ganttRange([null, undefined], today)).toBeNull();
  });

  it('bars sit inside the range, with a minimum width for one day', () => {
    const range = { from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 0, 31) };
    const bar = ganttBar(range, '2027-01-16T00:00:00Z', '2027-01-31T00:00:00Z')!;
    expect(bar.left).toBe(50);
    expect(bar.left + bar.width).toBeCloseTo(100);
    expect(ganttBar(range, '2027-01-16T00:00:00Z', null)!.width).toBeGreaterThan(0);
    expect(ganttBar(range, null, null)).toBeNull();
  });

  it('a month grid starts on Monday and fills whole weeks', () => {
    const weeks = monthGrid('2027-02'); // 1 Feb 2027 is a Monday, 28 days
    expect(weeks).toHaveLength(4);
    expect(weeks[0][0]).toBe(1);
    const dec = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(dec[0][0]).toBeNull();
    expect(dec[0][1]).toBe(1);
    expect(dec.flat().filter(Boolean)).toHaveLength(31);
  });

  it('words each element of the timeline by its own kind', () => {
    const base = { id: 'e', antes: null, despues: null, motivo: null, autorNombre: 'Ana', createdAt: '2027-01-01T00:00:00Z' };
    expect(describeAnyEvent({ ...base, entidad: 'Ticket', accion: 'CREADO' })).toBe('Creó el ticket');
    expect(describeAnyEvent({ ...base, entidad: 'Proyecto', accion: 'CREADO' })).toBe('Creó el proyecto');
    expect(describeAnyEvent({ ...base, entidad: 'Decision', accion: 'CREADO' })).toBe('Creó la decisión');
  });

  it('moves between months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });
});

describe('planning route', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());
  const get = async (path: string) => ({
    request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es' },
    context: {},
  });

  it('asks for the month in the link, or this month when it is invalid', async () => {
    api.mockImplementation(async () => ok({ mes: '2027-03', items: [] }));
    await runRoute(loader, await get('/es/platform-admin/desarrollo/planificacion?vista=calendario&mes=2027-03'));
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/desarrollo/planificacion/calendario?mes=2027-03');
    await runRoute(loader, await get('/es/platform-admin/desarrollo/planificacion?vista=calendario&mes=2027-13'));
    expect(api.mock.calls[1][0]).toMatch(/calendario\?mes=\d{4}-\d{2}$/);
    expect(api.mock.calls[1][0]).not.toContain('2027-13');
  });

  it('defaults to the Gantt and passes only known timeline filters', async () => {
    api.mockImplementation(async () => ok({ ciclos: [], proyectos: [] }));
    const res = toResponse(await runRoute(loader, await get('/es/platform-admin/desarrollo/planificacion')));
    await expect(res.json()).resolves.toMatchObject({ vista: 'gantt' });
    api.mockImplementation(async () => ok([]));
    await runRoute(loader, await get('/es/platform-admin/desarrollo/planificacion?vista=timeline&entidad=Hackeo'));
    expect(api.mock.calls.at(-1)?.[0]).toBe('http://api.test/platform-admin/desarrollo/planificacion/timeline');
  });
});
