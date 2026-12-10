# Wapsell Observability — Phase B: API metrics and Prometheus scrape

**Status:** code/configuration prepared; production activation not performed  
**Scope:** API instrumentation and private Prometheus scrape path

## 1. What was added

- `PrometheusMetricsService`: process-local cumulative HTTP counters, request-duration histogram, process memory/CPU/uptime, Node.js runtime version, logical CPU count and event-loop delay.
- `GET /metrics`: Prometheus text exposition format, disabled unless explicitly enabled, protected by a dedicated bearer token loaded from a file.
- Request instrumentation: uses the existing Express middleware and registered route pattern. The metrics scrape itself is excluded.
- Prometheus scrape job: targets the API's internal Docker hostname and uses a bearer token file.
- Docker Compose wiring: mounts the same token read-only into API and Prometheus; no published port is added.

## 2. Security and data contract

- Endpoint disabled by default.
- If enabled but the token file is missing or shorter than 32 characters, endpoint remains disabled.
- Constant-time comparison is used for bearer token verification.
- No user, business, tenant, email, phone, payment, query-string or request-body labels.
- Unknown HTTP methods are collapsed to `OTHER`; unsafe or unregistered route values are collapsed to `unmatched`.
- Route labels use Nest/Express route patterns, not concrete request paths.
- Prometheus remains on the monitoring network; API is reached through the existing private Wapsell network. No host port is added for metrics.
- The public Nginx API virtual host explicitly returns HTTP 404 for the exact `/metrics` path. Prometheus must scrape the API container directly over the private Docker network; it must not use the public hostname.

## 3. Metrics contract

| Metric | Type | Meaning |
|---|---|---|
| `wapsell_api_http_requests_total` | Counter | Requests by bounded method, route and HTTP status |
| `wapsell_api_http_request_duration_seconds` | Histogram | Request duration with fixed buckets |
| `wapsell_api_process_uptime_seconds` | Gauge | Process uptime |
| `wapsell_api_process_resident_memory_bytes` | Gauge | RSS |
| `wapsell_api_process_heap_used_bytes` | Gauge | V8 heap used |
| `wapsell_api_process_heap_total_bytes` | Gauge | V8 heap total |
| `wapsell_api_process_external_memory_bytes` | Gauge | External memory |
| `wapsell_api_process_cpu_user_seconds_total` | Counter | User CPU seconds since process start |
| `wapsell_api_process_cpu_system_seconds_total` | Counter | System CPU seconds since process start |
| `wapsell_api_nodejs_eventloop_delay_mean_seconds` | Gauge | Mean event-loop delay |
| `wapsell_api_nodejs_eventloop_delay_p99_seconds` | Gauge | p99 event-loop delay |
| `wapsell_api_nodejs_version_info` | Gauge | Runtime version as a bounded info label |
| `wapsell_api_host_cpu_count` | Gauge | Logical CPUs visible to the process |

## 4. Required production secret

Generate one dedicated random token on the VPS and store it outside the repository, readable only by the API/Prometheus runtime:

```sh
sudo install -d -m 700 /opt/wapsell/secrets
umask 077
openssl rand -hex 32 | sudo tee /opt/wapsell/secrets/prometheus_metrics_token >/dev/null
sudo chmod 600 /opt/wapsell/secrets/prometheus_metrics_token
```

Do not paste the token into chat, a .env file committed to Git, a dashboard, or a command-line argument.

## 5. Activation checklist — NOT EXECUTED

1. Back up the current monitoring/API Compose files and record running image digests.
2. Create the secret file above.
3. Validate the monitoring Compose project and the Wapsell Compose project with `docker compose config`.
4. Confirm both Compose projects attach to the same external network `wapsell_wapsell-network`.
5. Confirm the API container listens on port 3000 internally; Prometheus currently targets `api:3000`. If `API_PORT` overrides the internal port, align the scrape target before deployment.
6. Deploy API, Nginx and Prometheus configuration in a controlled maintenance window; no blind restart.
7. Verify from the Prometheus container that `api:3000/health` is reachable and that the metrics endpoint returns 401 without a token and Prometheus exposition with the token.
8. Verify from outside the VPS that `https://api.wapsell.com/metrics` returns 404, including with an Authorization header.
9. Verify Prometheus target `wapsell-api` is UP and query request rate, 5xx ratio and p95 latency.
10. Confirm no public route or reverse-proxy location exposes `/metrics`.
11. Record API/Prometheus versions, scrape health and rollback evidence.

## 6. Rollback

Disable `PROMETHEUS_METRICS_ENABLED` for the API and remove the `wapsell-api` scrape job, then redeploy the two configuration changes through the normal deployment procedure. The existing `PerformanceMinute` collector and Grafana SQL dashboard remain unchanged. Remove the secret only after both consumers stop using it.

## 7. Known limitations

- Metrics are process-local. With multiple API replicas, Prometheus scrapes each replica separately and aggregates with PromQL; no shared in-memory registry is intended.
- The route set is expected to remain bounded because labels use registered route patterns. Monitor series count when new routes are added.
- The API process CPU counters are process-lifetime counters and reset on restart; Prometheus handles counter resets.
- PostgreSQL/Redis/Elasticsearch exporters, container metrics, black-box probes, alerting, logs and traces are subsequent phases.
- Production activation, scrape verification and dashboard validation require runtime access and have not been performed in this repository-only task.
