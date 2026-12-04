import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks';
import * as os from 'node:os';

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
type Histogram = { count: number; sum: number; buckets: number[] };

/** Low-cardinality process metrics. Never attach tenant/user IDs or request data. */
@Injectable()
export class PrometheusMetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrometheusMetricsService.name);
  private readonly requests = new Map<string, number>();
  private readonly durations = new Map<string, Histogram>();
  private readonly eventLoop: IntervalHistogram = monitorEventLoopDelay({ resolution: 20 });
  private token: Buffer | null = null;
  private enabled = false;

  async onModuleInit(): Promise<void> {
    this.enabled = process.env.PROMETHEUS_METRICS_ENABLED === 'true';
    if (!this.enabled) return;
    const tokenFile = process.env.PROMETHEUS_METRICS_TOKEN_FILE;
    if (!tokenFile) {
      this.logger.error('Metrics enabled without token file; endpoint remains disabled');
      this.enabled = false;
      return;
    }
    try {
      const value = (await fs.readFile(tokenFile, 'utf8')).trim();
      if (value.length < 32) {
        this.logger.error(
          'Metrics token must contain at least 32 characters; endpoint remains disabled',
        );
        this.enabled = false;
        return;
      }
      this.token = Buffer.from(value, 'utf8');
      this.eventLoop.enable();
    } catch (error) {
      this.logger.error(
        `Cannot load metrics token; endpoint remains disabled: ${(error as Error).message}`,
      );
      this.enabled = false;
    }
  }

  onModuleDestroy(): void {
    this.eventLoop.disable();
    this.token = null;
  }

  isEnabled(): boolean {
    return this.enabled && this.token !== null;
  }

  isAuthorized(header?: string): boolean {
    if (!this.isEnabled() || !header?.startsWith('Bearer ')) return false;
    const candidate = Buffer.from(header.slice(7), 'utf8');
    return candidate.length === this.token!.length && timingSafeEqual(candidate, this.token!);
  }

  observeHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    if (!this.enabled || route === '/metrics') return;
    const safeMethod = METHODS.has(method.toUpperCase()) ? method.toUpperCase() : 'OTHER';
    const safeRoute = isSafeRoutePattern(route) ? route : 'unmatched';
    const status =
      Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599
        ? String(statusCode)
        : 'unknown';
    const key = JSON.stringify([safeMethod, safeRoute, status]);
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
    const histogramKey = JSON.stringify([safeMethod, safeRoute]);
    let metric = this.durations.get(histogramKey);
    if (!metric) {
      metric = { count: 0, sum: 0, buckets: BUCKETS.map(() => 0) };
      this.durations.set(histogramKey, metric);
    }
    const duration = Number.isFinite(durationSeconds) && durationSeconds >= 0 ? durationSeconds : 0;
    metric.count += 1;
    metric.sum += duration;
    BUCKETS.forEach((bound, index) => {
      if (duration <= bound) metric!.buckets[index] += 1;
    });
  }

  render(): string {
    if (!this.isEnabled()) return '';
    const lines = [
      '# HELP wapsell_api_http_requests_total Total HTTP requests handled by the API.',
      '# TYPE wapsell_api_http_requests_total counter',
    ];
    for (const [key, value] of this.requests) {
      const [method, route, status] = JSON.parse(key) as string[];
      lines.push(
        `wapsell_api_http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status_code="${status}"} ${value}`,
      );
    }
    lines.push(
      '# HELP wapsell_api_http_request_duration_seconds HTTP request duration in seconds.',
      '# TYPE wapsell_api_http_request_duration_seconds histogram',
    );
    for (const [key, metric] of this.durations) {
      const [method, route] = JSON.parse(key) as string[];
      const labels = `method="${escapeLabel(method)}",route="${escapeLabel(route)}"`;
      BUCKETS.forEach((bound, index) => {
        lines.push(
          `wapsell_api_http_request_duration_seconds_bucket{${labels},le="${bound}"} ${metric.buckets[index]}`,
        );
      });
      lines.push(
        `wapsell_api_http_request_duration_seconds_bucket{${labels},le="+Inf"} ${metric.count}`,
      );
      lines.push(`wapsell_api_http_request_duration_seconds_sum{${labels}} ${metric.sum}`);
      lines.push(`wapsell_api_http_request_duration_seconds_count{${labels}} ${metric.count}`);
    }
    const memory = process.memoryUsage();
    const cpu = process.cpuUsage();
    const meanNs = Number.isFinite(this.eventLoop.mean) ? this.eventLoop.mean : 0;
    const p99Ns = Number.isFinite(this.eventLoop.percentile(99))
      ? this.eventLoop.percentile(99)
      : 0;
    const gauges: Array<[string, string, number, 'gauge' | 'counter']> = [
      [
        'wapsell_api_process_uptime_seconds',
        'API process uptime in seconds.',
        process.uptime(),
        'gauge',
      ],
      [
        'wapsell_api_process_resident_memory_bytes',
        'Resident memory in bytes.',
        memory.rss,
        'gauge',
      ],
      ['wapsell_api_process_heap_used_bytes', 'V8 heap used in bytes.', memory.heapUsed, 'gauge'],
      [
        'wapsell_api_process_heap_total_bytes',
        'V8 heap total in bytes.',
        memory.heapTotal,
        'gauge',
      ],
      [
        'wapsell_api_process_external_memory_bytes',
        'External memory in bytes.',
        memory.external,
        'gauge',
      ],
      [
        'wapsell_api_process_cpu_user_seconds_total',
        'User CPU seconds since process start.',
        cpu.user / 1e6,
        'counter',
      ],
      [
        'wapsell_api_process_cpu_system_seconds_total',
        'System CPU seconds since process start.',
        cpu.system / 1e6,
        'counter',
      ],
      [
        'wapsell_api_nodejs_eventloop_delay_mean_seconds',
        'Mean event-loop delay in seconds.',
        meanNs / 1e9,
        'gauge',
      ],
      [
        'wapsell_api_nodejs_eventloop_delay_p99_seconds',
        'p99 event-loop delay in seconds.',
        p99Ns / 1e9,
        'gauge',
      ],
      [
        'wapsell_api_host_cpu_count',
        'Logical CPU count visible to the process.',
        os.cpus().length,
        'gauge',
      ],
    ];
    for (const [name, help, value, type] of gauges) {
      lines.push(
        `# HELP ${name} ${help}`,
        `# TYPE ${name} ${type}`,
        `${name} ${Number.isFinite(value) ? value : 0}`,
      );
    }
    lines.push(
      '# HELP wapsell_api_nodejs_version_info Node.js runtime version info (value is always 1).',
      '# TYPE wapsell_api_nodejs_version_info gauge',
      `wapsell_api_nodejs_version_info{version="${escapeLabel(process.version)}"} 1`,
    );
    return `${lines.join('\n')}\n`;
  }
}

function isSafeRoutePattern(route: string): boolean {
  if (!route.startsWith('/') || route.length > 120 || !/^\/[A-Za-z0-9_/:.-]*$/.test(route))
    return false;
  return !route
    .split('/')
    .some(
      (part) =>
        /^\d+$/.test(part) ||
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(part),
    );
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}
