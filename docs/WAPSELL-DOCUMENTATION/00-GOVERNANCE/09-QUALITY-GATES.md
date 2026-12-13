# Wapsell — Quality Gates

**ID:** WPS-ENG-QUALITY-GATES-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER REVIEW REQUIRED  
**Purpose:** convertir los controles de ingeniería en gates repetibles. Este documento define la política objetivo; no afirma que todos los gates estén hoy automatizados ni requeridos en branch protection.

## 1. Principio

El cambio se clasifica por superficie e impacto. Los gates se seleccionan según esa clasificación. Los controles de seguridad, tenancy e integridad no se omiten cuando el cambio los afecta.

## 2. Gates

| Gate | Qué valida | Evidencia esperada |
|---|---|---|
| G0 — Scope & authorization | Alcance, decisiones, aprobaciones y baseline | Implementation Contract + Decision IDs |
| G1 — Static quality | formato, lint, typecheck, build, dependencias | logs de comandos / CI |
| G2 — Architecture | límites de módulos, dependencias y reutilización | revisión de imports, contratos y diff |
| G3 — Data integrity | schema, relaciones, constraints, transacciones y migraciones | Prisma diff, SQL, pruebas de integridad |
| G4 — Security & tenancy | identidad, autorización, tenant context, RLS y pruebas negativas | tests de aislamiento y autorización |
| G5 — Domain behavior | reglas, estados, invariantes y excepciones | unit/integration tests |
| G6 — Process & events | BPMN aplicable, eventos, outbox, idempotencia y compensaciones | process tests / event contract tests |
| G7 — Experience & API | contratos, UX states, accesibilidad y E2E | API/UI tests |
| G8 — Observability & audit | logs estructurados, correlation IDs, métricas y auditoría | tests y configuración |
| G9 — Release readiness | compatibilidad, artefactos, migraciones, rollback y smoke | CI, release checklist y ejecución |
| G10 — Traceability closure | enlaces entre requisito, decisión, código, tests y evidencia | actualización del registro de trazabilidad |

## 3. Selección por impacto

- Cambio de texto o UI sin datos: G0, G1, G2 si altera límites, G7, G10.
- Endpoint: G0–G5 según impacto, G7, G8, G10.
- Persistencia: G0–G5, G8, G9 y G10.
- Operación financiera o stock: G0–G5, pruebas de concurrencia/idempotencia, G8–G10.
- BPMN/proceso: G0, G2, G5, G6, G8–G10.
- Integración: G0–G5, G6 si usa eventos, G8–G10.
- Infraestructura/deploy: G0, G1, G8–G10 y validaciones de recuperación aplicables.

La clasificación exacta debe quedar registrada en el Implementation Contract.

## 4. Reglas de bloqueo

Bloquear el merge o la entrega cuando:
- falta una aprobación reservada para el cambio;
- falla un test o gate requerido;
- el cambio puede romper aislamiento multi-tenant;
- una migración no tiene estrategia de compatibilidad y recuperación;
- no se conoce el propietario del dato o de la regla;
- un contrato incompatible no tiene estrategia de versionado;
- se declara una prueba como ejecutada sin evidencia.

Los riesgos aceptados requieren Owner, alcance, vencimiento o condición de revisión y mitigación.

## 5. Integración con CI/CD

La automatización debe:
- ejecutar los gates por paths e impacto, con agregadores claros;
- fallar de forma cerrada para controles críticos;
- publicar resultados y SHA verificable;
- distinguir `required`, `informational` y `not applicable`;
- evitar que el workflow que despliega sea la única fuente de evidencia;
- promover el mismo artefacto probado cuando la plataforma de entrega lo permita;
- ejecutar smoke tests posteriores y registrar el resultado.

Antes de cambiar branch protection o workflows, verificar la configuración efectiva del repositorio y la autorización correspondiente.

## 6. Estado actual vs. objetivo

Los workflows existentes son la fuente para determinar qué corre realmente. El estado requerido de cada check debe verificarse en configuración de GitHub; no se infiere de un nombre en un documento. Este catálogo requiere una reconciliación posterior con workflows, branch protection, tests y ejecución real.
