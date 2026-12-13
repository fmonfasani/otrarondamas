# Wapsell — Implementation Contract

**ID:** WPS-ENG-IMPLEMENTATION-CONTRACT-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER REVIEW REQUIRED  
**Purpose:** ficha compacta y obligatoria para describir el impacto de cada cambio. No reemplaza los requisitos, decisiones ni contratos canónicos: los referencia.

## 1. Regla

Cada cambio de código, datos, UI, proceso o infraestructura debe tener un contrato de implementación proporcional a su riesgo. Puede ser una sección en el PR o un archivo versionado cuando el cambio sea grande o persistente.

No repetir documentos completos. Referenciar IDs existentes.

## 2. Plantilla

```yaml
change:
  id: "WPS-<DOMAIN>-<NNN>"
  title: ""
  owner: ""
  baseline_sha: ""
  scope:
    included: []
    excluded: []

business:
  capability: ""
  domain_owner: ""
  process_ids: []
  use_cases: []
  requirement_ids: []
  decision_ids: []

architecture:
  modules_changed: []
  transversal_capabilities: []
  dependencies_added: []
  contracts_changed: []

data:
  entities_changed: []
  relations_changed: []
  migrations: "NONE | EXPAND | CONTRACT | DESTRUCTIVE"
  invariants: []
  transaction_boundary: ""
  concurrency_and_idempotency: ""

security:
  identity: "APPLICABLE | NOT_APPLICABLE"
  tenant_isolation: "APPLICABLE | NOT_APPLICABLE"
  authorization: "APPLICABLE | NOT_APPLICABLE"
  permission_ids: []
  data_sensitivity: ""
  audit: "APPLICABLE | NOT_APPLICABLE"

process:
  bpmn: "APPLICABLE | EXISTING | NOT_APPLICABLE"
  process_version_impact: ""
  events_emitted: []
  events_consumed: []
  retries_compensation: ""

experience:
  surfaces: []
  states_and_errors: []
  accessibility: ""

integrations:
  providers: []
  api_webhook_contracts: []
  secrets_and_credentials: ""
  timeout_retry_idempotency: ""

operations:
  logs_metrics_traces: []
  alerts_slo_impact: ""
  configuration_flags: []
  deploy_strategy: ""
  rollback_or_forward_fix: ""
  backup_recovery_impact: ""

quality:
  unit_tests: []
  integration_tests: []
  tenant_negative_tests: []
  concurrency_tests: []
  e2e_tests: []
  security_checks: []
  migration_checks: []

evidence:
  code_refs: []
  test_refs: []
  ci_run_refs: []
  commit_sha: ""
  execution_evidence: []

status:
  specification: "DRAFT"
  authorization: "APPROVAL_REQUIRED"
  implementation: "NOT_STARTED"
  verification: "PENDING"
```

## 3. Aplicabilidad

Para cada dimensión relevante usar:
- `APPLICABLE`: el cambio debe resolverla y aportar evidencia.
- `EXISTING_CAPABILITY`: la capacidad ya existe; indicar el contrato/servicio reutilizado.
- `NOT_APPLICABLE`: no afecta el cambio; justificar.
- `BLOCKED`: falta una dependencia o decisión.
- `PENDING_APPROVAL`: requiere autorización explícita.

No dejar vacíos los campos críticos. Un vacío no equivale a `NOT_APPLICABLE`.

## 4. Matriz mínima de impacto

| Cambio | Revisiones adicionales |
|---|---|
| Endpoint o API | identidad, autorización, tenant, validación, contrato, auditoría, pruebas positivas y negativas |
| Entidad o relación | propiedad del dato, FK/unique/check, tenant, RLS, migración, backfill y rollback |
| Operación financiera | atomicidad, idempotencia, concurrencia, conciliación, auditoría y límites monetarios |
| Inventario / stock | reserva vs. físico, concurrencia, lotes, movimientos y consistencia entre dominios |
| Proceso BPMN | versionado, instancias activas, timers, tareas humanas, compensación y aprobación |
| Integración externa | firma/autenticidad, secretos, timeout, reintentos, idempotencia y observabilidad |
| UI | estados, permisos de presentación, accesibilidad, errores, responsive y contrato de API |
| Infraestructura / CI/CD | privilegios, secretos, artefactos, migraciones, rollback, backups y smoke tests |
| Reporte / analítica | tenancy, definición de métricas, calidad, privacidad y latencia de datos |

## 5. Criterios de cierre

Un cambio no se cierra por compilar solamente. Debe:
1. cumplir los criterios de aceptación del requisito;
2. preservar invariantes y límites de dominio;
3. superar los controles aplicables;
4. aportar evidencia de tests y CI con SHA;
5. actualizar la trazabilidad y documentación afectada;
6. dejar explícitos riesgos aceptados y decisiones pendientes.

La prueba definida, la prueba ejecutada, el CI exitoso y la verificación en el entorno desplegado son evidencias diferentes.
