# AS-IS — Current Reconciliation

**ID:** WPS-ASIS-CURRENT-RECON-2026-12-13  
**Status:** RECONCILED BY STATIC REPOSITORY REVIEW — PRODUCTION STATE NOT VERIFIED  
**Repository:** `fmonfasani/otrarondamas`  
**Baseline:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`  
**Date:** 2026-12-13  
**Purpose:** establecer un índice AS-IS vigente y señalar qué documentos históricos ya no describen el código actual. No es un TO-BE, no aprueba requisitos y no autoriza cambios.

## 1. Alcance y método

Se contrastaron documentos AS-IS heredados con el árbol, código, manifests, schema, pruebas y workflows de `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`. La revisión es estática salvo donde se identifica evidencia de ejecución documentada por separado.

No se ejecutaron tests, comandos contra PostgreSQL, despliegues ni consultas al VPS en esta reconciliación. No se certifica el estado actual de producción.

### Clasificación de evidencia

| Estado | Qué demuestra | Qué no demuestra |
|---|---|---|
| `VERIFIED BY CODE` | Código/configuración existe en el SHA indicado | Que se ejecute o esté habilitado en producción |
| `TEST DEFINED` | Existe una prueba automatizada | Que haya sido ejecutada o pasada en este trabajo |
| `CI REPORTED` | Existe resultado de CI documentado/consultado | Que todas las protecciones de branch estén configuradas como required |
| `VERIFIED BY EXECUTION — HISTORICAL` | Registro de ejecución anterior con fecha y resultado | Que el comportamiento siga vigente hoy |
| `PRODUCTION NOT VERIFIED` | No se obtuvo evidencia directa actual de runtime/DB/VPS | No debe inferirse el estado de producción |

## 2. Baselines documentales históricos

| Documento | Baseline declarado | Problema actual | Tratamiento |
|---|---|---|---|
| `00-ASIS-OVERVIEW.md` | `066bb91`, 2026-09-25 | Conteos y afirmaciones de cero tests/CI | Snapshot histórico |
| `01-ASIS-PRODUCT.md` | SRC-011 / septiembre | Afirma que Mercado Pago, Membership y Messaging no existen | Parcialmente contradicho por código posterior |
| `02-ASIS-ARCHITECTURE.md` | septiembre | NestJS 10, React 18, React Router 6, Vite 4 | Stack desactualizado |
| `03-ASIS-DATA.md` | septiembre | 42 modelos / 8 enums y estructura anterior | No representa schema actual ni transición T-12 |
| `11-ASIS-QUALITY.md` | septiembre | Cero tests y ausencia de CI | Falso para el repositorio actual |
| `12-ASIS-EVIDENCE.md` | ejecuciones hasta septiembre | Evidencia valiosa, pero no cubre cambios posteriores | Evidencia histórica |
| `15-PROCESS-PLATFORM-F1...` | `669ee89c`, 2026-12-12 | Está 43 commits detrás de `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969` | Draft; revalidar todas las referencias |

El commit `669ee89c` está 43 commits detrás de `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`. No trasladar sus referencias de línea ni sus conclusiones a tareas de implementación sin revalidación.

## 3. Stack y estructura actuales — VERIFIED BY CODE

| Capa | Evidencia actual | Estado |
|---|---|---|
| Monorepo | npm workspaces con `apps/api` y `packages/*` | VERIFIED BY CODE |
| API | NestJS 12, Prisma Client 5.22, PostgreSQL; `apps/api/package.json` | VERIFIED BY CODE |
| Web Wapsell | React 19.2.7, React Router 8.5.3 Framework Mode, Vite 8.4.1; `apps/wapsell-remix/package.json` | VERIFIED BY CODE |
| Node | `apps/wapsell-remix/package.json` declara `node >=22.22.0` | VERIFIED BY CODE |
| API modules | AppModule importa Payments, MercadoPago, ARCA, Inventory, Purchases, Store, Orders, Customers, Membership, BusinessContext, Messaging, Returns, Reports, Audit, PlatformAdmin y Observability, entre otros | VERIFIED BY CODE |
| BPMN design-time | `bpmn-js` y modelos `DevProceso` / `DevProcesoVersion` | VERIFIED BY CODE |
| BPMN runtime | No se encontró `apps/api/src/process-engine/` ni modelos runtime `ProcessDefinition/Instance/Token/Task/Job/Outbox` | NOT PRESENT IN REVIEWED TREE |

No usar documentos genéricos que mencionen Next.js, React Native, React Router 6, Vite 4 o NestJS 10 como descripción del stack vigente sin fuente posterior.

## 4. Identidad, tenancy y autorización

**Existente en código:**
- Modelos y servicios de `User`, `Membership`, `BusinessContext` y resolución de contexto.
- `BusinessContextService` resuelve el User vinculado al Usuario legacy y exige Membership activa.
- La versión V1 rechaza cero Membership activas y también más de una Membership activa; el Business Switch multiempresa no está resuelto en ese flujo.
- Para Customers, el contexto se resuelve desde el registro `Cliente`, no desde el claim legacy del JWT.
- Existe un motor canónico Role → Permission; el código documenta `enforce` como autoridad por defecto tras OR-B4-026.
- `StaffIdentityGuard` separa identidades Customer de rutas internas, salvo rutas públicas o marcadas `@AllowCustomer`.

**Evidencia:** `apps/api/src/business-context/business-context.service.ts`, `apps/api/src/authorization/authorization-engine.ts`, `apps/api/src/auth/guards/staff-identity.guard.ts`, `apps/api/src/app.module.ts`.

**Límites:**
- No describir el repositorio como carente de Membership o BusinessContext.
- No afirmar que el Business Switch multiempresa está completo: el resolver V1 rechaza múltiples Membership activas.
- La sincronización de roles entre `Membership.role` y `Usuario.rol` es transicional y requiere invariantes en todos los caminos de mutación.
- La existencia del motor/guard no demuestra que todos los endpoints estén verificados en producción.

## 5. Tenancy y persistencia

- El schema está en transición T-12: en modelos legacy, `businessId` puede ser el nombre lógico de Prisma mapeado a la columna física `empresaId`; también puede existir un campo transicional ignorado que apunta a la columna física `businessId`.
- No describir el schema como renombrado completamente a `businessId`.
- Existe RLS y un test P18-10 que inspecciona tablas con `empresaId` o `businessId`, exige RLS/policy, comprueba roles `wapsell_app` / `wapsell_system` y realiza pruebas SQL de aislamiento.
- La prueba valida PostgreSQL directamente, no solo el filtro ORM.

**Evidencia:** `apps/api/prisma/schema.prisma`, migraciones T-12, `apps/api/test/integration/p18-10-rls-por-negocio.integration-spec.ts`.

**Límite:** la prueba existe y hay evidencia histórica de CI, pero no se ejecutó en esta reconciliación ni se verificó la configuración RLS de producción.

## 6. Dominios y capacidades que contradicen el AS-IS de septiembre

| Área | Estado actual observado en código | Corrección documental |
|---|---|---|
| Mercado Pago | OAuth por Business, tokens cifrados, checkout real y validación de firma/fetch de estado externo | “Mercado Pago no existe” quedó obsoleto |
| Payments legacy | `PaymentService` y providers legacy/mock siguen separados del flujo real `Pago` / Mercado Pago | No confundir la integración real con el subsistema legacy ni declarar ambos unificados |
| Inventory | Servicio central de stock, reservas, movimientos, lotes y controles de concurrencia en caminos específicos | La descripción de septiembre no refleja las capacidades actuales |
| Locations | Modelo `Ubicacion`, ubicación MAIN y asignación/backfill de lotes existen | Persistencia no equivale a CRUD/gestión operativa completa de múltiples ubicaciones |
| Orders / Fulfillment | Estados y servicios de pedidos ampliados, entregas y movimientos físicos | La ausencia total de entregas quedó obsoleta; validar cada proceso por separado |
| Returns / Refunds | `DevolucionesService` y `OrderRefundsService` implementan circuitos distintos | No asumir política unificada de reembolsos |
| Messaging | Módulo y capacidades de mensajería existen en API/UI | La ausencia total de Messaging quedó obsoleta |
| Platform Admin | Módulo y vistas de administración/insights existen | No tratar la administración de Businesses como inexistente |
| AR / Cuenta corriente | Modelos Deuda/CuentaCorriente existen; no se verificó un lifecycle completo ejecutable | No afirmar que la capacidad está completa solo por el schema |
| Purchases / Suppliers | Código de compras y proveedores existe | OR-B4-017 lo deja fuera del MVP inicial, sin compromiso de evolución |
| Reports / Audit | Módulos y rutas existen | La existencia no demuestra cobertura funcional completa |
| Process Intelligence | `OrderIntegrityService`, event log, reporte y CLI de chequeo existen | Son controles/diagnósticos; no constituyen un motor BPMN runtime |

## 7. Process Platform — límite actual

**Design-time existente:** `DevProceso` / `DevProcesoVersion` en Prisma y editor BPMN mediante `bpmn-js`.

**Process intelligence existente:** `OrderIntegrityService` hace chequeos de solo lectura por Business; event log reconstruye transiciones desde Pedido/AuditLog; CLI genera diagnósticos. No es un worker ni un motor de procesos.

**Runtime BPMN no encontrado:** no existe `apps/api/src/process-engine/` ni se encontraron entidades runtime `ProcessDefinition`, `ProcessInstance`, `ProcessToken`, `ProcessTask`, `ProcessJob`, `ProcessIncident`, `ProcessHistory` o `ProcessOutbox`.

La Process Platform D1/D2 sigue sujeta a los límites registrados en Decision Register §14. No convertir el editor o los controles de proceso en evidencia de un motor runtime.

## 8. Calidad, CI/CD y operación

### Calidad
- Hay suites Jest unitarias e integración en API.
- Hay pruebas específicas de tenancy/RLS, autorización, pagos y procesos.
- Workflows presentes en `.github/workflows/`: B3, B4, backup, deploy, lint, test y verificaciones posteriores.
- El claim histórico “0 tests / no CI” es incorrecto para `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`.

No se ejecutaron suites en esta revisión. La existencia de un workflow no prueba que cada check sea required en branch protection ni que el último run haya pasado.

### Deploy
- `deploy.yml` valida SHA, gates B3/B4 y quality checks, y usa el environment `production`.
- API y web se despliegan secuencialmente; no es un release atómico.
- Las imágenes se construyen en Hetzner; no se demuestra promoción del mismo digest inmutable validado por CI.
- Rollback de aplicación no revierte automáticamente migraciones.
- La configuración de branch protection no fue consultada en esta reconciliación.

### Backups
- `backup.yml` crea dumps PostgreSQL, valida catálogo/checksum y tiene restore drill aislado.
- El workflow usa SSH secrets de Hetzner y admite `workflow_dispatch`; no se observa un guard que restrinja dispatch a `refs/heads/main`, ni un environment protegido para el job. Requiere revisión.
- Los backups descritos se almacenan en el mismo VPS; copia externa independiente y cifrado previo al almacenamiento no están demostrados por el workflow.
- Restore drill de tablas no equivale a recuperación integral de DB + archivos + volúmenes + invariantes de negocio.

### Observabilidad
- Existe `GET /metrics`, deshabilitado por defecto y protegido por token dedicado.
- Prometheus declara scrape de `api:3000/metrics`.
- La integración existe en código/configuración; su activación efectiva y scrape en producción no se verificaron aquí.
- No se identificaron reglas de alertas versionadas ni routing de Alertmanager en el inventario revisado; SLOs operativos aprobados tampoco están demostrados.

## 9. Producción y evidencia de ejecución

| Tema | Estado |
|---|---|
| Código en `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969` | VERIFIED BY CODE (lectura estática) |
| Pruebas automatizadas | TEST DEFINED; no ejecutadas por esta revisión |
| CI | Workflows presentes; runs previos documentados; no se certifica aquí un pipeline completo vigente |
| Producción / VPS / PostgreSQL | NOT VERIFIED en esta revisión |
| Baseline Process Platform 2026-12-13 | Existe reporte que atribuye ejecución read-only al Owner; no fue reejecutado ni validado independientemente |
| Backups / restore | Existe workflow y evidencia histórica; recuperación completa de adjuntos/volúmenes no demostrada |

No inferir despliegue exitoso, integridad actual de datos, activación de variables, roles PostgreSQL, volumen de registros ni disponibilidad de servicios externos a partir del código.

## 10. Acciones de reconciliación documental

| Prioridad | Tema | Acción |
|---|---|---|
| P0 | AS-IS Overview | Sustituir el puntero al baseline de septiembre por este documento; conservar cifras antiguas como histórico |
| P0 | Stack | Actualizar Architecture y docs genéricos a NestJS 12 / Prisma 5.22 / React 19 / React Router 8 / Vite 8 |
| P0 | Payments | Corregir “Mercado Pago no existe”; separar Mercado Pago real de Payment legacy mock |
| P0 | Quality | Corregir “0 tests / no CI”; vincular suites y workflows reales |
| P1 | Identity / Authorization | Reconciliar BusinessContext V1, Membership, Role/Permission, guards y límites multi-membership |
| P1 | Data / Tenancy | Reconciliar schema T-12 dual-column, RLS, FK compuestas y evidencias |
| P1 | Process Platform | Separar editor BPMN, Process Intelligence y runtime BPMN aún no implementado |
| P1 | Operations | Reconciliar deploy, backup, observabilidad, alertas y runbooks contra workflows activos |
| P2 | UI / Branding / Integrations | Revalidar pantallas, canales, integraciones y estados actuales |
| P2 | Historical evidence | Indexar registros de ejecución por fecha y baseline; no presentarlos como runtime actual |

## 11. Reglas de mantenimiento

1. Todo AS-IS debe indicar SHA, fecha, alcance y método.
2. Cada afirmación se clasifica como código, test definido, CI, ejecución histórica o producción verificada.
3. Un test solo se marca ejecutado con salida verificable.
4. Un deploy solo se marca verificado con SHA, entorno, artefacto y smoke evidence.
5. Cambios de schema registran migración, estado de aplicación y baseline de datos.
6. Los documentos viejos no se borran: se etiquetan históricos y se enlazan a la reconciliación vigente.
7. El AS-IS no aprueba el TO-BE ni autoriza implementación.

**Conclusión:** el paquete AS-IS de septiembre de 2026 ya no es una fotografía válida del código actual. Debe conservarse como evidencia histórica y utilizar este documento como índice de reconciliación vigente hasta completar la actualización de cada dominio.
