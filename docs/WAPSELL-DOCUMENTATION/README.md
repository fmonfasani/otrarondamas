# WAPSELL — Documentación canónica

**Estado:** estructura documental reorganizada (16 carpetas fijas, 2026-12-09)  
**Rama de trabajo de la reorganización:** `docs/reorganize-wapsell-documentation`  
**Fecha de reorganización:** 2026-10-03

Esta carpeta es la documentación de diseño y transformación de **Wapsell**, con **Otra Ronda Más** como primer Business/tenant de validación.

## Especificaciones de dominio destacadas

| Dominio | Documento canónico | Estado |
|---|---|---|
| Identidad, tenancy, membership y autorización | [01-IDENTITY-AND-TENANCY-SPEC.md](06-SPECIFICATIONS/CANONICAL/01-IDENTITY-AND-TENANCY-SPEC.md) | DRAFT — NOT APPROVED |
| Branding y experiencia | [06-BRANDING-AND-EXPERIENCE-SPEC.md](06-SPECIFICATIONS/CANONICAL/06-BRANDING-AND-EXPERIENCE-SPEC.md) | DRAFT — INTEGRATION BASELINE / OWNER REVIEW REQUIRED |
| Plataforma de experiencias e interfaces (PWA cliente + Admin Web + Design System) | [07-EXPERIENCE-PLATFORM-AND-INTERFACE-SYSTEM-SPEC.md](06-SPECIFICATIONS/CANONICAL/07-EXPERIENCE-PLATFORM-AND-INTERFACE-SYSTEM-SPEC.md) | DRAFT — INTEGRATION BASELINE / OWNER REVIEW REQUIRED |
| Decisiones de branding | [09-BRANDING.md](03-DECISIONS/09-BRANDING.md) | D-004 direction approved; CON-012 OPEN |

La especificación de branding define el Brand por Business sobre Wapsell Design System Core, con Brand Studio, publicación/versionado, límites de seguridad y accesibilidad. La especificación de plataforma de experiencias conecta el combo completo: cliente Web/PWA como una sola experiencia, Admin exclusivamente Web, arquitectura de navegación diferenciada, Design System compartido, aplicación de Branding, mensajería transversal, contratos entre interfaces, estados offline, seguridad, accesibilidad, rendimiento y criterios de aceptación. Ambas siguen en borrador, no demuestran implementación ni cierran CON-012 por sí solas.

## Principio documental

La documentación sigue esta cadena:

`REQUIREMENTS → SPEC GENERAL → SPECIALIZED SPECS → ARCHITECTURE → CONTRACTS → INVARIANTS → TESTS/EVALS → PLAN → TASKS → IMPLEMENTATION → VALIDATION → REVIEW → DELIVERY`

La estructura separa deliberadamente:

- estado real verificable (**AS-IS**);
- definición funcional y técnica (**SPECIFICATIONS / DESIGN**);
- estado objetivo (**TO-BE**);
- cambios requeridos (**TRANSFORMATION**);
- preparación de implementación (**PLAN / TASKS**);
- trabajo específico de dominios y auditorías;
- material histórico o reconstruido.

## Estado R1–R8

Los baselines R1–R8 existentes se conservan y quedan agrupados según su función:

| Fase | Ubicación |
|---|---|
| R1 Requirements | `05-REQUIREMENTS/` |
| R2 Specialized Specs | `06-SPECIFICATIONS/SPECIALIZED/` |
| R3 Architecture | `07-DESIGN/ARCHITECTURE/BASELINE/` |
| R4 Contracts | `07-DESIGN/CONTRACTS/BASELINE/` |
| R5 Invariants | `07-DESIGN/INVARIANTS/BASELINE/` |
| R6 Tests / Evals | `07-DESIGN/TESTS-EVALS/BASELINE/` |
| R7 Transformation Plan | `11-IMPLEMENTATION-READINESS/PLAN/TRANSFORMATION/` |
| R8 Tasks | `11-IMPLEMENTATION-READINESS/TASKS/R8/` |

**Importante:** la existencia de R8 no implica autorización de implementación. Su propio baseline mantiene la separación entre preparación documental e implementación.

## Estructura

### `00-GOVERNANCE/`
Reglas de autoridad documental, source of truth, evidencia, conflictos, versionado y estado del proyecto.

### `01-SOURCES/`
Inventario y fuentes originales/históricas que alimentaron el diseño.

### `02-DISCOVERY/`
Conflictos y workshop de decisiones. Aquí se conserva el proceso de descubrimiento, no se lo confunde con decisiones canónicas.

### `03-DECISIONS/`
Decision Register, Owner rulings, reconciliaciones y cierres de decisiones.

### `04-ASIS/`
Baseline del sistema existente: producto, arquitectura, datos, identidad, autorización, módulos, flujos, integraciones, UI, branding y evidencia.

### `05-REQUIREMENTS/`
Requisitos reconciliados.

### `06-SPECIFICATIONS/`
Especificaciones canónicas y especializadas.

### `07-DESIGN/`
Diseño derivado de las especificaciones:
- Architecture
- Contracts
- Invariants
- Tests / Evals

Se separan baselines, derivados y auditorías para evitar mezclar autoridad con evidencia.

### `08-TOBE/`
Estado objetivo por dominio y experiencia.

### `09-TRANSFORMATION/`
Cambios necesarios para pasar de AS-IS a TO-BE, incluyendo identidad, tenancy, autorización, commerce, messaging, branding, arquitectura y migración.

### `10-TRACEABILITY/`
Trazabilidad entre requirements, specs, dominios, módulos, entidades, API/UI, E2E, tests y evidencia.

