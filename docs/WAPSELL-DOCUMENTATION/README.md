# Wapsell — Sistema de documentación

**Repositorio:** `fmonfasani/otrarondamas`  
**Baseline de reorganización:** `5a37f7aa1fc6d0c322ee325d40a2c64db11b7969` (`main`, 2026-12-13)  
**Estado de este modelo operativo:** DRAFT — requiere revisión del Owner.  
**Alcance de esta reorganización:** navegación, reglas de uso y contratos de ingeniería. No aprueba automáticamente especificaciones ni decisiones existentes.

Wapsell es la plataforma SaaS objetivo. Otra Ronda Más es el ERP/POS operativo y primer contexto de validación. No se debe confundir el estado actual del repositorio con el TO-BE de la plataforma.

## Empezar aquí

| Si necesitás... | Leé primero |
|---|---|
| Entender cómo se organiza el desarrollo | [Operating Model](00-GOVERNANCE/07-OPERATING-MODEL.md) |
| Conocer las capas, dominios y capacidades compartidas | [Target Architecture Map](07-DESIGN/ARCHITECTURE/08-TARGET-ARCHITECTURE-MAP-v0.1.md) |
| Diseñar o implementar una funcionalidad | [Implementation Contract](00-GOVERNANCE/08-IMPLEMENTATION-CONTRACT.md) |
| Saber qué controles debe superar un cambio | [Quality Gates](00-GOVERNANCE/09-QUALITY-GATES.md) |
| Identificar módulos y responsabilidades | [Capability and Module Catalog](07-DESIGN/ARCHITECTURE/09-CAPABILITY-MODULE-CATALOG-v0.1.md) |
| Entender procesos de punta a punta | [Cross-domain Process Catalog](08-TOBE/16-CROSS-DOMAIN-PROCESS-CATALOG-v0.1.md) |
| Seguir una implementación hasta su evidencia | [Implementation Traceability Model](10-TRACEABILITY/11-IMPLEMENTATION-TRACEABILITY-MODEL-v0.1.md) |
| Conocer el estado actual real del repositorio | [AS-IS Current Reconciliation](04-ASIS/16-ASIS-CURRENT-RECONCILIATION-2026-12-13.md) |
| Revisar cobertura de requisitos y especificaciones | [REQ-SPEC Coverage Reconciliation](05-REQUIREMENTS/01-REQ-SPEC-COVERAGE-RECONCILIATION-2026-12-13.md) |
| Revisar arquitectura, contratos, invariantes y trazabilidad | [Design & Traceability Reconciliation](10-TRACEABILITY/12-DESIGN-TRACEABILITY-RECONCILIATION-2026-12-13.md) |

## Autoridad y estados

Aplicar exactamente la precedencia aprobada por ISS-08 / OR-B2-023:

`OWNER RULING → DECISION REGISTER → CANONICAL SPEC → TO-BE → AUDIT (evidence only) → WORKSHOP / PREPARATION → HISTORICAL`.

Esta precedencia no significa que todo artefacto de una categoría esté aprobado. OR-B2-023 dejó expresamente abierta la ubicación normativa exacta de Requirements, Specialized Specs, Contracts y AS-IS; no se deben insertar en esta jerarquía por inferencia. AS-IS funciona como evidencia del comportamiento observado, no como aprobación del TO-BE.

Mantener separadas tres dimensiones:

| Dimensión | Ejemplos |
|---|---|
| Estado documental | PROPOSED, DRAFT, APPROVED, SUPERSEDED, HISTORICAL, RETRACTED |
| Estado de implementación | NOT_STARTED, IN_PROGRESS, IMPLEMENTED, VERIFIED_BY_TEST, VERIFIED_BY_EXECUTION, ACCEPTED_RISK |
| Estado de autorización | NOT_AUTHORIZED, AUTHORIZED_WITHIN_SCOPE, APPROVAL_REQUIRED, BLOCKED |

Un documento aprobado no demuestra implementación. Una implementación existente no autoriza cambios futuros. Una prueba definida no demuestra que haya sido ejecutada.

## Mapa de las 16 secciones

