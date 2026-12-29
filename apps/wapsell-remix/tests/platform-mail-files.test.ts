import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { path: string; method: string; body?: unknown }[] = [];
const fail = new Map<string, { status: number; message: string }>();

vi.mock('../app/services/api.server', async (importOriginal) => {
  const real = await importOriginal<typeof import('../app/services/api.server')>();
  const answer = (path: string, method: string, body?: unknown) => {
    calls.push({ path, method, body });
    const problem = fail.get(`${method} ${path}`);
    if (problem) return Promise.reject(new real.ApiError(problem.status, problem.message));
    if (path.endsWith('/enviar')) return Promise.resolve({ id: 'd-1', programadoPara: '2026-12-29T12:00:10.000Z' });
    return Promise.resolve({ id: 'd-1', programadoPara: null });
  };
  return {
    ...real,
    apiRequest: (_token: string, path: string, init: RequestInit = {}) =>
      answer(path, init.method ?? 'GET', typeof init.body === 'string' ? JSON.parse(init.body) : undefined),
    apiUpload: (_token: string, path: string, body: FormData) => answer(path, 'POST', body.getAll('adjuntos').map((f) => (f as File).name)),
  };
});

const { saveMail, KeptDraftError } = await import('../app/services/platform-mail.server');
const { filesProblem, filesToRemove, pickedFiles } = await import('../app/utils/platform-mail');

const target = { draftId: null, createPath: '/platform-admin/correo/buzones/b-1/redactar' };
const body = { para: 'ana@cliente.com', html: '<p>Hola</p>' };
const file = (name: string, text = 'x') => new File([text], name, { type: 'application/pdf' });

describe('SSD-MAIL-001 v0.6 — saving a mail with files', () => {
  beforeEach(() => {
    calls.length = 0;
    fail.clear();
  });

  it('without files it is one call, as before', async () => {
    await saveMail('t', target, body, { modo: 'enviar' }, { add: [], remove: [] });
    expect(calls).toEqual([{ path: target.createPath, method: 'POST', body: { ...body, modo: 'enviar' } }]);
  });

  it('keeps the mail, changes its files, and then sends it', async () => {
    const saved = await saveMail('t', target, body, { modo: 'enviar' }, { add: [file('factura.pdf')], remove: ['a-1'] });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `POST ${target.createPath}`,
      'DELETE /platform-admin/correo/borradores/d-1/adjuntos/a-1',
      'POST /platform-admin/correo/borradores/d-1/adjuntos',
      'POST /platform-admin/correo/borradores/d-1/enviar',
    ]);
    expect(calls[0].body).toEqual({ ...body, modo: 'borrador' });
    expect(calls[2].body).toEqual(['factura.pdf']);
    expect(calls[3].body).toEqual({ modo: 'enviar' });
    expect(saved.programadoPara).toBe('2026-12-29T12:00:10.000Z');
  });

  it('only keeps it when asked for a draft', async () => {
    await saveMail('t', { ...target, draftId: 'd-1' }, body, { modo: 'borrador' }, { add: [file('a.pdf')], remove: [] });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['PUT /platform-admin/correo/borradores/d-1', 'POST /platform-admin/correo/borradores/d-1/adjuntos']);
  });

  it('a file already taken out is not an error', async () => {
    fail.set('DELETE /platform-admin/correo/borradores/d-1/adjuntos/a-1', { status: 404, message: 'Ese adjunto no existe.' });
    await expect(saveMail('t', target, body, { modo: 'borrador' }, { add: [], remove: ['a-1'] })).resolves.toMatchObject({ id: 'd-1' });
  });

  it('when a file is refused, it says so and which draft kept the mail', async () => {
    fail.set('POST /platform-admin/correo/borradores/d-1/adjuntos', { status: 400, message: '«x.exe» no se puede mandar.' });
    const error = await saveMail('t', target, body, { modo: 'enviar' }, { add: [file('x.exe')], remove: [] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeptDraftError);
    expect(error).toMatchObject({ draftId: 'd-1', status: 400, message: '«x.exe» no se puede mandar.' });
    expect(calls.some((c) => c.path.endsWith('/enviar'))).toBe(false);
  });
});

describe('SSD-MAIL-001 v0.6 — files picked in the form', () => {
  it('skips the empty picker and keeps only ids to take out', () => {
    const form = new FormData();
    form.append('adjuntos', new File([], ''));
    form.append('adjuntos', file('a.pdf'));
    form.append('quitar', '3f2b8c1e-1d2a-4c5b-9e8f-0a1b2c3d4e5f');
    form.append('quitar', '../otro');
    expect(pickedFiles(form).map((f) => f.name)).toEqual(['a.pdf']);
    expect(filesToRemove(form)).toEqual(['3f2b8c1e-1d2a-4c5b-9e8f-0a1b2c3d4e5f']);
  });

  it('says when the files do not fit', () => {
    const mb = 1024 * 1024;
    expect(filesProblem([{ size: mb }], [])).toBeNull();
    expect(filesProblem([{ size: 11 * mb }], [])).toMatch(/10 MB/);
    expect(filesProblem([{ size: 9 * mb }, { size: 9 * mb }], [{ id: 'a', nombre: 'a', tamano: 3 * mb }])).toMatch(/20 MB/);
    expect(filesProblem(Array(11).fill({ size: 1 }), [])).toMatch(/10 archivos/);
  });
});
