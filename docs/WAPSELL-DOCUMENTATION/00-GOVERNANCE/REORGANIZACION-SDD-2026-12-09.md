# Reorganización de la documentación SDD — listado de movimientos

**Estado:** APLICADO — aprobado por el Owner el 2026-12-09; movimientos con `git mv` (PR de solo documentación).
**Fecha:** 2026-12-09
**Relación:** aplica la estructura de 16 carpetas (00–15) que aprobó el Owner el 2026-12-09. Las fases viejas van a `15-HISTORY`.

## Estructura aprobada (16 carpetas fijas)

| # | Carpeta | Qué va |
|---|---|---|
| 00 | `00-GOVERNANCE` | Reglas documentales, índices, manifiestos, esta reorganización |
| 01 | `01-SOURCES` | Fuentes originales |
| 02 | `02-DISCOVERY` | Relevamientos, conflictos, talleres |
| 03 | `03-DECISIONS` | **Único** registro de decisiones (D-xx, OR-B4-xxx) |
| 04 | `04-ASIS` | Estado real verificado del código |
| 05 | `05-REQUIREMENTS` | Requisitos |
| 06 | `06-SPECIFICATIONS` | Specs: `CANONICAL/`, `DRAFTS/`, `SPECIALIZED/` |
| 07 | `07-DESIGN` | Arquitectura, contratos, invariantes, tests/evals |
| 08 | `08-TOBE` | Estado objetivo por dominio |
| 09 | `09-TRANSFORMATION` | Cambios del AS-IS al TO-BE |
| 10 | `10-TRACEABILITY` | Trazabilidad |
| 11 | `11-IMPLEMENTATION-READINESS` | Plan vigente, roadmap, fases, tareas, entregas |
| 12 | `12-DOMAIN-WORK` | Trabajo por dominio |
| 13 | `13-AUDIT` | **Todas** las auditorías y la evidencia |
| 14 | `14-OPERATIONS` (antes `14-ANNEXES`) | Runbooks, rollback, deuda técnica, anexos |
| 15 | `15-HISTORY` | Versiones viejas, reemplazadas o reconstruidas |

En la raíz solo queda `README.md`. No se agregan carpetas nuevas en la raíz.

## Movimientos (61 archivos)

`T` = está en git (se mueve con `git mv`) · `L` = solo local.

### Se borra (1)
| Git | Archivo | Motivo |
|---|---|---|
| L | `04-DECISIONS/Porfolio - Acceso directo.lnk` | Acceso directo de Windows; la carpeta no tiene ningún documento |

### Diseño → `07-DESIGN` (4)
| Git | Origen | Destino |
|---|---|---|
| T | `04-DESIGN/AUTHORIZATION/*.md` (4 archivos) | `07-DESIGN/ARCHITECTURE/AUTHORIZATION/` |

### Auditoría y evidencia → `13-AUDIT` (15)
| Git | Origen | Destino |
|---|---|---|
| T | `AUDITORIAS/*.md` (13 archivos, todos de oct-2026) | `13-AUDIT/2026-10-P5-P6-C5/` |
| T | `09-EVIDENCE/MESSAGING-PR15-MERGE-CI.md` | `13-AUDIT/EVIDENCE/` |
| T | `09-EVIDENCE/MESSAGING-DEMO-RUNBOOK.md` | `14-OPERATIONS/RUNBOOKS/` (es un runbook) |

### Operación → `14-OPERATIONS` (3) + renombre de la carpeta
| Git | Origen | Destino |
|---|---|---|
| — | carpeta `14-ANNEXES/` | se renombra `14-OPERATIONS/` (con su `README.md` y `TECHNICAL-DEBT-REGISTER.md`) |
| L | `07-OPERATIONS/ROLLBACK-POR-COMMIT.md` | `14-OPERATIONS/RUNBOOKS/` |

### Plan vigente → `11-IMPLEMENTATION-READINESS` (1)
| Git | Origen | Destino |
|---|---|---|
| L | `14-ROADMAP/WAPSELL-ERP-BPMN-PLAN.md` | `11-IMPLEMENTATION-READINESS/PLAN/ROADMAP/` (vigente: lo cita la spec de Gestión de Desarrollo) |

