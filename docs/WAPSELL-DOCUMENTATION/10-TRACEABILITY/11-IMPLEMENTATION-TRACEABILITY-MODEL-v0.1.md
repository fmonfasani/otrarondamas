# Wapsell — Implementation Traceability Model

**ID:** WPS-TRACE-IMPLEMENTATION-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER REVIEW REQUIRED

## 1. Objetivo

Definir el vínculo verificable entre necesidad de negocio, decisiones, diseño, código, pruebas y operación. Este modelo complementa las matrices existentes; no las reemplaza hasta completar su reconciliación.

## 2. Cadena de trazabilidad

`Business Capability → Domain → Process → Requirement → Decision → Specification → Contract → Invariant → Design → Code → Test → CI Run → Deployment → Runtime Evidence`.

No todos los cambios necesitan un proceso BPMN o un despliegue; las relaciones no aplicables deben justificarse.

## 3. Campos mínimos por cambio

| Campo | Ejemplo / propósito |
|---|---|
| Change ID | identificador único del cambio |
| Capability / Domain | responsabilidad empresarial y dueño |
| Process / Use Case | proceso y caso de uso impactados |
| REQ IDs | requisitos que justifican el cambio |
| DEC / OR IDs | decisiones y rulings aplicables |
| SPEC / Contract IDs | definición funcional y técnica |
| Invariant IDs | propiedades que deben preservarse |
| Code refs | rutas, símbolos y endpoints |
| Data refs | modelos, tablas, constraints y migraciones |
| Permission IDs | permisos y políticas afectados |
| Event IDs | eventos emitidos/consumidos |
| Test refs | tests que verifican cada criterio |
| CI run + SHA | ejecución verificable del commit |
| Deploy evidence | entorno, artefacto y smoke test, cuando aplique |
| Owner approval | aprobación requerida y evidencia |

## 4. Reglas de cobertura

- Cada requisito aprobado debe tener al menos una especificación o decisión que lo implemente.
- Cada invariante crítico debe vincularse con código y una prueba automatizada o control verificable.
- Cada endpoint protegido debe vincularse con política de autorización y prueba de acceso permitido/denegado.
- Cada entidad tenant-scoped debe vincularse con ownership, estrategia de aislamiento y prueba negativa.
- Cada evento de integración debe vincularse con esquema/versionado, productor, consumidor e idempotencia.
- Cada migración debe vincularse con modelos afectados, compatibilidad, backfill, validación y rollback/forward-fix.
- Cada proceso BPMN debe vincularse con dominios, casos de uso, permisos, eventos, pruebas y versión.
- Cada criterio de aceptación debe tener evidencia de test o una justificación aprobada de verificación manual.

## 5. Estados de evidencia

`PLANNED`, `DOCUMENTED`, `IMPLEMENTED`, `TEST_DEFINED`, `TEST_EXECUTED`, `CI_VERIFIED`, `DEPLOYED`, `RUNTIME_VERIFIED`, `ACCEPTED_RISK`.

No avanzar de estado por inferencia. Registrar fecha, SHA, ejecutor y enlace a evidencia.

## 6. Trazabilidad bidireccional

Debe poder responderse:
- desde un requisito: ¿qué decisión, especificación, código y pruebas lo cubren?
- desde un endpoint/entidad/evento: ¿qué requisito y proceso justifican su existencia?
- desde un test: ¿qué invariante o criterio demuestra?
- desde un deploy: ¿qué SHA, gates y smoke test lo respaldan?

Los elementos sin relación se clasifican como huérfanos para revisión, no se eliminan automáticamente.

## 7. Estado actual

Las matrices históricas deben reconciliarse contra el baseline actual y las decisiones posteriores. Este modelo no declara que la cobertura bidireccional esté ya implementada.
