import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { spawnApi } from './helpers/api-server.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GET /health is what the deploy (isolated check and swap) and the container healthcheck
 * call. It must reach the database: a duplicate static route in AppController used to answer
 * {"status":"ok"} without touching it, so a dead database still looked healthy.
 */
describe('P32 — /health checks the database', () => {
  const PORT = '3475';
  const BASE = `http://127.0.0.1:${PORT}`;
  let server: ChildProcess;

  beforeAll(async () => {
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(() => {
    if (server && !server.killed) server.kill();
  });

  it('answers from the database-aware controller', async () => {
    const res = await request(BASE).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'api', database: 'ok' });
    expect(typeof res.body.latencyMs).toBe('number');
  });
});