### Historia → `15-HISTORY` (35)
| Git | Origen | Destino |
|---|---|---|
| T | `14-ROADMAP/ROADMAP-2026-10-21.md` | `15-HISTORY/ROADMAPS/` |
| T | `P0-FOUNDATION.md` … `P6-ANALYTICS.md`, `C1-INFRASTRUCTURE.md` (8 archivos) | `15-HISTORY/FASES-2026-10/` |
| T | `P5-UI-UX-IMPLEMENTATION/` (6), `P6-INTEGRATION/` (6), `P7-WEBSOCKET-REALTIME/` (6) | `15-HISTORY/FASES-2026-10/` (cada carpeta igual) |
| T | `SPRINTS/*.md` (3) | `15-HISTORY/SPRINTS-2026-10/` |
| T | `00-INDICE-CONSOLIDACION-P5-P6-C5.md` | `15-HISTORY/FASES-2026-10/` |

### Gobierno → `00-GOVERNANCE` (2)
| Git | Origen | Destino |
|---|---|---|
| T | `MANIFEST-DOCUMENTACION-WAPSELL.md` | `00-GOVERNANCE/MANIFESTS/` |
| T | `MANIFEST-CONSOLIDACION-TRASLADO-FINAL.md` | `00-GOVERNANCE/MANIFESTS/` |

### Carpetas que quedan vacías y se eliminan (10)
`04-DECISIONS`, `04-DESIGN`, `07-OPERATIONS`, `09-EVIDENCE`, `14-ROADMAP`, `AUDITORIAS`, `SPRINTS`, `P5-UI-UX-IMPLEMENTATION`, `P6-INTEGRATION`, `P7-WEBSOCKET-REALTIME`.

## Enlaces que hay que corregir

Hay 21 documentos que enlazan a rutas que cambian. Se corrigen en el mismo cambio y se vuelve a buscar con `grep` para que no quede ninguna ruta vieja.

| Ruta vieja | Documentos que la citan |
|---|---|
| `P0…P6-*.md`, `C1-INFRASTRUCTURE.md` | 7 |
| `AUDITORIAS/` | 4 |
| `SPRINTS/` | 3 |
| `07-OPERATIONS/` | 2 |
| `MANIFEST-*` | 2 |
| `14-ANNEXES/`, `14-ROADMAP/`, `P6-INTEGRATION/` | 1 cada una |

## Lo que se agrega para que no vuelva a pasar

1. **`README.md` de la raíz**: se actualiza la estructura y se agrega una tabla **«¿Dónde va mi archivo?»**, que se lee antes de guardar cualquier documento.
2. **`README.md` en cada una de las 16 carpetas**: propósito, qué va y qué no, subcarpetas permitidas y convención de nombre.
3. **Convención:** nombres `NN-TEMA[-vX.Y][-AAAA-MM-DD].md` y una cabecera con **Estado**, **Fecha** y **Relación**.
4. **Test guardián** (`docs-structure`): falla si aparece una carpeta fuera de las 16, un archivo suelto en la raíz o un número de carpeta repetido.

## Cómo se aplicó

- Con `git mv` en un PR de solo documentación; el historial de cada archivo se conserva.
- Además: `07-OPERATIONS/OBSERVABILITY/` (2 archivos versionados en `main`) pasó a `14-OPERATIONS/OBSERVABILITY/`.
- Se corrigieron los enlaces de los documentos vigentes (`docs/TRAZABILIDAD/MIGRATION-INDEX.md` y la auditoría Process Platform Fase 0). Los manifiestos e índices viejos conservan las rutas de su época porque describen cómo estaba la documentación en ese momento.
- Los archivos que solo existen en local (`ROLLBACK-POR-COMMIT.md`, `WAPSELL-ERP-BPMN-PLAN.md`, el `.lnk`) se reubican aparte, en la copia de trabajo del Owner.