La estructura SDD existente se conserva como ciclo de vida de evidencia y decisiones. No se reemplaza por una segunda taxonomía paralela.

| Sección | Responsabilidad |
|---|---|
| `00-GOVERNANCE` | Autoridad, políticas, evidencia y reglas documentales |
| `01-SOURCES` | Fuentes originales, inventario y clasificación |
| `02-DISCOVERY` | Conflictos, descubrimiento y workshops |
| `03-DECISIONS` | Decisiones, Owner Rulings y cierres |
| `04-ASIS` | Estado actual y evidencia |
| `05-REQUIREMENTS` | Requisitos funcionales y no funcionales |
| `06-SPECIFICATIONS` | Especificaciones generales, especializadas y drafts |
| `07-DESIGN` | Arquitectura, contratos, invariantes y tests/evals |
| `08-TOBE` | Estado objetivo por dominio y procesos |
| `09-TRANSFORMATION` | Brechas, cambios y migraciones |
| `10-TRACEABILITY` | Relaciones entre requisitos, diseño, código y evidencia |
| `11-IMPLEMENTATION-READINESS` | Planes, tareas, preparación y entregas |
| `12-DOMAIN-WORK` | Paquetes de trabajo específicos de dominio |
| `13-AUDIT` | Auditorías, verificaciones y evidencia histórica |
| `14-OPERATIONS` | Operación, observabilidad, runbooks y deuda técnica |
| `15-HISTORY` | Versiones anteriores, reconstrucciones y material histórico |*

## Inventario documental

El [inventario CSV de documentos](00-GOVERNANCE/MANIFESTS/DOCUMENT-INVENTORY-2026-12-13.csv) registra ruta, sección, extensión, blob SHA y tamaño para cada archivo del baseline. Su estado inicial es `NOT_REVIEWED` / `NOT_CLASSIFIED`: es un inventario técnico reproducible, no una clasificación semántica ni una aprobación documental.

## Cómo usar esta estructura

- **Gobierno y autoridad:** `00-GOVERNANCE` y `03-DECISIONS`.
- **Descubrimiento:** `01-SOURCES` y `02-DISCOVERY`.
- **Definición de producto:** `05-REQUIREMENTS`, `06-SPECIFICATIONS`, `08-TOBE`.
- **Diseño técnico:** `07-DESIGN`.
- **Cambio y ejecución:** `09-TRANSFORMATION`, `11-IMPLEMENTATION-READINESS`, `12-DOMAIN-WORK`.
- **Evidencia y control:** `04-ASIS`, `10-TRACEABILITY`, `13-AUDIT`.
- **Operación e historia:** `14-OPERATIONS`, `15-HISTORY`.

## Reglas para evitar duplicación

1. Un artefacto canónico por responsabilidad; los demás documentos lo referencian.
2. Los documentos de dominio no redefinen identidad, tenancy, permisos, auditoría, eventos, integraciones u observabilidad: consumen sus contratos transversales.
3. AS-IS describe lo observado; TO-BE describe lo deseado; Transformation describe el cambio entre ambos.
4. Los procesos de negocio se catalogan en TO-BE y se vinculan a dominios, casos de uso, decisiones y controles.
5. La evidencia de código, tests, CI y ejecución se registra con SHA y referencias concretas.
6. No mover masivamente archivos hasta completar un mapa de enlaces y referencias. Esta reorganización inicial mantiene las rutas existentes para no romper vínculos.
7. Los artefactos propuestos en esta rama no elevan el estado de aprobación de documentos preexistentes.

## Reconciliación pendiente

La estructura conserva material que requiere clasificación documental y técnica. En particular:
- documentos de gobierno que siguen PROPOSED;
- decisiones posteriores a las fechas de reconciliación de registros antiguos;
- AS-IS con baselines anteriores;
- requisitos y especificaciones especializadas en borrador;
- matrices de trazabilidad antiguas;
- documentación genérica de `docs/` que contradice el stack o los workflows actuales;
- paquetes de dominio que no están integrados completamente en la cadena R1–R8.

La fase siguiente debe actualizar los registros y documentos canónicos por prioridad, sin reescribir la historia ni inferir aprobaciones.
