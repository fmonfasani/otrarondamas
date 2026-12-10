# Wapsell ERP + Process Platform — FASE 0: Auditoría integral y preparación de FASE 1

**Fecha:** 2026-12-07
**Alcance:** FASE 0 completa (auditoría, sin cambios de código) y preparación de FASE 1.
**Baseline auditado:** `fmonfasani/otrarondamas` · `main` · `d8e779771ca8307ed34f309ba708d9ddfd3d207b` (2026-12-07 14:08 -03:00).
**Estado del documento:** AUDITORÍA — no autoriza implementación, cambios de schema, migraciones ni despliegues.

> Convenciones de evidencia: `ruta:línea` del baseline; «CI» = check de GitHub Actions sobre el commit indicado; «local» = ejecutado en esta auditoría (Node 24.14, npm 10.8). Lo que no se pudo comprobar se marca **NO VERIFICADO**.

---

## 0. Bloqueos y decisiones que preceden a todo (requieren al Owner)

Antes de diseñar o implementar el motor hay cuatro condiciones que, según la evidencia, bloquean o contradicen la iniciativa.

| # | Hallazgo | Evidencia | Decisión necesaria |
|---|---|---|---|
| **D1** | **El plan rector prohíbe lo que el motor necesita.** `PLAN-ANDROID-ERP-MODERNIZATION` v0.2 (APROBADO 2026-12-05) excluye en §4.4 y §7: cambios de schema Prisma, migraciones, «nuevas funcionalidades de negocio no necesarias para la modernización» y «rediseño funcional general». Un motor BPMN propio requiere tablas nuevas (definiciones, versiones, instancias, tokens, tareas, jobs, historial). | `fmonfasani/wapsell` `origin/main:docs/PLAN-ANDROID-ERP-MODERNIZATION-v0.1.md` §4.4, §7, §11 | Aprobar una enmienda explícita al plan que habilite el workstream BPMN (schema nuevo **aditivo**, sin tocar tablas existentes) o posponerlo hasta después del cutover. |
| **D2** | **La dirección BPMN está solo PROPUESTA.** `WAPSELL-UPGRADE-ERP-BPMN-001` v0.1 (estado «PROPOSED — technical specification required») dice textualmente que «no autoriza cambios de schema Prisma, migraciones, cambios de contrato API ni despliegue». | `fmonfasani/wapsell` `origin/main:apps/wapsell-remix/UPGRADE-ERP-BPMN-DATA-INTEGRATION.md` (encabezado y §1) | Aprobar la especificación técnica que ese documento pide (este informe propone su contenido en §D). |
| **D3** | **Dos repositorios con el mismo ERP, divergentes.** `otrarondamas/main` despliega a producción; `wapsell/main` es el destino de la migración y aloja el plan y la dirección BPMN. `wapsell/main` **no contiene** a `otrarondamas/main`: difieren 54 archivos de `apps/` y `packages/` (+228/−354) y 17 workflows. El documento BPMN se agregó en `otrarondamas` (#393, `67d7f59f`) y se retiró 5 minutos después: «remove ERP BPMN direction from wrong repository» (`12a7c36a`). | `git diff --stat wapsell/main otrarondamas/main -- apps packages` · `git merge-base --is-ancestor` = diverged | Definir **un** repositorio de implementación para la Process Platform y el mecanismo de sincronización (hoy hay trabajo de producto entrando en ambos). |
| **D4** | **Producción no se despliega desde el 2026-12-04.** Desde #377 (`7a973891`, 2026-12-03) el workflow de deploy corre `npm audit --audit-level=moderate` y bloquea. Todos los deploys posteriores fallaron o se saltaron. Último deploy exitoso: `24fe6ff3` (#380, 2026-12-04 01:00 UTC). **15 commits de `main` no están en producción**, incluido **#394 (React 19 + React Router 8)**: el frontend productivo todavía es el anterior. Los 26 avisos moderados que quedan son de herramientas de desarrollo (jest 29, ESLint 8, Storybook 8.6). | `.github/workflows/deploy.yml:170-171` · `gh run list --workflow "Deploy to Hetzner"` · run del 2026-12-07 17:14 UTC: job «Dependency security audit» = failure, «Deploy API and web to Hetzner» = skipped | Política del gate: auditar solo dependencias de producción (`--omit=dev`) o resolver las versiones mayores pendientes. Mientras tanto, nada de lo que se construya llega a producción. |

**Corrección explícita:** en la entrega del PR #395 se informó que el merge «no desplegaba». Es incorrecto: el deploy corrió y lo bloqueó el gate de auditoría (D4). Producción no cambió.

---

## A. Estado técnico

### A.1 Repositorio y baseline

| Ítem | Valor |
|---|---|
| Repositorio auditado | `fmonfasani/otrarondamas` (el que despliega a producción) |
| Branch / commit | `main` · `d8e77977` |
| Cambios locales | Ninguno en el worktree auditado (checkout limpio, detached en `origin/main`) |
| Repositorio paralelo | `fmonfasani/wapsell` · `main` · `54e17730` — divergente (ver D3) |
| Producción | `24fe6ff3` (#380) — 15 commits atrás (ver D4) |
| Documento rector | `PLAN-ANDROID-ERP-MODERNIZATION-v0.1.md` v0.2 — **solo en el repositorio `wapsell`**; no existe en `otrarondamas` |

### A.2 Stack y versiones (verificadas en `package.json` del baseline)

| Capa | Tecnología | Versión |
|---|---|---|
| Backend | NestJS | `@nestjs/core ^12.0.0` |
| ORM | Prisma | `@prisma/client ^5.22.0` |
| Lenguaje API | TypeScript | `^6.0.0` |
| Tiempo real | Socket.IO | `socket.io ^4.8.3` / `socket.io-client 4.8.4` |
| Tests API | Jest | `^29.5.2` |
| Frontend | React / React DOM | `19.2.7` |
| Framework frontend | React Router Framework Mode | `react-router 8.5.3`, `@react-router/dev 8.5.3` (`apps/wapsell-remix/react-router.config.ts`) |
| Build frontend | Vite | `8.4.1` |
| Datos cliente | TanStack Query / Zod | `^5.55.0` / `^4.6.6` |
| Móvil (fuera de alcance) | React Native | `^0.73.0` (`apps/mobile`) |
| Runtime de contenedor | Node | `node:22-bookworm-slim` (`apps/api/Dockerfile:14,35`) |

No existe ningún motor BPM, librería BPMN ni modelador en las dependencias (verificado por búsqueda en `package.json` de API y panel).

### A.3 Tamaño del sistema (conteo sobre el baseline)

| Métrica | Valor |
|---|---|
| Directorios de módulo en `apps/api/src` | 49 |
| Controladores / endpoints HTTP (`@Get/@Post/@Put/@Patch/@Delete`) | 59 / 417 |
| Modelos Prisma / enums / migraciones | 106 / 33 / 45 |
| Specs unitarias / de integración (archivos) | 103 / 124 |
| Rutas del panel / archivos de test / E2E | 118 / 83 / 4 |

### A.4 Estado de CI y tests

**Local (esta auditoría, sobre el contenido de `main` tras #395):**

| Validación | Resultado |
|---|---|
| `npm ci` limpio | OK, `npm ls` sin problemas |
| Typecheck API (`tsconfig.build.json`) | 0 errores |
| Lint API (read-only) | 0 errores, 428 avisos (igual que antes de #395) |
| Unit API | **800/800** (103 suites) |
| `nest build` | OK |
| Integración con sockets reales (mensajería, pedidos en vivo, seguimiento) | 43/43 |
| `rendimiento-plataforma.integration-spec.ts` | **FALLA en `main`** (3/3: 404 en `/platform-admin/performance`). No está en el filtro de CI. Causa **NO VERIFICADA**. |

**CI sobre `d8e77977`:**

| Check | Resultado |
|---|---|
| API lint/typecheck, Remix quality gates, api-verification (shadow + enforce), B4 enforce/shadow 1-3, b3-tenant-isolation, pre-deployment gates | success |
| Dependency security audit | **failure** → deploy skipped (D4) |
| SonarCloud (rama `main`) | **failure**: `new_reliability_rating` D, `new_security_rating` E (59 issues en código nuevo; ver B.6) |
| Dependabot | failure (×2) |
| Checks requeridos por protección de `main` | `Lint and Type Check`, `api-verification`, `b3-tenant-isolation`, `test (22)` |

**Regresión completa post-merge (`Post-Merge Verification`):** 2026-12-06 en `main`: 1.035 passed, **1 failed** (`p22-rechazo-automatico`), 56 skipped. Ejecuciones previas: 2026-12-03 (rama C3a) falló por falta de memoria del proceso (OOM); 2026-12-04 y 2026-12-05 en verde.

---

## B. Auditoría funcional

### B.1 Inventario de módulos (`apps/api/src`)

| Dominio (arquitectura objetivo §3.2) | Módulos del código | Endpoints |
|---|---|---|
| **Core — identidad y acceso** | `auth` (MFA, registro, Google, comprador, cliente), `membership`, `invitations`, `dossier` (legajo), `authorization` (matriz canónica + roles del negocio), `authorizations` (autorizaciones del Owner, D-06), `business-context`, `users`, `tenants` | auth 11 + mfa 9 + registro 5 + comprador 13+4 + cliente 4 · memberships 9 · invitaciones 7 · legajo 8+6 · autorizaciones 1 |
| **Core — plataforma** | `platform-admin`, `admin`, `design-system`, `performance`, `metrics`, `observability`, `health`, `pedidos-wapsell` | platform-admin 24 · admin 7 · metrics 10 · pedidos-wapsell 2 |
| **ERP — catálogo y precios** | `catalog`, `offers`, `loyalty` | productos 11 · jerarquía 3 · precios 2 · ofertas 3 · reglas-fidelización 4 |
| **ERP — ventas y pedidos** | `sales`, `orders` (incl. `deliveries`, `order-deadline`), `cart`, `store` | ventas 6 · pedidos 11 · entregas 5 · cart 6 |
| **ERP — pagos y caja** | `payments` (incl. Mercado Pago por negocio), `cash-register`, `arca` (CUIT) | pagos 12 · cobros/mercadopago 5 · caja 8 · negocio/cuit 3 |
| **ERP — inventario y compras** | `inventory`, `purchases` | inventario 9 · compras (rutas en controlador sin prefijo) |
| **ERP — devoluciones** | `devoluciones`, `refunds` (cola **desconectada**) | devoluciones 11 |
| **ERP — reportes y auditoría** | `reports`, `auditoria`, `audit`, `analytics` | reportes 1 · auditoria 3 · audit-logs 4 · analytics 9 |
| **Mensajería** (fuera del alcance de notificaciones de esta iniciativa) | `messaging`, `alerts`, `customer-notices`, `notifications`, `sms-notifications`, `email` | messaging 40+17 |
| **Experiencia de cliente** | `explorer`, `store`, `negocio` (marca, ubicación, envíos) | explorar 3 · negocio 3+5+4+2 |
| Infraestructura sin uso | `kafka` (no importado por `app.module` ni por ningún archivo) | — |

### B.2 Capacidades por estado

Clasificación con evidencia. «Verificada» = existe y tiene tests de integración que pasan en CI o localmente.

| Capacidad | Estado | Evidencia |
|---|---|---|
| Aislamiento por negocio (RLS + extensión de alcance) | EXISTENTE Y VERIFICADA | `p18-10-rls-por-negocio`, `tenant-isolation`, `b3-tenant-isolation` (CI) |
| Autorización por permiso canónico (motor en enforce) | EXISTENTE Y VERIFICADA | `authorization/authorization-engine.ts`, B4 enforce/shadow (CI) |
| Roles del negocio + comparación en sombra (OR-B4-060 C1) | EXISTENTE Y VERIFICADA, **no decide aún** | `authorization/business-roles.ts`, `p29-roles-del-negocio` |
| Asignación de roles y delegación al Admin (C2) | EXISTENTE Y VERIFICADA | `membership/role-grants.ts`, `s-v1-02-team-invitations` |
| Pedidos a Wapsell (C3a) / diseño de roles (C3b) | EXISTENTE Y VERIFICADA | `p30-pedidos-a-wapsell`, `p31-diseno-de-roles` |
| Venta presencial + cobro (idempotente, sin sobrecobro) | EXISTENTE Y VERIFICADA | `sales/sales.service.ts` `createPayment`; `s-v1-07-sales-http` SV7-H-14d/e |
| Caja: apertura, movimientos, arqueo, cierre, serialización | EXISTENTE Y VERIFICADA | `cash-register/cash-lock.ts`; `s-v1-13-cash-http` |
| Ciclo de pedido (recibido → entregado) | EXISTENTE CON DEFECTOS | `orders/order-states.ts`; ver P-01, P-02 |
| Rechazo automático a los 3 minutos + reembolso | EXISTENTE CON DEFECTOS (intermitente) | `orders/order-deadline.service.ts`; `p22` falló 2026-12-06 (P-03) |
| Entrega con repartidor y código | EXISTENTE Y VERIFICADA | `orders/deliveries.service.ts`; `p25-repartidores`, `p24-seguimiento-pedido` |
| Entrega parcial (`PARCIALMENTE_ENTREGADO`) | DOCUMENTADA, NO IMPLEMENTADA | `order-states.ts:11-13` (inalcanzable) |
| Devoluciones con reembolso en efectivo | EXISTENTE Y VERIFICADA | `devoluciones.service.ts`; `p3-2-devoluciones` |
| Reembolso automático por cola | EXISTENTE PERO NO CONECTADA | `app.module.ts:45,97` «DEFERRED: schema mismatch - post-MVP» |
| Reembolso por medios no efectivo | EXISTENTE PERO PARCIAL (queda `PENDIENTE_MANUAL`) | `devoluciones.service.ts:637-684` |
| Compras a proveedores (borrador → recibida) | EXISTENTE, **NO VERIFICADA en esta auditoría** | `EstadoCompra` en schema; módulo `purchases` |
| Autorización del Owner para arqueo con diferencia (D-06) | EXISTENTE Y VERIFICADA; umbral D-05 **sin confirmar** | `cash-register.service.ts` (comentarios D-05/D-06); `s-v1-13` CH-19/23 |
| ARCA / CUIT | EXISTENTE Y VERIFICADA | `p27-identidad-arca` |
| Facturación electrónica | NO EXISTENTE | Sin módulo de emisión de comprobantes fiscales |
| Panel de rendimiento de plataforma | EXISTENTE CON DEFECTOS (test falla) | `rendimiento-plataforma` 404 (causa NO VERIFICADA) |
| Paquetes `ui-kit` y `design-system` | EXISTENTE PERO SIN USO | Ninguna app los importa |
| Motor BPMN, modelador, repositorio de procesos | NO EXISTENTE | Sin dependencias ni código |

### B.3 Problemas funcionales verificados

| ID | Problema | Clase | Evidencia | Causa raíz |
|---|---|---|---|---|
| **P-01** | Dos fuentes de verdad para las transiciones del pedido. La tabla `NEXT_STATES` no tiene ninguna transición hacia `ASIGNADO` y su comentario dice que no se alcanza; pero `DeliveriesService.assign()` escribe `ASIGNADO` con su propia lista `ASSIGNABLE`. | Diseño de proceso | `orders/order-states.ts:10-24` vs `orders/deliveries.service.ts:84-111` | La asignación de repartidor (Fase 5, OR-B4-054) se agregó sin actualizar la máquina de estados central. El cambio está protegido (compare-and-set + auditoría): **no hay falla de comportamiento comprobada**, hay inconsistencia de modelo. |
| **P-02** | `PARCIALMENTE_ENTREGADO` existe en el enum pero ninguna transición lleva a él. | Funcionalidad faltante | `order-states.ts:22`, `ORDER_TRANSITIONS` en `dto/update-order-status.dto.ts:6-14` | Pendiente de la especificación de fulfillment detallado (R8-ORD-002 §14). |
| **P-03** | En la regresión del 2026-12-06, tras el rechazo automático el cliente no recibió el aviso «Te devolvimos $…». Pasó el 2026-12-05. | Integración (intermitente) | Post-Merge Verification 2026-12-06: `p22-rechazo-automatico.integration-spec.ts:158` | **NO VERIFICADA.** Hipótesis a probar: el aviso depende de un barrido asíncrono (15 s) y la prueba tiene una ventana de 90 s. |
| **P-04** | La cola de reembolsos automáticos está comentada; los reembolsos que no son en efectivo quedan `PENDIENTE_MANUAL`. | Funcionalidad faltante | `app.module.ts:97`; `devoluciones.service.ts:662-684` | «Schema mismatch» declarado en el propio código; no se investigó más en esta fase. |
| **P-05** | `findAll` de ventas paginaba antes de filtrar por estado de cobro. | Lógica de negocio | Corregido en #344 (`sales.service.ts`) | Estado de cobro derivado, filtrado en memoria. **Resuelto.** |
| **P-06** | Cobros y devoluciones en efectivo podían entrar con la caja «En arqueo» y quedar fuera del cuadre. | Lógica de negocio / integridad | Corregido en #350 (`cash-lock.ts`) | Caminos de escritura sin el bloqueo de la fila de caja. **Resuelto.** |
| **P-07** | Un doble clic en «Cobrar» generaba dos pagos; dos cobros simultáneos podían superar el total. | Integridad | Corregido en #351 | Sin clave de idempotencia y saldo validado fuera de la transacción. **Resuelto.** |

### B.4 Problemas técnicos verificados

| ID | Problema | Evidencia | Impacto |
|---|---|---|---|
| **T-01** | Deploy bloqueado desde 2026-12-04 por el gate de auditoría (D4). | `deploy.yml:170-171` | **Crítico:** nada llega a producción. |
| **T-02** | SonarCloud en rojo en `main`: seguridad E, confiabilidad D (código nuevo). Incluye 3 BLOCKER en `nginx/Dockerfile:24-32` (claves autofirmadas generadas dentro de la imagen), `npx` sin pin en scripts, acciones de GitHub sin SHA en `deploy.yml:289,302`. | API de SonarCloud, rama `main` | Alto (higiene). Las claves de nginx son placeholders autofirmados: el riesgo real depende de si producción usa esta imagen sin certificados montados — **NO VERIFICADO**. |
| **T-03** | Seis temporizadores independientes con `setInterval` en el proceso de la API: `order-deadline` (15 s), `arca`, `dossier`, `messaging-alerts`, `analytics`, `search-log`. | `grep setInterval` en `apps/api/src` | Funciona con una sola instancia. Con varias instancias cada barrido correría en paralelo; hoy cada uno depende de compare-and-set para no duplicar efectos. |
| **T-04** | La regresión completa a veces se queda sin memoria (OOM). | Post-Merge 2026-12-03 | Medio: resultados de regresión no confiables. |
| **T-05** | `rendimiento-plataforma` falla en `main` y está fuera del filtro de CI. | Local | Bajo; muestra que hay suites que el CI no corre. |
| **T-06** | Código muerto o desconectado: `kafka`, `refunds` (cola), `ui-kit`, `design-system` (paquetes sin consumidores), modelo legacy `RoleTemplate/CapabilityGrant` (OR-B2-001) conviviendo con `RolNegocio`. | Ver B.2 | Medio: confunde el descubrimiento de procesos. |
| **T-07** | Nombres mezclados `empresaId` / `businessId` para el mismo concepto. | `schema.prisma`; documentado en WAPSELL-UPGRADE-ERP-BPMN-001 §2.3 | Riesgo para cualquier migración de datos. |
| **T-08** | Pares de módulos con nombres parecidos: `audit`/`auditoria`, `authorization`/`authorizations`, `tenants`/`business`/`negocio`, `notifications`/`sms-notifications`/`customer-notices`. | Listado de `src/` | **Candidatos** a duplicación: NO VERIFICADO si hay lógica repetida. `authorization` (permisos) y `authorizations` (autorizaciones del Owner D-06) son responsabilidades distintas. |

### B.5 Riesgos

| Riesgo | Probabilidad | Impacto | Tratamiento |
|---|---|---|---|
| Construir el motor sobre un repositorio que no despliega (D3/D4) | Alta | Alto | Resolver D3 y D4 antes de FASE 2 |
| El motor duplica reglas que ya están en los servicios (`NEXT_STATES`, `cash-lock`) | Media | Alto | El motor orquesta y llama a contratos; las invariantes quedan en los servicios (ver D.3) |
| Pasar a BPMN un proceso con P-01 sin corregir → el diagrama contradice al código | Alta | Medio | Corregir P-01 en el servicio antes de modelarlo |
| Efectos externos (Mercado Pago, ARCA) fuera de la transacción de PostgreSQL | Alta | Alto | Patrón outbox + idempotencia + compensación (ver D.10) |
| Encendido de OR-B4-060 pendiente: dos modelos de permisos en paralelo | Media | Medio | El motor usa el motor canónico vigente; no agrega un tercero |

### B.6 Dependencias

1. D1, D2 (decisiones de gobierno) → habilitan cualquier tabla nueva.
2. D3 (repositorio) → define dónde se implementa.
3. D4 (gate de deploy) → condiciona la verificación en producción.
4. Encendido de OR-B4-060 → define quién puede ejecutar cada tarea humana.
5. Decisiones abiertas de caja (D-05 umbral) → condicionan las reglas del proceso de caja.

---

## C. Auditoría BPM

### C.1 Catálogo de procesos (descubiertos en el código)

| Código | Proceso | Implementación actual | Estado |
|---|---|---|---|
| PR-01 | **Order to Cash (pedido online)** | `orders` + `order-deadline` + `deliveries` + `payments` + `sales` | Máquina de estados explícita + barrido temporizado |
| PR-02 | **Return to Refund (devolución)** | `devoluciones` (+ `refunds` desconectado) | Transiciones por compare-and-set en el servicio |
| PR-03 | **Cash Management (turno de caja)** | `cash-register` + `authorizations` | Estados en `Caja.estado`, bloqueo de fila |
| PR-04 | Venta presencial (POS) | `sales` | Lineal: cotizar → vender → cobrar |
| PR-05 | Procure to Pay (compras) | `purchases` | `EstadoCompra` — NO VERIFICADO en detalle |
| PR-06 | Alta de negocio (tenant provisioning) | `auth/signup`, `platform-admin/create-business` | Función idempotente única |
| PR-07 | Alta de colaborador | `invitations` → `dossier` (aprobación/rechazo) → `membership` | Estados de legajo PENDIENTE/APROBADO/RECHAZADO |
| PR-08 | Pedidos a Wapsell | `pedidos-wapsell` | ABIERTO → EN_CURSO → RESUELTO/RECHAZADO |
| PR-09 | Checkout con pago previo | `EstadoCheckout` PENDIENTE/PAGADO/VENCIDO | NO VERIFICADO en detalle |
| PR-10 | Verificación de identidad ARCA | `arca`, barrido periódico | Barrido temporizado |

### C.2 Reglas de negocio y excepciones relevantes (con fuente)

- **OR-B4-049:** el stock sale del negocio en el primer paso a `EN_CAMINO` o `ENTREGADO`. Una entrega fallida lo devuelve, pero sigue reservado (`order-states.ts:38-46`).
- **OR-B4-055:** un pedido pagado que no se acepta en 3 minutos se rechaza solo y se reembolsa (`order-deadline.service.ts:18-23`).
- **RF-09:** todo cobro en efectivo se refleja en la apertura de caja vigente, en la misma transacción. Con la caja en arqueo solo se acepta el cierre (#350).
- **D-05 (sin confirmar):** umbral de diferencia de arqueo de $5.000, con comparación estricta `>`. **D-06:** una diferencia por encima del umbral requiere la autorización del Owner antes del cierre.
- **OR-B4-035:** reglas de devolución (ventana de días, cambio en lugar de reembolso, reembolso por medio de pago original).
- **OR-B4-060:** los permisos los decide el motor canónico. Los roles del negocio están en sombra hasta el encendido.

### C.3 Brechas BPM

1. **No hay una representación única del proceso:** las reglas de flujo están repartidas entre tablas de transición, `updateMany` condicionales y barridos.
2. **Los temporizadores no tienen un mecanismo común** (T-03).
3. **Las tareas humanas no tienen bandeja.** «Pedidos en vivo», la bandeja de devoluciones y la caja son pantallas propias de cada módulo.
4. **Ningún proceso tiene una instancia con identidad propia:** el «proceso» es el registro de negocio (Pedido, DevolucionCliente) y su campo `estado`.
5. **La compensación es ad hoc:** el reembolso del rechazo automático es código específico de ese caso.

---

## D. Arquitectura de Wapsell Process Platform (propuesta para aprobar)

### D.1 Componentes y responsabilidades

| Componente | Responsabilidad | No debe |
|---|---|---|
| **Process Repository** | Definiciones, versiones (borrador/publicada), BPMN XML, metadatos, hash, trazabilidad | Ejecutar |
| **Process Designer** (ruta nueva en `apps/wapsell-remix`, área Plataforma y Negocio) | Editar BPMN XML, validar, comparar versiones | Guardar lógica de negocio en el cliente |
| **Runtime Engine** (módulo NestJS `process-engine`) | Instancias, tokens, transiciones, jobs, temporizadores, incidentes, historial | Escribir en tablas de Ventas, Inventario, Pagos o Caja |
| **ERP Service Registry** | Catálogo tipado de capacidades (`orders.confirm`, `cash.registerMovement`, …) con contrato, permiso, idempotencia, transaccionalidad | Exponer SQL o código arbitrario |
| **Task Service** | Tareas humanas: asignación por permiso canónico, plazo, reclamo, completado | Saltearse el motor de autorización |
| **Diagnostics / Impact Analyzer** | Validación estructural y semántica, mapeo tarea→capacidad, análisis de impacto | Afirmar ejecutabilidad sin validación |
| **Deployment Manager** | Ciclo de vida Draft → Retired, promoción por hash, activación por negocio | Modificar versiones publicadas |
| **Monitoring** | Instancias, tareas vencidas, incidentes, métricas por negocio | Exponer datos de otro negocio |

### D.2 Límites arquitectónicos

- **Un solo backend (NestJS) y una sola base (PostgreSQL vía Prisma).** El motor es un módulo más del monolito modular. Nada de BPM externo, de otra base ni de micro-frontends.
- **El motor gobierna la orquestación; los módulos ERP conservan las invariantes.** Ejemplo: `NEXT_STATES` y `cash-lock` siguen siendo la autoridad. La tarea `orders.confirm` llama a `OrdersService`, que valida la transición.
- **El motor no importa repositorios Prisma de los módulos ERP.** Solo llama capacidades registradas.
- **Sin IA en el MVP.**

### D.3 Modelo de datos (propuesta aditiva — requiere D1/D2)

Tablas nuevas, todas con `businessId` (o `NULL` = definición global de Wapsell), RLS por negocio y referencias compuestas con `Restrict` (ADR-DAT-019/020):

| Tabla | Campos clave |
|---|---|
| `ProcessDefinition` | `id`, `businessId?`, `key`, `nombre`, `dominio` |
| `ProcessVersion` | `id`, `definitionId`, `version`, `estado` (DRAFT…RETIRED), `bpmnXml`, `hash` (SHA-256 del XML canónico), `publishedAt`, `publishedBy` — **inmutable una vez publicada** |
| `ProcessActivation` | `businessId`, `definitionId`, `versionId`, `ambiente` (PREPROD/PROD), `activadaPor` |
| `ProcessInstance` | `id`, `businessId`, `versionId` (fijo para toda la vida), `businessKey` (p. ej. pedidoId), `estado`, `variables` (JSON validado por esquema), `startedAt`, `endedAt` |
| `ProcessToken` | `instanceId`, `elementId`, `estado`, `version` (compare-and-set) |
| `ProcessTask` | `instanceId`, `elementId`, `tipo` (USER/SERVICE), `estado`, `permisoRequerido`, `asignadoA?`, `venceAt`, `idempotencyKey` |
| `ProcessJob` | `instanceId`, `tipo` (TIMER/SERVICE/RETRY), `dueAt`, `intentos`, `lockedBy`, `lockedUntil` |
| `ProcessIncident` | `instanceId`, `elementId`, `error`, `estado` |
| `ProcessHistory` | Transiciones append-only: quién, cuándo, de qué a qué, `versionHash` |
| `ProcessOutbox` | Efectos externos pendientes, con `idempotencyKey` |

### D.4 Diseño del runtime

- **Subconjunto inicial (perfil «Wapsell Profile 0.1»):** Start Event, End Event, Sequence Flow, User Task, Service Task, Exclusive Gateway y variables. Timer Event entra en la segunda ola, porque PR-01 lo necesita.
- **Avance de tokens transaccional:** cada paso es una transacción de PostgreSQL que bloquea el token con `SELECT … FOR UPDATE`, ejecuta la capacidad, registra el historial y deja el siguiente token o job. Es el mismo patrón que ya usan `cash-lock` y `createPayment`.
- **Worker de jobs único** que reemplace progresivamente los seis `setInterval` (T-03). Reclama trabajo con `FOR UPDATE SKIP LOCKED`, usa `lockedUntil` como lease y es seguro con varias instancias.
- **Recuperación:** al arrancar, los jobs con lease vencido vuelven a la cola. Como todo el estado está en la base, ningún reinicio pierde instancias.
- **Reintentos:** política por capacidad (máximo de intentos y espera), siempre con `idempotencyKey` por tarea. Cuando se agotan, el job pasa a `ProcessIncident`.

### D.5 Catálogo inicial de servicios ERP (contratos sobre servicios que ya existen)

| Código | Servicio actual | Permiso | Idempotencia | Transacción |
|---|---|---|---|---|
| `orders.confirm` | `OrdersService` (transición RECIBIDO→CONFIRMADO + reserva de stock) | `ORDER_CONFIRM` | Por estado (compare-and-set) | Local |
| `orders.cancel` | `OrdersService` | `ORDER_CANCEL` | Por estado | Local |
| `orders.assignCourier` | `DeliveriesService.assign` | `ORDERS_MANAGE` | Por estado | Local |
| `orders.refund` | `OrderRefundsService` | sistema | Requiere clave | **Externa** (Mercado Pago) → outbox |
| `sales.registerPayment` | `SalesService.createPayment` | `PAYMENTS_REGISTER` | `idempotencyKey` (#351) | Local + caja |
| `cash.registerMovement` | `CashRegisterService` | `CASH_EXPENSE` | Por diseñar | Local con `cash-lock` |
| `returns.authorize / receive / refund` | `DevolucionesService` | `REFUNDS_MANAGE` / `RETURNS_RECEIVE` | Por estado | Local / externa |

Cada contrato del registro declara: id estable, dominio, versión, esquema de entrada y salida (Zod o class-validator), permiso canónico, idempotencia, transaccionalidad, errores tipados y compatibilidad.

### D.6 Seguridad y multi-tenancy

- `businessId` siempre sale de `BusinessContextService`, nunca del cliente.
- Instancias, tareas, variables e historial con RLS. El worker usa el cliente de sistema solo para reclamar jobs y ejecuta cada job dentro de `forCompany(businessId)`.
- Cada Service Task se ejecuta con la identidad de quien la disparó o, en las tareas automáticas, con una identidad de sistema auditada. El permiso se valida con el motor canónico (`hasCanonicalPermission`).
- Las definiciones globales (`businessId NULL`) las edita solo Wapsell (`PLATFORM_*`). Las de un negocio siguen «el Owner asigna, Wapsell diseña» (OR-B4-060).

### D.7 Versionado

Las versiones publicadas son inmutables y se identifican por su hash. Una instancia queda atada para siempre a la versión con la que arrancó. Pasar instancias a otra versión es una operación explícita y auditada. Volver a una versión anterior solo cambia qué versión usan las **instancias nuevas**; no deshace operaciones de negocio ya hechas.

### D.8 Preproducción

Ambiente aislado, con su base y sus datos de prueba. Se promueve la versión exacta, identificada por su hash, y no se edita nada entre ambientes. Hoy **no existe un ambiente de preproducción para el panel**: `wapsell` tiene un workflow «Staging real-browser smoke», con fallas el 2026-12-07, y su estado está **NO VERIFICADO**.

### D.9 Producción

Activación por negocio, con un interruptor por definición que permite volver a la lógica anterior sin deploy, igual que `BUSINESS_ROLES_SHADOW` en OR-B4-060. Monitoreo de incidentes y tareas vencidas.

### D.10 Recuperación y rollback

- **Fallas a mitad de camino:** un efecto externo exitoso seguido de una falla antes de persistir se resuelve con outbox + `idempotencyKey`. El reintento consulta al proveedor antes de repetir.
- **Compensación:** se declara por capacidad (por ejemplo, `orders.refund` compensa `sales.registerPayment` externo).
- **Rollback de versión:** afecta solo a las instancias nuevas. Las que están en curso se conservan o se migran de forma explícita.

---

## E. Roadmap

| Fase | Entregables | Depende de | Complejidad | Criterio de aceptación |
|---|---|---|---|---|
| **F0** (este documento) | Baseline, inventario, defectos, catálogo, arquitectura | — | — | Decisiones D1–D4 tomadas por el Owner |
| **F0.5 — Desbloqueo** | Gate de deploy razonable (D4); repositorio único (D3); causa de P-03 y del 404 de rendimiento | D3, D4 | Baja | Deploy de `main` en verde; producción = `main` |
| **F1** | BPMN 2.0 XML AS-IS y TO-BE de PR-01/02/03; requerimientos; matriz de trazabilidad (regla → código → test) | D1, D2 | Media | Cada elemento del diagrama apunta a código y a un test existente o a un faltante declarado |
| **F2** | Módulo `process-engine`: tablas, perfil 0.1, worker, historial, recuperación | F1, D1 | Alta | Tests de concurrencia, reinicio e idempotencia del motor; nada toca módulos ERP |
| **F3** | PR-01 de punta a punta, en sombra primero (el motor ejecuta en paralelo y compara, como OR-B4-060) y después activado por negocio | F2 | Alta | Paridad con el comportamiento actual en `p22`, `p25` y `p24`; cero diferencias en sombra |
| **F4** | Modelador en `apps/wapsell-remix` (área Plataforma) | F2 | Media-alta | Importa y exporta BPMN XML sin pérdida; valida contra el perfil 0.1 |
| **F5** | Diagnóstico, impacto y registro completo | F3 | Media | Detecta tareas sin capacidad y permisos insuficientes |
| **F6–F8** | Preproducción, producción, expansión (P2P, provisioning) | F5 + ambiente de preproducción | Alta | Según §3.8 del pedido |

**Primeros incrementos implementables (cuando se aprueben D1–D4):**
1. Corregir P-01 (unificar `ASSIGNABLE` dentro de `NEXT_STATES`). Es un cambio chico, en el servicio y con tests, y es requisito para modelar PR-01.
2. Diagnosticar P-03 (aviso de reembolso intermitente).
3. Spike del perfil 0.1 en el motor: un proceso de prueba con Start → Service Task → Exclusive Gateway → User Task → End, sin tocar el ERP.

---

## F. Primeros tres procesos

Selección por evidencia: **PR-01** (más estados, defectos P-01/P-02/P-03 y el único con temporizador), **PR-02** (transversal ventas → pagos → inventario → caja, con la capacidad P-04 desconectada) y **PR-03** (integridad financiera, con decisiones D-05/D-06 abiertas). Procure to Pay queda cuarto porque su estado está NO VERIFICADO.

> Los diagramas siguientes son **bocetos en notación de flujo** de cada proceso. El BPMN 2.0 XML ejecutable es un entregable de FASE 1.

### F.1 PR-01 — Order to Cash (pedido online)

**Objetivo:** que un pedido pagado se acepte o se rechace en plazo, se prepare, se entregue y quede cobrado, con stock y dinero consistentes.
**Actores:** cliente, tienda (permisos `ORDER_CONFIRM` y `ORDERS_MANAGE`), repartidor (`DELIVERIES_OWN`), sistema (temporizador).

**AS-IS:**

```mermaid
flowchart LR
  S((Pedido pagado<br/>RECIBIDO)) --> T{{Timer 3 min<br/>aceptarAntes}}
  S --> A[Tienda acepta<br/>orders.confirm<br/>reserva stock]
  T -->|vence sin aceptar| R[Rechazo automático<br/>CANCELADO]
  R --> RF[Reembolso<br/>orders.refund]
  RF --> AV[Aviso al cliente]
  A --> P[EN_PREPARACION<br/>opcional]
  A --> L[LISTO]
  P --> L
  L --> G{¿Envío o retiro?}
  G -->|envío| AS[Asignar repartidor<br/>ASIGNADO<br/>fuera de NEXT_STATES]
  AS --> C[EN_CAMINO<br/>stock sale]
  G -->|retiro| E((ENTREGADO<br/>stock sale))
  C -->|código ok| E
  C -->|falla| F[ENTREGA_FALLIDA<br/>stock vuelve, reservado]
  F --> C
  F --> X((CANCELADO))
```

**Problemas:** P-01 (`ASIGNADO` fuera de la máquina de estados), P-02 (sin entrega parcial), P-03 (aviso de reembolso intermitente), T-03 (temporizador en un `setInterval` propio).
**TO-BE:** el mismo flujo. `ASIGNADO` entra en `NEXT_STATES`, el temporizador pasa a ser un Timer Boundary Event sobre la User Task «Aceptar pedido», y el reembolso pasa a ser una Service Task con outbox e idempotencia.
**Reglas:** OR-B4-049, OR-B4-055, OR-B4-053 (pedido único), OR-B4-056 (venta nacida de pedido).
**Módulos:** `orders`, `payments`, `sales`, `inventory`, `customer-notices`.
**Servicios existentes:** `OrdersService`, `DeliveriesService`, `OrderRefundsService`, `OrderDeadlineService`.
**Servicios faltantes:** contrato registrado `orders.*`; entrega parcial (P-02, requiere especificación).
**Cambios de código:** P-01 (chico); registrar las capacidades; retirar `OrderDeadlineService` cuando el motor esté activado.
**Pruebas:** `p22`, `p23`, `p24` y `p25` como paridad, más las nuevas de reinicio en medio del temporizador y de doble disparo.
**Riesgos:** reembolso duplicado si falla la idempotencia; aceptar justo cuando vence el plazo (carrera, cubierta hoy por compare-and-set).
**UAT:** un pedido no aceptado en 3 minutos se rechaza **una sola vez** y se reembolsa **una sola vez**, aunque la API se reinicie a mitad de camino.

### F.2 PR-02 — Return to Refund (devolución)

**Objetivo:** que una devolución autorizada termine con la mercadería ingresada (o descartada) y el dinero devuelto por el medio correcto.
**Actores:** cliente («Mis compras»), vendedor (registra), Owner/Admin (autoriza y reembolsa), gestor de stock (recibe e inspecciona).

**AS-IS:**

```mermaid
flowchart LR
  S((SOLICITADA)) -->|Owner/Admin| AU[AUTORIZADA]
  S -->|cancelar con motivo| X((ANULADA))
  AU -->|gestor de stock| RE[RECIBIDA<br/>inspección]
  RE --> G{¿Resultado?}
  G -->|vuelve a venta| ST[Stock al lote original]
  G -->|descarte| DS[Sin stock]
  G -->|rechazo tras inspección| RJ[Producto vuelve al cliente]
  ST --> M{¿Medio de pago?}
  DS --> M
  M -->|efectivo| EF[Reembolso desde caja abierta<br/>cash-lock]
  M -->|otros| PM[PENDIENTE_MANUAL]
  EF --> P((PROCESADA))
  PM --> P
```

**Problemas:** P-04 (la cola de reembolsos automáticos está desconectada y los medios que no son efectivo se resuelven a mano), sin plazo para la autorización y sin bandeja de tareas.
**TO-BE:** User Tasks «Autorizar» y «Recibir e inspeccionar» con plazo. Service Task de reembolso por medio de pago, con outbox. El caso manual pasa a ser una User Task explícita, con plazo y responsable, en lugar de quedar en un estado.
**Reglas:** OR-B4-035 (ventana, cambio, varios medios, regla 11 del gestor de stock), RF-09.
**Módulos:** `devoluciones`, `sales`, `inventory`, `cash-register`, `payments`.
**Servicios faltantes:** reembolso automático por Mercado Pago (P-04: hay que investigar el «schema mismatch» antes de proponer nada).
**Pruebas:** `p3-2-devoluciones` como paridad, más reembolso duplicado y caja en arqueo.
**UAT:** una devolución con pago mixto devuelve cada parte por su medio, y ninguna parte se devuelve dos veces.

### F.3 PR-03 — Cash Management (turno de caja)

**Objetivo:** que cada turno cierre con el efectivo esperado igual al contado, o con la diferencia autorizada.
**Actores:** vendedor o cajero (abre, registra y arquea), persona entrante (confirma el arqueo), Owner (autoriza la diferencia).

**AS-IS:**

```mermaid
flowchart LR
  C0((CERRADA)) -->|abrir, monto inicial| A[ABIERTA]
  A -->|movimientos, cobros y devoluciones en efectivo<br/>con cash-lock| A
  A -->|arqueo, saliente ≠ entrante| Q[EN_ARQUEO<br/>sin movimientos]
  Q -->|nuevo arqueo| Q
  Q --> G{¿Diferencia > umbral D-05?}
  G -->|no| CL((CERRADA))
  G -->|sí| AU[Autorización del Owner D-06]
  AU --> CL
```

**Problemas:** el umbral D-05 no está confirmado, y una autorización pendiente no tiene plazo ni aviso. Ya corregidos: P-06 (serialización) y P-07 (idempotencia de cobros).
**TO-BE:** el turno pasa a ser una instancia de proceso con User Task «Autorizar diferencia», con plazo y escalamiento. Las reglas de umbral se vuelven configurables por negocio **solo cuando se decida D-05**.
**Módulos:** `cash-register`, `authorizations`, `sales`, `devoluciones`.
**Pruebas:** `s-v1-13-cash-http` como paridad (CH-18b/c, CH-19, CH-23).
**UAT:** un cierre con diferencia mayor al umbral no se completa sin autorización, y un cobro en efectivo durante el arqueo se rechaza.

---

## Anexo — Comandos ejecutados (FASE 0)

```
git fetch && git switch --detach origin/main      # d8e77977
npm ci; npm ls; npm audit                          # worktree dependabot (contenido = main)
npx tsc --noEmit -p apps/api/tsconfig.build.json   # 0 errores
npm run lint --workspace=@otrarondamas/api         # 0 errores / 428 avisos
node --experimental-vm-modules jest                # 800/800
npm run build (apps/api)                           # OK
jest --config test/jest-e2e.json messaging-alerts messaging-participation p23 p24   # 43/43
gh run list / gh api check-runs / SonarCloud API   # estado de CI, deploy y calidad
git diff --stat wapsell/main otrarondamas/main     # divergencia (D3)
```

---

## Adenda 1 (2026-12-07) — Diagnóstico del pipeline, comparación de repositorios y contraste del informe

Autorizado por el Owner: diagnóstico del pipeline (con revisión de seguridad) y comparación de repositorios. No se modificó código, pipeline ni schema.

### A1.1 Diagnóstico del gate de deploy (D4)

| Auditoría sobre el lockfile de `otrarondamas/main` (`d8e77977`) | Resultado |
|---|---|
| `npm audit --omit=dev` (dependencias de producción) | **0 avisos** |
| `npm audit` (completa) | 28 nodos afectados, que vienen de **3 avisos raíz** |

| Aviso | Paquete y versión | Quién lo trae | ¿Corre en el build de la imagen? | ¿Llega a la imagen final? | Explotabilidad |
|---|---|---|---|---|---|
| GHSA-c6wh (moderado) | `glob` 7.2.3 | jest (`@jest/reporters`, `jest-config`, `jest-runtime`, `test-exclude`), `rimraf` (ESLint 8) | No: solo en tests y lint de CI | No (`--omit=dev`) | Requiere controlar los patrones `ignore` o la ruta de trabajo; en CI vienen del repositorio |
| GHSA-w5hq (moderado) | `uuid` 9.0.1 | Storybook 8.6 (`ui-kit`). La API declara `uuid ^14` (no vulnerable) y solo usa `v4` | No: `ui-kit` no se instala en la imagen de la API | No | Afecta a `v3`, `v5` y `v6` con `buf`; no se usan |
| GHSA-3924 (bajo) | `minimatch` 11.0.9 | `@nestjs/cli` (fijado por upstream), ESLint | **Sí: `nest build`** | No | `nest-cli.json` no define patrones; solo corre con patrones del repositorio |

**Hallazgo de seguridad más importante que los avisos:** la imagen de la API en `otrarondamas` se construye con `npm install --legacy-peer-deps --prefer-offline`, sin `npm ci` y sin `--ignore-scripts`, tanto en el builder como en la imagen final (`apps/api/Dockerfile:23,44`; SonarCloud ya lo marca). Eso no garantiza respetar el lockfile y ejecuta scripts de instalación de terceros con acceso al contexto de build. **`wapsell` ya lo corrigió** (`0c642ef6`, «lock and harden production API image»: `npm ci --ignore-scripts`). El panel ya usaba `npm ci --ignore-scripts` en los dos repositorios.

**Otros hallazgos del pipeline:**
- `wapsell-issue-autodev.yml` (presente en los dos repositorios): da permisos de escritura sobre el repositorio y PRs a un agente con `OPENAI_API_KEY`, y corre `npm ci` con scripts. Solo lo disparan el Owner o colaboradores, o la etiqueta `autodev:ready`. El secreto **no está configurado** y las últimas ejecuciones (2026-11-10) fallaron en el primer paso. El repositorio es **público**. Riesgo hoy: bajo. Riesgo si se configura el secreto: alto. Decisión pendiente: retirarlo.
- `lint.yml:62` y `test.yml:52` corren `npm ci` sin `--ignore-scripts`.

**Propuesta de corrección (para aprobar antes de aplicarla), alineada con el criterio del Owner:**
1. Gate obligatorio de deploy: `npm audit --omit=dev --audit-level=moderate` (dependencias de producción).
2. Job separado, no bloqueante, con `npm audit` completo, que publique el informe y falle en `high` o `critical`.
3. Política escrita de excepciones: cada aviso de desarrollo con alcance (build, test, lint), explotabilidad y fecha de revisión. Los tres de A1.1 quedan registrados.
4. Llevar a `otrarondamas` el endurecimiento del Dockerfile de `wapsell` (`npm ci --ignore-scripts`), porque es cadena de construcción hacia producción.

### A1.2 Comparación de repositorios (D3)

| Medida | Valor |
|---|---|
| Ancestro común | `c07f1097` (#391, 2026-12-04) |
| Commits posteriores solo en `wapsell/main` | **476** (35 merges) |
| Commits posteriores solo en `otrarondamas/main` | **4**: #393, su retiro, #394 (React 19 + RR8), #395 |
| Archivos distintos (todo el repositorio) | **172** (124 en `apps/` y `packages/`) |
| Cambiados solo en `wapsell` | 152 (61 de `apps/api`, 37 del panel, 16 workflows, 16 docs, 7 scripts, 5 de `apps/mobile`, nginx, postgres y tools) |
| Cambiados en los dos (posibles conflictos) | 17: los mismos archivos de la migración a React Router 8 (rutas `$lang.*`, `react-router.config.ts`, Dockerfile del panel, ESLint del panel, tests del panel) y los manifiestos de dependencias |
| Solo en `otrarondamas` | `.github/workflows/wapsell-rr8-audit.yml` |

**Clasificación:**
- **Migración duplicada:** los dos repositorios hicieron por separado la migración a React 19 + React Router 8 (#394 en `otrarondamas`; muchos commits `test(remix)` y `fix(remix)` en `wapsell`). Es la fuente de los 17 conflictos.
- **Correcciones que solo existen en `wapsell` y deben conservarse:** imagen de la API endurecida (`0c642ef6`), interruptor de procesos en segundo plano en `order-deadline` y otros barridos (`fea085a6`, `backgroundJobsEnabled()`), correcciones de SonarCloud de confiabilidad y seguridad (`baabc3e8`), un refactor de descuento de stock en `sales.service.ts` (`fab6ba3c`) y 22 suites de integración.
- **Diferencias de infraestructura:** `wapsell` tiene staging (`staging-preflight`, `staging-browser-smoke`, secretos `STAGING_HETZNER_*`) y verificación SSH.
- **Acceso a producción desde los dos repositorios:** los dos tienen `deploy.yml` (manual en `wapsell`, automático en `otrarondamas`) y `backup.yml` programado contra producción con `HETZNER_*`. Hay **dos backups programados** contra el mismo servidor, y el de `wapsell` falla (2026-12-07 10:55). Riesgo de operaciones concurrentes y de confusión sobre qué código está desplegado.

**Lectura de la evidencia (no es una decisión):** `wapsell` contiene la versión funcional más completa y más endurecida: es un superconjunto salvo #395 y `wapsell-rr8-audit.yml`. Pero hoy producción se despliega desde `otrarondamas`. La convergencia necesita una decisión del Owner sobre cuál es el repositorio de desarrollo y cuál despliega, y un plan archivo por archivo para los 17 conflictos. Nada de merges masivos.

### A1.3 Correcciones al informe original

| Afirmación original | Corrección |
|---|---|
| «Difieren 54 archivos de `apps/` y `packages/`» | Difieren **172** archivos (124 en `apps/` y `packages/`). Los 54 eran solo `apps/api/src`, `prisma`, `wapsell-remix/app` y `packages`. |
| D.8: «No existe un ambiente de preproducción» | **Existe staging en `wapsell`**, con su servidor y sus secretos. Su smoke test falló el 2026-12-07; estado de salud NO VERIFICADO. |
| D4: «los 26 avisos moderados son de desarrollo» | Confirmado y precisado: son 3 avisos raíz y ninguno llega a la imagen final. `minimatch` 11.0.9 sí corre durante `nest build`. |
| T-03 (temporizadores sin protección multi-instancia) | `wapsell` ya agregó un interruptor (`backgroundJobsEnabled`), pero **no está en producción**. Sigue sin reclamo atómico de trabajos. |
| T-02 (SonarCloud rojo) | `wapsell` tiene correcciones (`baabc3e8`) que `otrarondamas` no. |
| P-01, P-02, P-04 | **Confirmados en los dos repositorios** (archivos idénticos). |

### A1.4 Qué corre realmente en producción (verificación del 2026-12-07, a pedido del Owner)

La comparación A1.2 es solo entre repositorios. La fuente de verdad de lo que **funciona** es lo que corre en la VPS y lo que hay en la base. Verificación sin entrar al servidor (SSH no disponible para esta auditoría):

| Pregunta | Evidencia | Resultado |
|---|---|---|
| ¿Qué commit desplegó Actions por última vez? | `otrarondamas`: último «Deploy to Hetzner» exitoso `24fe6ff3` (2026-12-04 01:00 UTC) | `otrarondamas@24fe6ff3` |
| ¿`wapsell` desplegó alguna vez? | Sus 3 ejecuciones de deploy (2026-12-06) fallaron en «Setup SSH», antes de conectarse. «Deploy API image» y «Deploy web image» se saltaron | **No, por Actions** |
| ¿Qué frontend sirve producción? | `GET https://app.wapsell.com/es/auth/login`: contiene `__remixContext`; no contiene marcas de React Router 8 | Frontend **Remix**, coherente con `24fe6ff3` (anterior a #394) |
| ¿Difiere el schema de la base? | 45 migraciones en `wapsell/main`, en `otrarondamas/main` y en `24fe6ff3`, sin diferencias | Schema esperado igual en los tres |
| ¿Difieren los scripts de datos? | `apps/api/prisma/backfill-role-grants.ts`, `convert-asistente-local.ts`, `seed-role-hierarchy.ts`: modificados en `wapsell` | **NO VERIFICADO** si alguno se ejecutó contra producción |

**Conclusión corregida:** la fuente de verdad operativa es **`otrarondamas@24fe6ff3`**: lo que corre en la VPS, según los registros de deploy y la respuesta pública. `wapsell` es el repositorio con el código más avanzado, pero **no es lo que corre**. Ninguno de los dos es fuente de verdad del **estado de los datos**: eso solo lo dice la base.

**Sin verificar (requiere acceso de solo lectura a la VPS):**
1. Imagen y commit de cada contenedor en ejecución (`docker ps --format '{{.Image}} {{.Names}}'` y las etiquetas de la imagen).
2. Migraciones aplicadas en la base: `SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY finished_at DESC LIMIT 5;`.
3. Cambios manuales en el servidor por fuera de Actions (archivos de `/opt/wapsell`, `docker compose` local).
4. Si algún script de `prisma/*.ts` se corrió contra producción (logs o auditoría).

### A1.5 Verificación en la VPS (salida aportada por el Owner, 2026-12-07)

| Componente | Evidencia en la VPS | Cruce con GitHub | Conclusión |
|---|---|---|---|
| `wapsell-api` | Creado 2026-12-04 00:05:50 UTC | Deploy `6ed15bfd` (23:59→00:06 UTC). Entre `6ed15bfd` y `24fe6ff3` hay 0 cambios en `apps/api` y `packages/shared-types` (solo 6 archivos de `docs`) | API = código de `otrarondamas@24fe6ff3` |
| `wapsell-web` | Creado 2026-12-04 01:04:16 UTC | Deploy `24fe6ff3` (01:00→01:06 UTC); 0 cambios en `apps/wapsell-remix` desde `6ed15bfd` | Frontend = `otrarondamas@24fe6ff3` (Remix, confirmado por A1.4) |
| Base `wapsell-postgres` | Última migración aplicada: `20261203050000_pedidos_a_wapsell` (2026-12-03 15:46 UTC); antes `delegacion_asignar_roles`, `roles_del_negocio`, `pago_idempotency_key`, `equipo_baja_rechazo` | Es la última migración de `otrarondamas/main`, de `24fe6ff3` y de `wapsell/main` (los tres tienen 45) | **La base está al día con el código; no hay migraciones pendientes ni migraciones que existan solo en `wapsell`** |

**Fuente de verdad confirmada:** producción = `otrarondamas@24fe6ff3` (código) + base con las 45 migraciones. `wapsell` no corre en producción. Sigue **NO VERIFICADO** si se ejecutaron contra la base los scripts de datos `prisma/*.ts` que `wapsell` modificó. El schema coincide, pero el contenido de los datos no se inspeccionó.

**Hallazgos nuevos de operación y seguridad en la VPS (no verificados en profundidad):**
1. **Servidor compartido:** la misma VPS de producción corre otros proyectos: `catalaxia` (API, nginx, postgres 16), `pipaas` (dashboard, API, postgres, redis), `ailearning` (postgres, redis), `test1-app`, `fmonfasani-app`, `luzguffanti-web` y `anareiki-web`. Una vulnerabilidad en cualquiera de ellos comparte host, kernel y, según la configuración, red Docker con Wapsell.
2. **Coolify 4.7.10** instalado el 2026-11-29 (`coolify`, `coolify-db`, `coolify-redis`, `coolify-sentinel`). Por diseño administra Docker en el host: es otra vía con control total sobre los contenedores de Wapsell, por fuera de GitHub Actions.
3. **Contenedores legacy de Wapsell activos desde 2026-10-30:** `wapsell-pos-admin` y `wapsell-tienda-online` (definidos en `docker-compose.prod.yml:73,86`). La memoria del proyecto registra que el frontend viejo se apagó el 2026-12-01; estos dos siguen corriendo. Superficie de ataque y de confusión sin uso verificado.
4. **Monitoreo propio** (`wapsell-grafana`, `wapsell-prometheus`, `wapsell-node-exporter`) desde 2026-11-27.

### A1.6 Fase 2 — Validación antes de liberar (2026-12-07, autorizada por el Owner)

| Ítem | Evidencia | Resultado |
|---|---|---|
| Staging (`wapsell`, `staging-preflight`, solo lectura) | Run `47888999286`: el paso «Validate required staging secrets» falla a los 5 s. Los 4 secretos `STAGING_HETZNER_*` existen (enmascarados); `ssh-keyscan` contra el host no obtiene respuesta y `set -e` corta | **Staging inaccesible por SSH desde Actions.** Causa posible: host apagado o inexistente, puerto equivocado o firewall. NO VERIFICADA (el host es secreto) |
| Alcance del staging | `staging-browser-smoke` exige que las imágenes de staging sean un commit de `wapsell/main` | Aunque funcionara, valida código de `wapsell`, **no** el candidato de `otrarondamas` |
| Backup programado por Actions (`otrarondamas`, «Production PostgreSQL Backup») | Todas las ejecuciones visibles fallan (2026-12-03 → 2026-12-07). Error: `missing server host` | **Nunca funcionó.** Causa raíz: los secretos `HETZNER_*` existen **solo en el entorno `production`** (a nivel repositorio no hay ninguno) y el job de `backup.yml` no declara `environment`, así que los recibe vacíos. Corrige una afirmación anterior (#346) de que los secretos eran del repositorio |
| Backup del servidor (cron cada 6 h, desde 2026-11-16) | Memoria del proyecto: `/opt/wapsell/scripts/backup-db.sh`, `pg_dump -Fc` + tar de volúmenes en `/opt/wapsell/backups` (700, 7 días), log `/var/log/wapsell-backup.log`; restauración probada el 2026-11-16 | **Sin evidencia reciente.** Requiere verificación en la VPS (comandos entregados al Owner) |

**Decisiones abiertas de la Fase 2:**
1. Staging: revisar en Hetzner el host, el puerto y el firewall de `STAGING_HETZNER_*`, y decidir si staging debe correr el código candidato de `otrarondamas`.
2. Backup por Actions: si `backup.yml` declarara `environment: production`, cada backup programado esperaría la aprobación manual del Owner. Alternativa: un entorno propio para backups (por ejemplo, `production-backup`, sin revisores, limitado a `main`), con los mismos secretos cargados por el Owner.
3. Copia del backup fuera del servidor (OR-B4-042): sigue pendiente; hoy los backups viven en la misma VPS compartida.

### A1.7 Backup restaurable verificado (salida del Owner en la VPS, 2026-12-07)

- Cron del servidor: `ok` cada 6 h (último 2026-12-07 18:00 UTC; db 876K, archivos 9.4M, 108 archivos retenidos).
- Restauración de `db-20261207T180001Z.dump` en un contenedor aislado (`--network none`, misma imagen que `wapsell-postgres`): `pg_restore` sin errores; última migración `20261203050000_pedidos_a_wapsell` (igual a la de producción); conteos Empresa=4, Pedido=7, Venta=2. El contenedor se eliminó junto con su volumen.
- **Conclusión:** existe un backup de base **restaurable y reciente**. Pendientes: el tar de archivos (`files-*.tar.gz`) no se probó, y no hay copia fuera del servidor (OR-B4-042).

### A1.8 Coolify (instalado por el Owner)

La salida de `docker ps` muestra: `coolify`, `coolify-db`, `coolify-redis` (creados el 2026-11-29) y `coolify-sentinel` (2026-12-03). **No aparece `coolify-proxy`** (Traefik), y no hay ningún contenedor `0010-otrarondamas-db-1`. Los contenedores de Wapsell en ejecución (`wapsell-*`), y también los de catalaxia, pipaas, ailearning y los demás proyectos, son **anteriores** a la instalación de Coolify. Por eso Coolify probablemente no los creó, aunque falta confirmar qué proceso atiende los puertos 80 y 443 y qué proyectos tiene registrados Coolify.

### A1.9 Backup de archivos restaurable (salida del Owner en la VPS, 2026-12-07)

`files-20261207T180001Z.tar.gz`: integridad gzip ok; contiene `wapsell_legajos_data/_data` y `wapsell_mensajes_data/_data`. Extraído en un directorio temporal (borrado después): **17 archivos = 15 (`wapsell_mensajes_data`) + 2 (`wapsell_legajos_data`) en vivo**. La prueba descargó la imagen `alpine:latest` al host (sin efecto sobre los servicios).

**Estado de la Fase 2:** base de datos restaurable ✅ · archivos restaurables ✅ · rollback automático ✅ · procedimiento de rollback por commit documentado (`14-OPERATIONS/RUNBOOKS/ROLLBACK-POR-COMMIT.md`, sin ensayar) · copia externa ⏳ · staging de `otrarondamas` ⏳ (no existe) · smoke y regresión del candidato ⏳ · elección del SHA ⏳. Pipeline recuperado y probado en real (deploy de `3c85b453`: todos los gates en verde, «Deploy» esperando aprobación; no aprobado).

---

## Adenda 2 (2026-12-08) — Integridad, trazabilidad para Process Mining y viabilidad de modelos (pasos 5, 7 y 8 del pedido «Process & ERP Intelligence Platform»)

**Baseline:** `otrarondamas` `origin/main` `bda668c2`. Solo lectura de código; **sin consultas a producción**. Lo que depende de datos reales queda como consulta preparada (A2.4), para que la ejecute el Owner.

### A2.0 Decisiones tomadas por el Owner

- **D3 resuelta (2026-12-08):** la Process Platform se construye en **`fmonfasani/otrarondamas`**. `wapsell` deja de ser destino de este trabajo.
- **D1, D2 y D4:** siguen abiertas. Sin D1 (schema aditivo) no hay historial de estados formal ni outbox. El dato de D4 (gate de auditoría) sigue el PR #392.

### A2.1 Corrección al informe original

- **P-01 está corregida.** `ASSIGNABLE_STATES` ahora se deriva de `NEXT_STATES`, y `LISTO`, `ASIGNADO` y `ENTREGA_FALLIDA` → `ASIGNADO` están en la tabla central. Fuente: `orders/order-states.ts` (#400, `87fd3e2b`). El riesgo «modelar PR-01 con P-01 sin corregir» de §B.5 queda cerrado.

### A2.2 Paso 5 — Integridad de datos y de transacciones

**Lo que está bien (verificado en código):**

| Control | Evidencia |
|---|---|
| Claves compuestas `(empresaId, id)` en todas las relaciones de pedido, venta, pago, caja y stock: una fila no puede apuntar a otra empresa | `schema.prisma` (`@@unique([empresaId, id])` y relaciones `[empresaId, …]`, ADR-DAT-020) |
| RLS: 40 `CHECK ("empresaId" = current_setting('app.business_id'))` en las migraciones | `apps/api/prisma/migrations` |
| Cambio de estado del pedido: `SERIALIZABLE` + compare-and-set (`updateMany where estado = anterior`) + tabla única de transiciones | `orders/orders.service.ts:370-430`, `order-states.ts` |
| Stock, venta y auditoría en la **misma transacción** que el cambio de estado | `orders.service.ts` (`reserve`, `takeOut`, `bringBack`, `becomeSale`, `recordAudit` dentro de `$transaction`) |
| Una venta por pedido | `Venta @@unique([empresaId, pedidoId])` |
| Pagos idempotentes por empresa | `Pago @@unique([empresaId, idempotencyKey])` |
| El intento del código de entrega se reclama de forma atómica | `orders/deliveries.service.ts:240-262` |

**Hallazgos (riesgos de integridad, ninguno con falla comprobada en datos):**

| # | Hallazgo | Evidencia | Riesgo |
|---|---|---|---|
| **I-01** | `MovimientoCaja.referenciaId` y `MovimientoStock.referenciaId` son texto sin clave foránea: el vínculo «este movimiento es de esta venta o pedido» no lo garantiza la base. | `schema.prisma` (`model MovimientoCaja`, `model MovimientoStock`) | Movimientos huérfanos o apuntando a un tipo equivocado; conciliaciones caja ↔ venta solo por convención. |
| **I-02** | `MovimientoCaja.tipo` y `MovimientoStock.tipoMovimiento` son `String` libre, sin enum ni `CHECK`. | ídem | Un valor mal escrito cambia el signo de un saldo sin error. |
| **I-03** | No hay `CHECK` de montos y cantidades: `Pago.monto > 0`, `0 ≤ Deuda.montoPendiente ≤ montoTotal`, `Pedido.total ≥ 0`, `Lote.cantidad ≥ 0`. Solo existen 4 `CHECK` de negocio (rango de fechas, medio de pago, CUIT, plazo). | `grep CHECK` en migraciones | La regla vive solo en los servicios; un camino nuevo puede violarla. |
| **I-04** | `Venta.idempotencyKey` es `@unique` **global**; en `Pago` es por empresa. | `schema.prisma` (`model Venta`) | Inconsistencia; si dos empresas generan la misma clave, la segunda falla. Bajo riesgo con UUID. |
| **I-05** | El stock no se guarda como saldo; es la suma de `MovimientoStock` y `Lote.cantidad`. No hay invariante automatizada que compare ambas. | `schema.prisma` (sin columna de saldo; `Lote.cantidad`) | Divergencia lote ↔ movimientos sin detección. |
| **I-06** | La creación del pedido (`store.service.ts:337`, `:594`) no escribe auditoría: el primer evento del ciclo se toma de `Pedido.createdAt`. | `grep recordAudit store/store.service.ts` = 0 | Hueco de trazabilidad: no queda quién ni por qué canal lo creó, salvo `canalOrigen`. |
| **I-07** | ~~Una entrega fallida deja dos registros~~ **Corregido (2026-12-08):** la entrega fallida deja `PEDIDO_ESTADO` (la transición) y `ENTREGA_NO_REALIZADA` (`deliveries.service.ts:308`), pero este segundo **no lleva estado**, solo el motivo: es una nota, no una transición duplicada. | código citado | Ninguno de integridad. Para Process Mining, las filas sin estado se toman como notas (implementado en `order-event-log.ts`, PR #408). |

**Invariantes propuestas** (consultas de verificación; con D1 podrían pasar a `CHECK` o a tests de integración):

1. Todo pedido `ENTREGADO` tiene exactamente una `Venta` con ese `pedidoId`; ningún otro estado la tiene.
2. Σ `Pago.monto` `APROBADO` de un pedido entregado = `Pedido.total`, sin el envío, o se explica por reembolso.
3. Pedido `CANCELADO` ⇒ Σ `MovimientoStock` de ese pedido = 0 (reserva liberada, sin salida neta).
4. Por producto: Σ `MovimientoStock.cantidad` = Σ `Lote.cantidad` (cuando el producto usa lotes).
5. `Deuda.montoPendiente` = `montoTotal` − Σ `AplicacionPago.montoAplicado`.
6. `CuentaCorriente.saldo` = Σ `Deuda.montoPendiente` del cliente.
7. Todo `MovimientoCaja.referenciaId` no nulo existe como `Venta`, `Pago` o `Reembolso` de la **misma** empresa.

### A2.3 Paso 7 — ¿Qué procesos tienen trazabilidad suficiente para Process Mining?

| Proceso | Caso | Eventos disponibles hoy | Veredicto |
|---|---|---|---|
| **Order to Cash (pedido)** | `Pedido.id` | Inicio = `Pedido.createdAt`; cada transición en `AuditLog` (`PEDIDO_ESTADO`, `PEDIDO_ASIGNADO`, `CANCELAR_ORDEN`, `ENTREGA_NO_REALIZADA`) con estado anterior y posterior, actor (`usuarioId`) y hora; además `aceptadoAt`, `listoAt`, `salioAt` y `entregadoAt` en la fila | **Suficiente sin tablas nuevas.** El log se reconstruye desde `AuditLog`; las filas sin estado son notas (I-07). Implementado y probado en PR #408. |
| Devolución → reembolso | `DevolucionCliente.id` / `ReembolsoPedido.id` | `REEMBOLSO*` en `AuditLog` (encolado, completado, fallido, reintento) | Parcial: el reembolso sí; la devolución, verificar. |
| Turno de caja | `AperturaCaja.id` | Filas de apertura, movimientos y cierre con fecha | Parcial: hay eventos por tabla, no un log unificado. |
| Compras | `Compra.id` | `RECIBIR` en auditoría y `RecepcionCompra` | Insuficiente y **NO VERIFICADO**. |

**Limitaciones del `AuditLog` como event log:** no tiene `correlationId` ni `causationId`; su esquema es libre (JSON); la retención no está definida; y fue pensado para auditoría, no para análisis. El orden en que se construye la plataforma sigue siendo: log reconstruido desde `AuditLog` (sin D1) → tabla de transiciones y outbox (con D1).

### A2.4 Paso 8 — Viabilidad de modelos probabilísticos y predictivos

**Dato decisivo (ya en la auditoría, A1.7):** la restauración del backup de producción del 2026-12-07 contó **Empresa = 4, Pedido = 7, Venta = 2**.

| Técnica | Mínimo razonable | Disponible | Viable hoy |
|---|---|---|---|
| Frecuencias y tiempos por estado (descriptivo) | Cualquier volumen, con su n informado | 7 pedidos | Sí, como **demostración**; sin valor estadístico |
| Matriz de Markov por proceso | ~30+ transiciones observadas por estado de origen, para estimar con incertidumbre acotada (con suavizado Dirichlet) | < 50 transiciones en total | **No** |
| ML (demoras, cancelación) | Cientos o miles de casos cerrados con resultado, y validación temporal | 7 | **No** |
| HMM / Viterbi | Un estado latente real + volumen | Ninguno identificado | **No** |

**Conclusión:** los ciclos 7 a 9 (Markov, ML, HMM) **no tienen datos** y no los van a tener hasta que haya uso real sostenido. Lo que sí rinde hoy son los ciclos 1 a 3 (integridad, trazabilidad y ciclos de vida explícitos), que además son los que generan los datos que esos modelos necesitarán.

**Consultas para el Owner (solo lectura, agregadas, sin datos personales).** Se corren dentro del contenedor de Postgres, con una transacción de solo lectura:

```bash
docker exec -i wapsell-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 <<'SQL'
BEGIN TRANSACTION READ ONLY;
-- 1. Volumen por empresa y estado
SELECT "empresaId" AS e, estado, count(*) FROM "Pedido" GROUP BY 1,2 ORDER BY 1,2;
-- 2. Pedidos por mes
SELECT date_trunc('month',"createdAt")::date AS mes, count(*) FROM "Pedido" GROUP BY 1 ORDER BY 1;
-- 3. Transiciones registradas (base del event log)
SELECT accion, "valoresAnteriores"->>'estado' AS desde, "valoresPosteriores"->>'estado' AS hacia, count(*)
FROM "AuditLog" WHERE "entidadAfectada"='Pedido' GROUP BY 1,2,3 ORDER BY 4 DESC;
-- 4. Invariante 1: entregados sin venta / ventas de pedidos no entregados
SELECT count(*) FILTER (WHERE p.estado='ENTREGADO' AND v.id IS NULL) AS entregado_sin_venta,
       count(*) FILTER (WHERE p.estado<>'ENTREGADO' AND v.id IS NOT NULL) AS venta_sin_entrega
FROM "Pedido" p LEFT JOIN "Venta" v ON v."empresaId"=p."empresaId" AND v."pedidoId"=p.id;
-- 5. Invariante 7: movimientos de caja con referencia inexistente
SELECT count(*) AS caja_ref_huerfana FROM "MovimientoCaja" m
WHERE m."referenciaId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Venta" v WHERE v.id=m."referenciaId" AND v."empresaId"=m."empresaId")
  AND NOT EXISTS (SELECT 1 FROM "Pago"  p WHERE p.id=m."referenciaId" AND p."empresaId"=m."empresaId");
ROLLBACK;
SQL
```

> El nombre del contenedor y las variables de usuario se toman del entorno del servidor; si difieren, se ajustan. Las consultas no modifican nada (`READ ONLY` + `ROLLBACK`).

### A2.5 Recomendación para el siguiente ciclo

1. **Ciclo 1 sin schema:** convertir las invariantes 1 a 7 en tests de integración (B4) y en un comando de verificación de solo lectura. Sin migraciones.
2. **Event log de pedidos desde `AuditLog`:** una vista o servicio de lectura que arme el log (caso, actividad, hora, actor), más el BPMN AS-IS de PR-01. Sin migraciones. **Hecho en PR #408** (junto con INV-1, INV-3 e INV-7).
3. **Con D1 aprobada:** tabla `PedidoTransicion` (historial formal), auditoría de la creación (I-06), `CHECK` de montos (I-03), enums para los tipos de movimiento (I-02) y outbox.
4. **Markov, ML, HMM y el Copilot:** se re-evalúan cuando haya volumen. Criterio propuesto: ≥ 500 pedidos cerrados en ≥ 3 meses.

## Adenda 3 (2026-12-08) — Invariantes 2 y 4; las 5 y 6 no aplican

**Implementadas** en `OrderIntegrityService` (solo lectura), con pruebas de integración en P29:

- **INV-2:** los pagos `APROBADO` de una venta no superan `total + costoEnvio`, y todo pago aprobado de un pedido `ENTREGADO` está en la venta de ese pedido. Fuentes: `sales.service.ts` (`saleBalance`, `PAGO_EXCEDE_SALDO`) y `orders.service.ts` (`becomeSale` mueve los pagos a la venta).
- **INV-4:** `Lote.cantidad` = Σ entradas − Σ salidas de `MovimientoStock` de ese lote. Revisé todos los caminos que modifican un lote: carga y conteo (`stock-entries.service.ts`), ajuste y venta (`inventory.service.ts`), compra y devolución a proveedor (`purchases.service.ts`), devolución de cliente (`devoluciones.service.ts`) y pedido (`orders.service.ts`). Todos escriben su movimiento.

**Hallazgo I-08 — cuenta corriente sin implementar.** `Deuda`, `CuentaCorriente` y `AplicacionPago` existen en el schema, pero **ningún archivo de `apps/api/src` las lee ni las escribe** (`grep` de `.deuda.`, `.cuentaCorriente.` y `.aplicacionPago.` = 0). Las invariantes 5 y 6 no tienen comportamiento que verificar. El saldo de una venta se calcula al vuelo (`total + costoEnvio − pagos aprobados`). Que existan cuentas corrientes de clientes es una decisión de producto pendiente; mientras tanto, esas tablas son schema sin uso.
