# Wapsell Observability — Phase A: baseline, inventory and gaps

**Status:** implementation baseline, pending operational verification  
**Scope:** repository inspection at `main` commit `9272ba882703bbf0095fec8df8f0ac27818b9fd1`  
**Safety boundary:** repository-only work. No VPS, production container, DNS, firewall, credentials or live Grafana instance was accessed or changed.

## 1. Executive assessment

Wapsell already has two independent observability paths:

1. **Application-owned minute collector:** the NestJS API records HTTP request counts, 4xx/5xx counts, sampled route latency percentiles, process/host readings, PostgreSQL ping/connections and chat activity into `PerformanceMinute`. The platform Performance page reads this store.
2. **Infrastructure monitoring:** a Docker Compose stack provisions Node Exporter, Prometheus and Grafana. Prometheus currently scrapes Node Exporter and itself. Grafana combines Prometheus host metrics with read-only SQL access to `PerformanceMinute`.

The material gap is the missing API-to-Prometheus scrape path. The current Prometheus configuration has no API target. The existing minute collector is useful for product-level historical reporting but is not a substitute for Prometheus counters/histograms: it flushes once per minute, samples at most 20,000 request durations per minute, and persists a deliberately small set of aggregate fields.

## 2. Verified repository inventory

| Layer | Existing implementation | Evidence path |
|---|---|---|
| API request timing | Express middleware records method + route pattern, status and duration | `apps/api/src/main.ts` |
| Route normalization | Route keys use route patterns, not request IDs | `apps/api/src/performance/performance-math.ts` |
| Application collector | 1-minute aggregation; bounded reservoir sample; 30-day retention | `apps/api/src/performance/performance.collector.ts` |
| Platform reporting | Aggregated series, totals and slow routes | `apps/api/src/performance/performance-report.service.ts` |
| Health | `GET /health` checks API process and PostgreSQL with `SELECT 1` | `apps/api/src/health/health.controller.ts` |
| Infrastructure scrape | Node Exporter and Prometheus self-scrape, 15-second interval | `infra/monitoring/prometheus/prometheus.yml` |
| Grafana | Provisioned Prometheus and read-only PostgreSQL data sources | `infra/monitoring/grafana/provisioning/datasources/datasources.yml` |
| Dashboards | Host metrics and API/chat minute aggregates | `infra/monitoring/grafana/dashboards/` |
| Production topology | API container hostname `api`, internal port configured by `API_PORT`, shared Docker network | `docker-compose.wapsell.yml` |

## 3. Gaps and risks

### P0 — API metrics are not scraped by Prometheus
The Prometheus configuration has no API scrape job. API-level metrics therefore cannot currently be queried alongside Node Exporter metrics in PromQL.

### P0 — live state is not proven by repository configuration
A Compose file, dashboard JSON or DNS comment does not prove that containers are running, scrape targets are healthy, dashboards render, or alerts are being delivered. Those facts require authorized runtime checks on the VPS.

### P1 — historical and scrape metrics have different semantics
The minute collector uses bounded samples and minute flushes. Prometheus should receive cumulative request counters and histograms directly at request completion. Do not merge these series or label them as equivalent.

### P1 — observability security boundary
The metrics endpoint must not be publicly scrapeable without authentication. It must not emit user IDs, business/tenant IDs, emails, phone numbers, query strings, request bodies, authorization data, payment data or raw URLs. Avoid unbounded labels.

### P1 — coverage of dependencies
The current repository configuration does not define PostgreSQL, Redis, Elasticsearch, container or black-box exporters. Adding them requires resource, network, credential and exposure decisions. They are intentionally not activated in this phase.

### P1 — alerts and SLOs
No version-controlled alert rules or Alertmanager routing are present in the inspected monitoring configuration. Thresholds must be based on measured baselines and explicit service objectives, not arbitrary defaults.

### P2 — logs and traces
The inspected monitoring stack has no centralized log pipeline or distributed tracing backend. Introduce structured correlation and trace context deliberately; do not ship sensitive payloads to logs.

## 4. Initial service-level indicators to baseline

These are proposed measurement dimensions, not yet approved SLO targets:

- Availability: successful synthetic requests and API health checks.
- Latency: HTTP request duration p50/p95/p99, separated by bounded route pattern and method.
- Traffic: request rate by method and route.
- Errors: 5xx rate and ratio; 4xx tracked separately.
- Saturation: CPU, RSS, heap, event-loop delay, database pool/connection pressure.
- Dependencies: PostgreSQL query latency and availability; Redis and Elasticsearch health when safely instrumented.
- Business signals: order/payment lifecycle failures and queue age, without customer or tenant labels in infrastructure metrics.

SLO targets and error budgets must be agreed after collecting a representative baseline.

## 5. Data and cardinality policy

Allowed metric dimensions are bounded operational attributes such as HTTP method, registered route pattern, status code, dependency name and deployment environment. Never use tenant identifiers, user identifiers, email, phone, arbitrary URL, query parameter, exception message or payment reference as metric labels.

Logs and traces require separate redaction and retention policies. Metrics must not be used as an audit log or as a source of truth for financial/business transactions.

## 6. Phase A exit criteria

- [x] Inventory existing collectors, health checks, Prometheus, Grafana and Docker topology.
- [x] Identify missing API scrape integration.
- [x] Document data classification, cardinality and production safety boundaries.
- [ ] Validate actual production target health and running versions (requires authorized VPS access).
- [ ] Measure baseline traffic, latency, error rate and saturation over a representative period.
- [ ] Approve service objectives and alert thresholds.

## 7. Phase B implementation boundary

Phase B adds a low-cardinality Prometheus endpoint to the API and connects the existing Prometheus service to it over the existing private Docker network. The endpoint is disabled by default and requires a dedicated token file. It does not replace `PerformanceMinute`, change business behavior, add tenant labels, expose a host port, or deploy itself.

Runtime activation is a separate operational change and remains gated on creating the secret on the VPS, validating Compose configuration, and confirming private-network reachability.