**Puente Figma → SDD (draft):** [Admin Web Screen Specification](06-SPECIFICATIONS/SPECIALIZED/01-ADMIN-WEB-FIGMA-SCREEN-SPEC-v0.1.md) define el contrato de documentación para los frames B10–B18; [Figma Design Traceability Register](10-TRACEABILITY/10-FIGMA-DESIGN-TRACEABILITY.md) registra nodos, dominios candidatos y gaps de código/tests. Ambos artefactos están en DRAFT y no aprueban requisitos ni autorizan implementación.

### `11-IMPLEMENTATION-READINESS/`
Material previo a implementación:
- planes de transformación;
- planes de implementación;
- R8 Tasks;
- baselines controlados de tareas.

### `12-DOMAIN-WORK/`
Trabajo controlado específico de dominios que evolucionó posteriormente al baseline general, actualmente principalmente:
- Identity & Tenancy
- Messaging
- paquetes de diseño controlado

Este material se conserva separado para que su evolución no se confunda con la cadena canónica R1–R8.

### `13-AUDIT/`
Todas las auditorías y la evidencia: repositorio, código, schema, migraciones, bases de datos, readiness y CI. Las auditorías de octubre de 2026 están en `2026-10-P5-P6-C5/`; la evidencia suelta, en `EVIDENCE/`.

### `14-OPERATIONS/`
Operación: runbooks (`RUNBOOKS/`, incluido el rollback por commit), observabilidad (`OBSERVABILITY/`), deuda técnica y anexos de soporte. Hasta el 2026-12-09 se llamaba `14-ANNEXES/`.

### `15-HISTORY/`
Material reconstruido, derivado o histórico que debe conservarse para trazabilidad pero no utilizarse como fuente canónica.

## ¿Dónde va mi archivo? (leer antes de guardar un documento nuevo)

Hay **16 carpetas fijas (00–15)**. En la raíz solo va este `README.md`. No se crean carpetas nuevas en la raíz, no se guardan archivos sueltos en la raíz y no se repiten números. Si un documento no entra en ninguna fila, la duda se resuelve en `00-GOVERNANCE` antes de crear nada. El test `apps/wapsell-remix/tests/docs-structure.test.ts` hace cumplir estas reglas.

| Si el documento es… | Va en |
|---|---|
| Una regla sobre la documentación, un índice, un manifiesto o una reorganización | `00-GOVERNANCE/` |
| Una fuente original (pedido, material recibido) sin procesar | `01-SOURCES/` |
| Un relevamiento, un taller o un conflicto todavía abierto | `02-DISCOVERY/` |
| Una decisión del Owner o técnica (D-xx, OR-B4-xxx) | `03-DECISIONS/` (y se anota en `00-DECISION-REGISTER.md`) |
| Una descripción verificada de cómo funciona **hoy** el código | `04-ASIS/` |
| Un requisito | `05-REQUIREMENTS/` |
| Una especificación: aprobada en `CANONICAL/`, en borrador en `DRAFTS/`, por tema en `SPECIALIZED/` | `06-SPECIFICATIONS/` |
| Arquitectura, contratos de API, invariantes o diseño de tests | `07-DESIGN/` |
| Cómo **tiene que** quedar un dominio (estado objetivo) | `08-TOBE/` |
| Qué hay que cambiar para pasar de hoy al objetivo | `09-TRANSFORMATION/` |
| Una matriz que vincula requisitos, specs, código y tests | `10-TRACEABILITY/` |
| Un plan vigente, un roadmap, fases, tareas o entregas | `11-IMPLEMENTATION-READINESS/` |
| Trabajo detallado de un dominio (paquetes de diseño) | `12-DOMAIN-WORK/` |
| Una auditoría, un informe de verificación o evidencia de CI | `13-AUDIT/` |
| Un runbook, un procedimiento operativo, observabilidad o deuda técnica | `14-OPERATIONS/` |
| Un documento reemplazado, viejo o reconstruido | `15-HISTORY/` |

**Nombre del archivo:** `NN-TEMA[-vX.Y][-AAAA-MM-DD].md`, en mayúsculas y con guiones.

**Cabecera obligatoria:** **Estado** (DRAFT / PROPOSED / APPROVED / SUPERSEDED), **Fecha** y **Relación** (qué reemplaza o de qué depende).

Cada carpeta tiene su propio `README.md` con lo que va y lo que no va en ella.

## Reglas de autoridad

No asumir que un documento está aprobado por el solo hecho de existir.

La evidencia debe clasificarse como:

- **VERIFICADO POR CÓDIGO**
- **VERIFICADO POR TEST**
- **VERIFICADO POR EJECUCIÓN**
- **DOCUMENTADO**
- **NO DETERMINABLE CON LA INFORMACIÓN DISPONIBLE**

La documentación canónica no reemplaza la evidencia del código y los tests para describir el estado real.

## Regla de evolución

La reorganización es documental. No cambia requisitos, decisiones, contratos, invariants, arquitectura, schema, datos ni implementación.

Los documentos reconstruidos permanecen accesibles bajo `15-HISTORY/RECONSTRUCTED-DRAFTS/` y no se promocionan automáticamente a canonical.

## Próximo ciclo

La secuencia documental continúa con:

`R8 REVIEW / APPROVAL → READY TASKS → IMPLEMENTATION → VALIDATION → EVIDENCE → DELIVERY`

Cualquier promoción de un artefacto de PROPOSED/DRAFT a APPROVED requiere la autoridad correspondiente y debe quedar trazable.
