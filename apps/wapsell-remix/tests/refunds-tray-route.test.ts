import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../app/services/api.server';
import { requireAuth } from '../app/services/auth.server';
import { loader } from '../app/routes/_business.panel.cobros_.reembolsos';
import type { RefundRow } from '../app/utils/refunds';

vi.mock('../app/services/auth.server', () => ({ requireAuth: vi.fn() }));
vi.mock('../app/services/api.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../app/services/api.server')>()),
  apiRequest: vi.fn(),
}));

const row = (i: number) =>
  ({
    origen: 'devolucion',
    id: `r-${i}`,
    monto: '100.00',
    medio: 'TRANSFERENCIA',
    estado: 'PENDIENTE_MANUAL',
    accion: 'manual',
    motivo: null,
    intentos: 0,
    referencia: null,
    numero: i,
    origenId: `d-${i}`,
    createdAt: new Date(2026, 11, 1 + i).toISOString(),
    resueltoAt: null,
  }) as unknown as RefundRow;

async function load(url: string) {
  const response = await loader({ request: new Request(url), params: {}, context: {} } as never);
  return (
    response as unknown as {
      data: { page: { rows: RefundRow[]; page: number; pages: number; total: number } };
    }
  ).data;
}

describe('Reembolsos: paginated tray', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue('jwt');
    vi.mocked(apiRequest).mockResolvedValue(Array.from({ length: 23 }, (_, i) => row(i)));
  });

  it('shows the first 10 rows by default and keeps the tray view', async () => {
    const { page } = await load('https://wapsell.test/panel/cobros/reembolsos?vista=hechos');
    expect(apiRequest).toHaveBeenCalledWith('jwt', '/cobros/reembolsos?vista=hechos');
    expect(page.total).toBe(23);
    expect(page.pages).toBe(3);
    expect(page.rows.map((r) => r.id)).toEqual(Array.from({ length: 10 }, (_, i) => `r-${i}`));
  });

  it('serves the requested page and clamps one past the end', async () => {
    expect(
      (await load('https://wapsell.test/panel/cobros/reembolsos?pagina=3')).page.rows,
    ).toHaveLength(3);
    const past = await load('https://wapsell.test/panel/cobros/reembolsos?pagina=9');
    expect(past.page.page).toBe(3);
  });
});
