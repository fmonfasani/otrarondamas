import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrometheusMetricsService } from './prometheus-metrics.service';

describe('PrometheusMetricsService', () => {
  const oldEnabled = process.env.PROMETHEUS_METRICS_ENABLED;
  const oldTokenFile = process.env.PROMETHEUS_METRICS_TOKEN_FILE;
  let directory: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), 'wapsell-metrics-'));
  });
  afterEach(async () => {
    if (oldEnabled === undefined) delete process.env.PROMETHEUS_METRICS_ENABLED;
    else process.env.PROMETHEUS_METRICS_ENABLED = oldEnabled;
    if (oldTokenFile === undefined) delete process.env.PROMETHEUS_METRICS_TOKEN_FILE;
    else process.env.PROMETHEUS_METRICS_TOKEN_FILE = oldTokenFile;
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('is disabled unless explicitly configured', async () => {
    delete process.env.PROMETHEUS_METRICS_ENABLED;
    const service = new PrometheusMetricsService();
    await service.onModuleInit();
    expect(service.isEnabled()).toBe(false);
    expect(service.render()).toBe('');
    service.onModuleDestroy();
  });

  it('fails closed when the token file is missing', async () => {
    process.env.PROMETHEUS_METRICS_ENABLED = 'true';
    process.env.PROMETHEUS_METRICS_TOKEN_FILE = join(directory, 'missing');
    const service = new PrometheusMetricsService();
    await service.onModuleInit();
    expect(service.isEnabled()).toBe(false);
    expect(service.isAuthorized('Bearer anything')).toBe(false);
    service.onModuleDestroy();
  });

  it('authenticates scrapes and bounds labels to route templates', async () => {
    const token = 'a'.repeat(64);
    const tokenFile = join(directory, 'token');
    await fs.writeFile(tokenFile, token, { mode: 0o600 });
    process.env.PROMETHEUS_METRICS_ENABLED = 'true';
    process.env.PROMETHEUS_METRICS_TOKEN_FILE = tokenFile;
    const service = new PrometheusMetricsService();
    await service.onModuleInit();
    expect(service.isEnabled()).toBe(true);
    expect(service.isAuthorized(`Bearer ${token}`)).toBe(true);
    expect(service.isAuthorized('Bearer wrong')).toBe(false);
    service.observeHttpRequest('GET', '/orders/:id', 200, 0.12);
    service.observeHttpRequest('TRACE', '/orders/123?email=private@example.com', 500, 0.5);
    const output = service.render();
    expect(output).toContain('method="GET",route="/orders/:id",status_code="200"');
    expect(output).toContain('method="OTHER",route="unmatched",status_code="500"');
    expect(output).not.toContain('private@example.com');
    expect(output).not.toContain('/orders/123');
    expect(output).toContain('wapsell_api_http_request_duration_seconds_bucket');
    service.onModuleDestroy();
  });
});
