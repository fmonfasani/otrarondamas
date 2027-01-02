# Wapsell — Canonical Decision Register

**Status:** ACTIVE — RECONCILED THROUGH 2026-12-13 (see §14)
**Last reconciliation:** 2026-12-13
**Historical baseline:** first reconciliation 2026-09-28
**Authority:** ISS-08 / OR-B2-023; this register indexes and consolidates Owner Rulings but does not replace their verbatim records.

> **READ THIS FIRST — revised 2026-09-28.** This register was first reconciled on 2026-09-28 and
> revised the same day after four **root-level** audit artifacts were discovered. The Owner confirms
> D-001…D-018 were approved during the Decision Workshop.
>
> **The first reconciliation asserted that the repository contains no decision text for them. That
> was wrong** — it was an inventory error (only subdirectories were enumerated). Reconstructed text
> for all 18 decisions exists in `WAPSELL-SPEC-GENERAL-v1.0-RECONSTRUIDA.md` §3 and
> `WAPSELL-SPEC-GENERAL-v1.1-REVISADA.md` §4. See §4 for the text and §4.1 for the artifact
> authority register.
>
> Current treatment:
> - **D-001, D-002 (and the D-002-bis `Customer` resolution) → `OWNER-VERBATIM`.**
> - **D-003…D-018 → `DERIVED / RECONSTRUCTED`** — faithful to the workshop register summaries and
>   usable as requirements, but **not** quotable as approved text until the Owner confirms wording.
> - **`IMPLEMENTATION DETAIL` → `OPEN`** for every decision. No migration, schema, naming, ID or
>   physical model is authorised by this register.
> - The previous `03-CONFLICTS/07-DECISION-REGISTER.md`, which listed the *question* in the
>   "Decision" column and marked it `APPROVED`, remains a documentation defect and is now
>   historical.
> - `DEC-001` is still the only decision with **originally authored** text. Where it answers part
>   of a question directly, that excerpt is preserved and marked `DEC-001 DERIVED`.
>
> **R3 NOTE (2026-09-30) — additive; nothing above was deleted.** After this revision the Owner issued
> further rulings (OR-001, OR-002-A on 2026-09-28; R2 confirmations on 2026-09-30) that are recorded in
> **§8 "Owner Rulings posteriores"** at the end of this register, with authority in
> `13-OR-001-OWNER-RULING-CLOSURE.md`, `15-OR-002-A-OWNER-RULING.md` and
> `18-R2-OWNER-DECISION-CLOSURE-REPORT.md`. Where §8 and a cell below differ, the later Owner ruling
> prevails (ISS-08 precedence, §8.4); the earlier text stays as historical evidence. The
> `D-003` WhatsApp clause is `RESOLVED` by §8.1 (R2). Every other `OPEN DETAIL — PENDING OWNER RULING`
> item in §4.3.2 (D-006, D-008, D-009, D-011, D-013, D-015, D-017) **remains pending**.


## 1. Decision namespaces (§4 of mandate)

| Namespace | Layer | Location | Status |
|---|---|---|---|
| `DEC-001…` | Canonical Decision Register — product-direction decisions | `04-DECISIONS/` | ACTIVE |
| `D-001…D-018` | Decision Workshop — derived decisions prepared as questions for the Owner | `03-DECISION-WORKSHOP/` | APPROVED (per Owner). **Text available:** D-001/D-002 `OWNER-VERBATIM`; D-003…D-018 `DERIVED / RECONSTRUCTED` — see §4 |

`04-DECISIONS/02-MULTITENANCY.md:53` reserves the numbering `DEC-002, DEC-003, ...` for the
decisions needed to execute DEC-001. That numbering **was never applied**. This register does
**not** invent it. The relationship is documented, not renumbered.

## 2. Namespace equivalence

| Workshop ficha | Would-be register ID | Relationship | Status |
|---|---|---|---|
| D-001…D-018 | `DEC-002…DEC-019` | Anticipated by DEC-001, never assigned | **UNRESOLVED — see GRF-02** |

---

## 3. DEC-001 — the only decision with ORIGINALLY AUTHORED text

> D-001…D-018 are *reconstructed*; DEC-001 is *authored*. The distinction matters: DEC-001 can be
> quoted verbatim, the reconstructed set cannot (§6).

| Field | Value |
|---|---|
| **ID** | DEC-001 |
| **Type** | Product Direction / Canonical Decision |
| **Decision** | Wapsell = Platform (not a single-business app). Business = Tenant. Brand = visible commercial identity of the Business. User = global identity, independent of how many Businesses it is linked to. Membership = User ↔ Business, N:N; roles and permissions live in the context of that membership, not in the global user. Conversation is the central commercial interface. AI assistants are part of the product, not discarded from the MVP — this explicitly reverses the Phase 1 working criterion. Otra Ronda Más becomes Wapsell's first Business/tenant. |
| **Owner** | fmonfasani |
| **Date** | 2026-09-25 |
| **Evidence** | `04-DECISIONS/02-MULTITENANCY.md` (VERIFIED — full text present, lines 6-27) |
| **Status** | **APPROVED** |
| **Replaces** | — |
| **Replaced by** | — |
| **Resolves** | CON-001 (documental only; code migration not started) |
| **Explicitly does NOT decide** | 5 items at `02-MULTITENANCY.md:53-72`: concrete data model; migration plan; functional scope of messaging/AI; fate of the repository; impact on standalone-premise specs |

**Consequence:** the 5 undecided items map to D-001, D-002, D-003, D-004 (partly) and
governance. They are the reason D-001…D-018 existed at all.

---

## 4. D-001…D-018 — approved; reconstructed text now available (revised 2026-09-28)

> **REVISION 2026-09-28.** The previous version of this section stated that no decision text
> existed anywhere in the repository and that all 18 were `APPROVED — TEXT RECONSTRUCTION
> REQUIRED`. **That was an inventory error**: four root-level artifacts were never enumerated
> (the first pass only walked subdirectories). Reconstructed text for **all 18 decisions** exists
> in `WAPSELL-SPEC-GENERAL-v1.0-RECONSTRUIDA.md` §3 (lines 87-344) and
> `WAPSELL-SPEC-GENERAL-v1.1-REVISADA.md` §4, both non-canonical DRAFTs dated 2026-09-28.
>
> **Provenance is now two-tier and must not be flattened:**
> - **D-001, D-002 → `OWNER-VERBATIM`.** Confirmed word-for-word by the Owner in the current
>   session and byte-consistent with the root artifacts.
> - **D-003…D-018 → `DERIVED / RECONSTRUCTED`.** Faithful to the workshop register summaries
>   (`03-DECISION-WORKSHOP/00`) and internally consistent, but **not** yet Owner-verified. These
>   may be used as requirements, **not** as quotable approved text.
>
> `Fecha`: **2026-09-28** per the root artifacts ("aprobadas por el Owner durante el workshop del
> 2026-09-28") — `DERIVED`, previously recorded as `NOT DOCUMENTED`.
> `Owner`: fmonfasani (`DERIVED`, attribution not a signed record).
> `IMPLEMENTATION DETAIL` remains `OPEN` throughout: no migration, schema, naming, ID or physical
> model is authorised by any entry below.

| ID | Decisión | Owner | Fecha | Evidencia | Estado | `IMPLEMENTATION DETAIL` |
|---|---|---|---|---|---|---|
| **D-001** | **Business = Tenant.** Empresa se transforma en Business y pasa a ser la unidad de aislamiento multi-tenant. | fmonfasani | 2026-09-28 | Owner verbatim; `WAPSELL-IDENTITY-AND-TENANCY-SPEC-v0.1-DERIVADA.md`; `v1.0-RECONSTRUIDA.md:91-95` | **APPROVED — OWNER-VERBATIM** | `OPEN` — migración y modelo físico no definidos. *(R3, 2026-09-30, nota aditiva: la destinación persistente `Empresa` → `Business` es P1-A opción C (§8.2) y rige `ESPECIFICACIÓN → APROBACIÓN → IMPLEMENTACIÓN` (P5-B); tablas, columnas, migración, compatibilidad, cutover y rollback siguen `OPEN`; implementación NO AUTORIZADA.)* |
| **D-002** | **User** es la identidad global. La relación User ↔ Business se establece mediante **Membership** (N:N); un mismo User puede pertenecer a múltiples Business. Roles y permisos se determinan dentro del Membership. | fmonfasani | 2026-09-28 | Owner verbatim; `WAPSELL-IDENTITY-AND-TENANCY-SPEC-v0.1-DERIVADA.md`; `v1.0-RECONSTRUIDA.md:97-105` | **APPROVED — OWNER-VERBATIM** | `OPEN` — migración Usuario/Cliente, modelo de datos y ciclo de vida. *(R3, 2026-09-30, nota aditiva: OR-002-B…F (§8.1) fijan dirección conceptual —transición incremental con coexistencia temporal, email único global del `User`, `Usuario` → `User` + `Membership`, compatibilidad temporal de sesiones—; mecanismo, diseño físico y migración siguen `OPEN`; implementación NO AUTORIZADA.)* |
| **D-002-bis** *(resolución posterior del Owner)* | **`Customer` NO se fusiona con `User`.** `Customer` representa la relación comercial del comprador/cliente con un `Business`. Puede vincularse opcionalmente a un `User`, sin exigir uno. Pertenece al contexto de un `Business` y puede incluir compras, pedidos, historial, cuenta corriente/deuda cuando aplique, condiciones comerciales y demás datos de Commerce. | fmonfasani | 2026-09-28 | Owner, sesión actual | **APPROVED — OWNER-VERBATIM** | `OPEN` — lifecycle de Customer, modelado de vínculo con User |
| **D-003** | Messaging estará **activo** en el MVP inicial como sistema de mensajería propio de Wapsell. Los asistentes de IA estarán preparados técnicamente para incorporarse posteriormente, pero **permanecerán inactivos durante el MVP inicial**. El MVP inicial **no depende de WhatsApp** como canal. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:107-113`; `v1.1-REVISADA.md:121-127`; resumen en `03-DECISION-WORKSHOP/00` | **APPROVED — `DERIVED / RECONSTRUCTED`**. *(R3, 2026-09-30, nota aditiva: la cláusula "no depende de WhatsApp" quedó `RESOLVED — OWNER-RULED 2026-09-30` como "Wapsell Messaging MVP no depende de WhatsApp"; ver §8.1 D-003/WhatsApp. El resto del texto sigue `DERIVED / RECONSTRUCTED`.)* | `OPEN` — modelo Conversation/Message, realtime, asignación, presencia, attachments, modelo de activación de IA |
| **D-004** | Wapsell tendrá un **Design System canónico común**. Cada Business podrá configurar su **Brand** sobre dicho sistema. La experiencia orientada al cliente debe identificarse principalmente con la marca del Business, mientras Wapsell permanece como plataforma subyacente. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:115-121` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — modelo de configuración, tokens, assets, límites de personalización |
| **D-005** | Roles y permisos **pertenecen al Membership**. Un User puede tener diferentes roles y permisos en diferentes Business. El acceso se determina mediante el **Membership activo** y sus autorizaciones. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:123-129` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — catálogo definitivo de roles y permisos, lifecycle, administración |
| **D-006** | Todo acceso autenticado debe validarse mediante: (1) identidad global User; (2) Business objetivo; (3) Membership válido; (4) roles y permisos necesarios. **Un token válido por sí solo no autoriza** una operación sobre un Business. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:131-140` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — tipos de token, guards, middleware/interceptors, errores, sesión |
| **D-007** | `Order` y `Sale` son entidades conceptualmente diferentes. `Order` = solicitud/intención de compra y su preparación/confirmación. `Sale` = operación comercial efectivamente confirmada. Una Order puede originar una Sale cuando se cumplen las condiciones definidas. **No toda Order constituye necesariamente una Sale.** Una venta presencial/POS puede originar una Sale directamente. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:142-152` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — condiciones y estados exactos de conversión |
| **D-008** | Una Sale atraviesa un **ciclo de vida explícito**. La confirmación es el momento en que se aplican sus efectos comerciales, operativos y económicos. Una Sale confirmada **no se elimina**; su anulación es una **operación explícita** que genera reversiones o ajustes sobre stock, caja, pagos y cuentas por cobrar según corresponda. Los efectos deben ejecutarse de manera **transaccional y consistente**, evitando estados parcialmente aplicados. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:154-171` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — estados completos, autorizaciones, efectos por dominio |
| **D-009** | La **SPEC es la fuente de verdad** del producto. Ninguna funcionalidad, cambio de alcance, decisión arquitectónica o modificación relevante del comportamiento se considera requisito aprobado sin definición y aprobación documental. Las propuestas deben distinguirse de los requisitos aprobados. Toda implementación debe poder trazarse hasta su requisito, decisión o especificación. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:173-181` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — workflow documental y mecanismo formal de aprobación |
| **D-010** | Wapsell debe garantizar **integridad transaccional del stock** mediante controles de base de datos y/o transacción. Los movimientos deben ser atómicos, concurrentemente seguros, resistentes a cantidades inválidas y consistentes entre movimientos y existencias resultantes. **Los controles de integridad existentes deberán verificarse y mantenerse** como requisito obligatorio del dominio de Inventario. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:183-194` | **APPROVED — OWNER-RULED 2026-09-28** (§4.3.1: v1.0 prevails) — text `DERIVED / RECONSTRUCTED` | `OPEN` — mecanismos concretos de DB/transacción y pruebas. **Ruling: verificar los controles de integridad EXISTENTES es obligatorio, y las cantidades inválidas se rechazan SIN excepción por Business (carve-out de v1.1 RECHAZADO).** |
| **D-011** | Wapsell debe soportar integración con **pasarelas de pago externas**. **Mercado Pago** es la integración prioritaria. La integración se desacoplará mediante una **abstracción de proveedor**. Los pagos externos mantendrán estados y trazabilidad de: autorización, aprobación, rechazo, cancelación y conciliación, cuando corresponda. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:196-214` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — API, checkout, webhooks, credenciales, idempotencia, conciliación |
| **D-012** | Wapsell debe soportar **Cuentas por Cobrar por Business**. Una venta parcialmente o no cancelada puede generar una cuenta por cobrar **asociada al cliente**. El sistema debe permitir consultar saldos pendientes, registrar cobros posteriores, aplicarlos a deudas, mantener trazabilidad y consultar el saldo del cliente. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:216-230` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — modelo de deuda, aplicación de cobros, estados, reglas de crédito |
| **D-013** | Cada Business gestiona **sus propias cajas**. Ciclo: `Apertura → Operaciones/Movimientos → Arqueo → Cierre`. Los movimientos deben registrar Business, origen, importe, medio de pago y usuario responsable. Las operaciones sensibles están sujetas a permisos del Membership. Una **caja cerrada no se modifica directamente**; las correcciones se realizan mediante operación compensatoria o mecanismo de ajuste autorizado. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:232-258` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — estados, autorizaciones, ajustes, conciliación |
| **D-014** | El inventario **pertenece exclusivamente a cada Business**. **No existe stock global compartido** entre Business. Compras, ventas, ajustes y movimientos se registran dentro del Business correspondiente. **No se permite transferencia de stock entre Business** salvo que una operación inter-Business sea definida y autorizada explícitamente en una especificación posterior. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:260-268` | **APPROVED — OWNER-RULED 2026-09-28** (§4.3.1: v1.0 prevails) — text `DERIVED / RECONSTRUCTED` | `OPEN` — ubicaciones y modelo físico. **Ruling: la transferencia de stock entre Business está PROHIBIDA salvo especificación posterior explícita (democión a OPEN DETAIL de v1.1 RECHAZADA).** |
| **D-015** | Las Compras pertenecen al Business. Una Compra representa una **adquisición a un Proveedor** y puede registrar productos, cantidades, precios, condiciones de pago y recepción. Con importe pendiente se genera una **Cuenta por Pagar** asociada al Business y al Proveedor. Los pagos posteriores deben registrarse y aplicarse a las obligaciones, manteniendo trazabilidad y conciliación de saldos. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:270-286` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — lifecycle, documentos, pagos, conciliación |
| **D-016** | Fulfillment pertenece al **dominio de Pedidos**. Un pedido puede pasar por `Preparación → Asignación de entrega → Entrega`, con estados explícitos, trazabilidad, gestión de repartidores, zonas, tarifas, seguimiento y **evidencia de entrega**. Fulfillment no constituye necesariamente un módulo principal independiente de navegación. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:288-312` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — modelo de repartidor, tracking, evidencia, zonas, tarifas |
| **D-017** | Wapsell se implementará inicialmente como un **monolito modular**. Debe separar claramente dominios y responsabilidades y permitir evolucionar componentes individualmente **sin requerir una migración inicial a microservicios**. Se prioriza simplicidad, mantenibilidad, separación de dominios y evolución incremental. Infraestructura, comunicación y seguridad adicionales se incorporan cuando exista un requisito concreto que los justifique. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:314-327` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — topología física, infraestructura, comunicación, seguridad adicional |
| **D-018** | Wapsell deberá contar con un **pipeline CI/CD automatizado**, incorporado progresivamente: validaciones de código, build, pruebas automatizadas, integración/E2E cuando corresponda y despliegues controlados. Los cambios que no superen validaciones obligatorias **no deben avanzar al siguiente entorno**. La estrategia será incremental. | fmonfasani | 2026-09-28 | `v1.0-RECONSTRUIDA.md:329-343` | **APPROVED — `DERIVED / RECONSTRUCTED`** | `OPEN` — plataforma, branching, environments, gates, estrategia de releases |

### 4.1 Register of newly discovered root-level artifacts (GRF-14a)

These files are **non-canonical DRAFTs**. They must not be cited as approved, and they are
**not** part of the canonical source-of-truth map. Their function is as the **root-level
provenance record**: the artifacts from which the reconstructed text in **§4 above** was
derived. **§4 of this register is now the canonical carrier**; where §4 and these drafts
differ, §4 governs, and where a draft disagrees with the Owner-verbatim text, the Owner
prevails.

> **Why they are registered here (GRF-14a).** The first governance pass enumerated only
> subdirectories and therefore never saw these 5 root-level `.md` files, and wrongly
> concluded the decision text did not exist (retracted as GRF-09). Recording them here
> makes the derivation auditable: every `DERIVED / RECONSTRUCTED` row in §4 cites its
> line range.

| File | Declared status | Authority class | Contains |
|---|---|---|---|
| `WAPSELL-SPEC-GENERAL-v1.0-RECONSTRUIDA.md` | `DRAFT — BASE PARA APROBACIÓN` | **DERIVED — non-canonical** | Verbatim-style text D-001…D-018 (§3), Contracts outline (§29), candidate invariants `INV-G01…INV-G07` (§30), advancement chain (§41) |
| `WAPSELL-SPEC-GENERAL-v1.1-REVISADA.md` | `DRAFT — REVISADA` / *"NO CANÓNICO HASTA APROBACIÓN"* | **DERIVED — non-canonical** | Condensed D-001…D-018 (§4), AS-IS/DECISION/TO-BE separation, 30-item Open Detail Register (§18), 8 approval criteria (§20). **Explicitly defers invariant formalisation** |
| `WAPSELL-IDENTITY-AND-TENANCY-SPEC-v0.1-DERIVADA.md` | `DRAFT — DERIVADA, NO CANÓNICA` | **DERIVED — non-canonical** | D-001/D-002/D-005/D-006 narrative; Business/Tenant equivalence; Customer-as-failure-modes analysis |
| `WAPSELL-DECISION-REGISTER-D001-D018.md` | *"propuesta de actualización del registro canónico"* | **PROPOSED — non-canonical** | One-line summaries of all 18 decisions; the only file labelling all 18 `APPROVED` |

**v1.0 vs v1.1 relationship:** v1.1 is a later, more disciplined review of v1.0. It **removes** the
premature `INV-G01…INV-G07` formalisation (v1.0 §30) and defers it to the Invariants layer
(v1.1 §15: *"NO se declaran invariantes formales"*). Neither is canonical.

**The "v1.1 governs" rule is conditional and was adjudicated — see §4.3.** v1.1 is a
*compression* of v1.0: where it is silent, silence is not a retraction. Applying "v1.1 governs"
mechanically would have silently dropped normative clauses. The Owner adjudicated the divergences
on 2026-09-28.

### 4.3 Divergence adjudication between v1.0 and v1.1 (2026-09-28)

Ten normative clauses exist in **only one** of the two drafts. A third source,
`WAPSELL-DECISION-REGISTER-D001-D018.md`, is a one-line summary per decision and confirms the
*core* of all 18 but resolves none of these clauses. Adjudicated as follows.

#### 4.3.1 Ruled by the Owner — v1.0 prevails (2)

| ID | Ruling | Binding text | Consequence |
|---|---|---|---|
| **D-010** | **v1.0 completo** | *"Wapsell debe garantizar integridad transaccional del stock mediante controles de base de datos y/o transacción. Las operaciones de movimiento deben ser atómicas, concurrentemente seguras, resistentes a cantidades inválidas y consistentes entre movimientos y existencias resultantes. **Los controles de integridad existentes deberán verificarse y mantenerse como requisito obligatorio del dominio de Inventario.**"* | **Verification of existing stock controls is a requirement of the decision, not an optional audit.** Invalid quantities are rejected with **no per-Business exception** — the v1.1 carve-out (*"salvo una regla explícitamente definida por negocio"*) is **REJECTED**. Triggers read-only code verification of the Inventory domain. |
| **D-014** | **v1.0: prohibición** | *"El inventario pertenece exclusivamente a cada Business. No existe stock global compartido entre Business. Compras, ventas, ajustes y movimientos se registran dentro del Business correspondiente. **No se permite transferencia de stock entre Business** salvo que una operación inter-Business sea definida y autorizada explícitamente en una especificación posterior."* | Cross-Business stock transfer is **prohibited**, not `OPEN`. Yields a **cross-entity verifiable invariant**: no code path may move stock between Business. The v1.1 demotion of "transferencias" to `OPEN DETAIL` is **REJECTED**. |

#### 4.3.2 Pending Owner ruling — recorded as `OPEN DETAIL`, both variants cited (8)

None of these is normative yet. Each is listed so the decision is not lost; each is **not**
promoted to a requirement, and none may be cited as approved wording.

| # | ID | Clause in dispute | Present in | Status |
|---|---|---|---|---|
| 1 | D-003 | *"El MVP inicial no depende de WhatsApp como canal."* | v1.0 only | `OPEN DETAIL — PENDING OWNER RULING` *(historical state at 2026-09-28)* → **`RESOLVED — OWNER-RULED 2026-09-30` (R2, §8.1): "Wapsell Messaging MVP no depende de WhatsApp."** *(R3 note, additive)* |
| 2 | D-006 | **4** authorization checks (User, Business objetivo, Membership válido, roles/permisos) vs **2** (User, Membership) | 4 checks: v1.0 · 2 checks: v1.1 + root | `OPEN DETAIL — PENDING OWNER RULING` |
| 3 | D-008 | Whether Sale cancellation must explicitly reverse **stock, cash, payments and AR** | v1.0 (enumerated) · v1.1 (`OPEN`) | `OPEN DETAIL — PENDING OWNER RULING` |
| 4 | D-009 | *"Ninguna funcionalidad, cambio de alcance, decisión arquitectónica o modificación relevante del comportamiento se considera requisito aprobado sin definición y aprobación documental correspondiente."* | v1.0 only | `OPEN DETAIL — PENDING OWNER RULING` — ⚠️ note: v1.1 demotes to `OPEN` the very clause that governs this register's own approval process. Self-referential; needs resolution. |
| 5 | D-011 | Whether `conciliación` is a normative payment state | v1.0 (state) · v1.1 (`OPEN`) | `OPEN DETAIL — PENDING OWNER RULING` |
| 6 | D-013 | *"Las operaciones sensibles están sujetas a permisos del `Membership`."* | v1.0 only | `OPEN DETAIL — PENDING OWNER RULING` |
| 7 | D-015 | Whether *"trazabilidad y conciliación de saldos"* is normative | v1.0 (normative) · v1.1 (`OPEN`) | `OPEN DETAIL — PENDING OWNER RULING` |
| 8 | D-017 | *"No se establece actualmente una adopción obligatoria de Kubernetes, GraphQL, colas u otras tecnologías enterprise."* | v1.1 only | `OPEN DETAIL — PENDING OWNER RULING` |

**Effect on §4.** The §4 rows for D-010 and D-014 are now `OWNER-RULED` (text settled, still
`DERIVED` as to provenance). The other eight decisions carry a split-clause caveat: their §4
summary follows **v1.1** by default, and the v1.0-only wording stays non-normative until ruled.

### 4.2 What the reconstructed text resolves

| Previously blocked | Now resolvable from text | Still `OPEN` |
|---|---|---|
| GRF-09 "no decision text" | **Withdrawn** — text exists for all 18 | Owner verbatim confirmation for D-003…D-018 |
| GRF-01 AI scope | **Settled** — in product scope (DEC-001), inactive in first iteration (D-003) | canales, comportamiento del asistente, límites de automatización (CON-011) |
| CON-009 canonical term | **Resolved** — `Business` is the term; `Tenant` denotes the isolation function | migración y modelo físico |
| CON-010 `User`/`Cliente` split | **Resolved** — `Customer` is a separate commercial entity, not a merged `User` | lifecycle de Customer, modelado del vínculo |
| CON-006 AI scope label | **Re-characterised** — labelling defect (MEDIUM), not a contradiction | — |
| CON-002 and most of CON-009…CON-027 | Text now available to reason from | require Owner confirmation before being marked `RESOLVED` |
| Contracts / Invariants / Tests | v1.0 §29-30 give candidate inputs | all three layers remain `NOT DOCUMENTED` in the canonical corpus |

---

## 5. Dependencies (registered, not resolved)

Per `03-DECISION-WORKSHOP/02-DECISION-DEPENDENCIES.md`, preserved as documented.

| Decision | Depends On | Blocks | Dependency satisfied? | Implementation detail |
|---|---|---|---|---|
| D-001 | NONE | D-002…D-017 (12) | Partially — direction from DEC-001 | OPEN |
| D-002 | D-001 | D-003, D-005, D-006, D-007, D-012 | Partially — direction from DEC-001 | OPEN |
| D-003 | D-001, D-002 | D-017 | No | OPEN |
| D-004 | D-001 | NONE | Partially — Brand concept only | OPEN |
| D-005 | D-002 | D-006 | Partially — principle only | OPEN |
| D-006 | D-002, D-005 | NONE | No | OPEN |
| D-007 | D-001 | D-008, D-016 | No | OPEN |
| D-008 | D-007, D-012, D-013 | NONE | No | OPEN |
| D-009 | NONE | NONE | No | OPEN |
| D-010 | D-008 | NONE | No | OPEN |
| D-011 | D-001 | NONE | No | OPEN |
| D-012 | D-001, D-002 | D-008 | No | OPEN |
| D-013 | D-001 | D-008 | No | OPEN |
| D-014 | D-001 | D-015 | No | OPEN |
| D-015 | D-001, D-014 | NONE | No | OPEN |
| D-016 | D-001, D-007 | NONE | No | OPEN |
| D-017 | D-001, D-002, D-003 | D-018 | No | OPEN |
| D-018 | D-017 | NONE | No | OPEN |

**A decision being APPROVED does not mean its details are defined.** All 18 have text (two-tier
provenance per §4) and all 18 retain `Implementation detail: OPEN`. Approving a direction does not
authorise a schema, a migration, an identifier name or a physical model.

---

## 6. What this register does NOT authorise

- **D-003…D-018 may not be quoted as Owner-approved verbatim.** Their text is
  `DERIVED / RECONSTRUCTED`. Use them as requirements; do not present them as quotable approved
  wording.
- **No implementation detail whatsoever** is authorised: no schema, no migration, no physical
  model, no identifier naming, no endpoint, no event name.
- The `Status: APPROVED — COHERENT WITH DECISIONS D-001..D-018` header on
  `02-CANONICAL-SPEC/00-WAPSELL-SPEC-GENERAL.md`, `01-IDENTITY-AND-TENANCY-SPEC.md` and
  `02-COMMERCE-SPEC.md` remains **unsupported** as written. It overstates coherence: the canonical
  specs predate the reconstructed text and have not been reconciled against it line by line.
- The four root-level artifacts (§4.1) are **not** approved documents and confer no authority.
- *(R3, 2026-09-30, additive)* The Owner Rulings in §8 do **not** authorise implementation either:
  `APPROVED ≠ IMPLEMENTATION AUTHORIZED`. Technical Specification = `NOT APPROVED`; Implementation =
  `NOT AUTHORIZED`.

---

## 7. Follow-up obligations created by the reconstructed text

Two reconstructed decisions carry explicit obligations that the first pass could not see.

| # | Decision | Obligation | Evidence required | Class |
|---|---|---|---|---|
| 1 | **D-010** | *"Los controles de integridad existentes deberán **verificarse y mantenerse** como requisito obligatorio del dominio de Inventario."* | Read the actual stock-movement code/constraints and record what exists. The decision makes existing controls a mandatory, verified requirement rather than a new build | `VERIFIED BY CODE` — pending repository inspection |
| 2 | **D-014** | *"No se permite transferencia de stock entre Business **salvo que una operación inter-Business sea definida y autorizada explícitamente en una especificación posterior**."* | A negative requirement with a named escape hatch. It forbids a class of implementation and requires any exception to be specified and approved before it exists | `APPROVED` requirement + `OPEN` escape-hatch definition |
| 3 | **D-003** | *"El MVP inicial **no depende de WhatsApp** como canal."* | A hard architectural constraint on the first iteration, not a preference. Any Messaging design implying a WhatsApp dependency contradicts it | `APPROVED` constraint; verify against `04-MESSAGING-SPEC.md`. *(R3, 2026-09-30: cláusula WhatsApp `RESOLVED — OWNER-RULED`, §8.1; no prohibe integraciones futuras; ninguna integración ni remoción implementada.)* |
| 4 | **D-017** | *"sin requerir una migración inicial a microservicios"*, and infrastructure is added *"cuando exista un requisito concreto que los justifique"* | A prohibition on scope inflation: no Kubernetes/GraphQL/queues may be introduced without a concrete justifying requirement | `APPROVED` constraint; contradicts prior "OPEN DETAIL" framing of these technologies |
| 5 | **D-006** | Four-point validation: User + Business objetivo + Membership válido + roles/permisos | Becomes a candidate invariant. The canonical corpus currently has **no** membership-authorization invariant | `PROPOSED` → Invariants layer |
| 6 | **D-012** | AR is *"asociada al cliente"* | Links AR to the now-separated `Customer` entity (D-002-bis), **not** to `User`. Any AR model keyed on `User` contradicts D-002-bis | `APPROVED` constraint; constrains the AR model |

---

## 8. Owner Rulings posteriores a D-001…D-018 (añadido en R3, 2026-09-30)

> **Sección aditiva.** No reemplaza ni borra nada de §1–§7. Registra los rulings del Owner posteriores al
> workshop del 2026-09-28 y su autoridad. **Un ruling aprobado NO es autorización de implementación.**
> Cada fila conserva: ID, decisión, autoridad, fecha, estado, implementación y detalles abiertos.
> Clasificación de estado usada: `OWNER-RULED` (texto del Owner confirmado con fuente) · `RECONSTRUCTED`
> (texto derivado, sin confirmación verbatim) · `OPEN` · `NOT CONSULTED` · `NOT AUTHORIZED`.

### 8.1 Rulings registrados

| ID | Decisión (texto del Owner) | Autoridad | Fecha | Estado | Implementación | Detalles abiertos |
|---|---|---|---|---|---|---|
| **OR-001** (P1-A, P2-C, P3, P4, P5-B) | Cierre de Owner Ruling OR-001: `Empresa` → `Business`; coexistencia temporal; continuidad sin downtime (Ventas, Caja, Catálogo, Compras, Tienda Online, Auth, datos históricos); `"Roonda"` → `"Otra Ronda Más"`; documentar antes de implementar | `13-OR-001-OWNER-RULING-CLOSURE.md` | 2026-09-28 | `OWNER-RULED` — `CLOSED` | `NOT AUTHORIZED` (ver P5-B) | Modelo físico, migraciones, compatibilidad, deploy, rollback, cutover, fin de la coexistencia |
| **OR-002-A** | `User` global → `Membership` N:N → `Business`; `Customer` independiente de `User`, con vínculo opcional; CON-010 `RESOLVED` en dirección conceptual | `15-OR-002-A-OWNER-RULING.md` (+ D-002, D-002-bis) | 2026-09-28 | `OWNER-RULED` — `CLOSED` | `NOT AUTHORIZED` | Modelo físico, lifecycle de `Customer`, esquema de vínculo |
| **OR-002-B** | "La transición de identidad se realiza de forma incremental, con coexistencia temporal y acotada de ambos modelos, compatible con OR-001 P2-C. No se establece una coexistencia prolongada ni permanente." | `18-R2-OWNER-DECISION-CLOSURE-REPORT.md` §1 (confirmación del Owner en sesión, 2026-09-30) | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` | Mecanismo técnico, duración, criterio de fin de la transición |
| **OR-002-C** | "`User` es una identidad global con email único a nivel global." | `18` §1 | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` | Normalización del email, duplicados actuales, constraint física |
| **OR-002-D** | "`Usuario` pasa a `User` más `Membership`, y `Cliente` pasa a `Customer`, manteniendo `Customer` independiente de `User` con vínculo opcional (OR-002-A)." | `18` §1 | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` | Criterio de vinculación `Customer` ↔ `User` (**"mismo email" NO confirmado — `OPEN`**), destino de filas existentes |
| **OR-002-E** | "Durante la transición existe compatibilidad temporal de sesiones y tokens legacy, respetando la continuidad de Auth de OR-001 P3. Al finalizar la transición se invalidan las sesiones y se requiere un nuevo login." | `18` §1 | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` | Diseño del token, formato, duración, momento del corte |
| **OR-002-F** | "Para OR-002 rige `especificación técnica → aprobación del Owner → implementación`, igual que OR-001 P5-B." | `18` §1 | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` hasta que el Owner apruebe explícitamente una versión concreta de la especificación técnica (documento + fecha) | Especificación técnica (`NOT APPROVED`) |
| **P1-A** (opción C) | "`Empresa` → `Business` aplica tanto a la terminología documental y conceptual como al modelo persistente, como destino final de la transformación." | `18` §1 sobre `13` (OR-001 P1-A) | 2026-09-30 | `OWNER-RULED` (alcance de P1-A) | `NOT AUTHORIZED` — el destino persistente final es `Business`; **no** implica que la migración física esté diseñada ni autorizada | Tablas, columnas, FK, índices, constraints, compatibilidad, coexistencia, migración, rollback, deploy, cutover |
| **P5-B** | "Para la transformación `Empresa` → `Business` rige `ESPECIFICACIÓN → APROBACIÓN → IMPLEMENTACIÓN`." | `18` §1 sobre `13` (OR-001 P5-B) | 2026-09-30 | `OWNER-RULED` | `NOT AUTHORIZED` | Especificación técnica (`NOT APPROVED`) |
| **CON-010 / ISS-07** | "OR-002-A es la resolución normativa posterior de CON-010. Estado canónico actual: `RESOLVED` en dirección conceptual (D-002 + D-002-bis + OR-002-A). La implementación sigue `OPEN`. Las referencias históricas `OPEN` se conservan como evidencia y no se borran." | `18` §1, `15` | 2026-09-30 | `OWNER-RULED` — `RESOLVED` (conceptual) | `OPEN` | Lifecycle de `Customer`, modelado físico del vínculo |
| **ISS-08** | Precedencia documental: 1 Owner Ruling primario; 2 Decision Register; 3 SPEC canónica; 4 TO-BE y derivados; 5 Audit (solo evidencia, no crea decisiones); 6 Workshop y preparation (no normativos); 7 Documentación histórica (solo evidencia). Entre dos rulings prevalece el posterior; un documento posterior que use una decisión no prueba su aprobación; las contradicciones no se resuelven en silencio, se registran como conflicto. | `18` §1 | 2026-09-30 | `OWNER-RULED` | n/a (regla documental) | La aprobación formal de los 7 documentos de `00-GOVERNANCE` (todavía `PROPOSED`) sigue siendo **`OWNER APPROVAL REQUIRED`** |
| **D-003 / WhatsApp** | "Wapsell Messaging MVP no depende de WhatsApp." | `18` §1 | 2026-09-30 | `RESOLVED — OWNER-RULED` | Ninguna integración ni remoción implementada. No prohíbe integraciones futuras | Modelo Conversation/Message y demás detalles de D-003 siguen `OPEN` |

### 8.2 Lo que P1-A opción C NO establece

P1-A opción C fija el **destino final** (`Business` persistente). No establece cuándo, cómo, ni en qué
orden se materializa; tampoco diseña ni autoriza migración física. Todo eso está `OPEN` y sujeto a
P5-B/OR-002-F.

### 8.3 Estados que permanecen (sin cambio por R3)

| Elemento | Estado |
|---|---|
| Criterio "mismo email" para vincular `Customer` ↔ `User` | `OPEN` (no confirmado por el Owner) |
| Autorización de implementación F1 | `NOT AUTHORIZED` |
| D-005, OR-003, OR-005, D-006, D-008, D-011, D-013, D-015, D-016, D-017 | `NOT CONSULTED` |
| Especificación técnica | `NOT APPROVED` |
| Implementación | `NOT AUTHORIZED` |
| Gates G5, G7, G8, G9 | `OPEN` |

### 8.4 Precedencia aplicable (ISS-08)

Owner Ruling primario → este Registro → SPEC canónica → TO-BE y derivados → Audit (evidencia) →
Workshop/preparation (no normativos) → documentación histórica (evidencia). Entre dos rulings del Owner
prevalece el posterior. Las auditorías `10-AUDIT/13` y `14` (DRAFT) que rotulan B2/C1/D1/E2/F1 como
"decididas por el Owner" no amplían los textos R2 de §8.1: D1 ("mismo email normalizado = misma persona")
**no** está confirmado y F1 ("implementación autorizada") **no** está confirmado.

---

## 9. Owner Rulings OR-B2 (añadido en Block 2, 2026-10-03)

> **Sección aditiva.** No reemplaza, reescribe ni elimina nada de §1–§8. Las filas D-001…D-018, DEC-001,
> OR-001, OR-002-A…F, P1-A, P5-B, CON-010 e ISS-08 de §8.1 permanecen exactamente como estaban.
> Registra las 26 decisiones explícitas del Owner de la sesión `OR-B2-SESSION-2026-10-03`.
> **Un ruling aprobado NO es autorización de implementación.**
> Texto verbatim íntegro, metadata y referencias históricas: `20-OR-B2-OWNER-DECISIONS-2026-10-03.md`.
> Mapeo a los conflictos C-01…C-22 y lista de abiertos: `21-OR-B2-OWNER-DECISION-CLOSURE-2026-10-03.md`.
> Estado de cada ruling: `OWNER-RULED` a nivel conceptual. Tipos: `NUEVA` · `REAFIRMA` · `PROMUEVE`.
> Detalles marcados `OPEN IMPLEMENTATION DETAIL` u `OPEN OWNER DECISION` no están decididos.

### 9.1 Rulings registrados

Autoridad de todas las filas: `20-OR-B2-OWNER-DECISIONS-2026-10-03.md` (sesión `OR-B2-SESSION-2026-10-03`). Fecha: 2026-10-03. La columna "Decisión" es una síntesis; el texto verbatim del Owner está en `20-…`. Implementación de todas las filas: `NOT AUTHORIZED`.

| ID | Decisión (síntesis; verbatim en `20-…`) | Estado | Tipo / confirma o supersede | Conflicto resuelto | Detalle abierto | Implementación |
|---|---|---|---|---|---|---|
| **OR-B2-001** | Modelo de autorización del MVP: Membership → Role → Permission. No se adopta Profile → Role → Capability → Overrides. | `OWNER-RULED` | **NUEVA.** Extiende (no reemplaza) D-005 (DERIVED) | C-10 (RESOLVED BY OWNER) | Catálogo de Permissions y reglas de precedencia: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-002** | Un token válido no autoriza por sí mismo. Toda operación protegida valida conceptualmente: User autenticado + Business objetivo + Membership válido + autorización por Role/Permission. | `OWNER-RULED` | **PROMUEVE.** Promueve D-006 (DERIVED, cláusula pendiente de ruling) a OWNER-RULED | C-04 (RESOLVED BY OWNER: 4 validaciones conceptuales); C-02/C-03 (PARTIAL) | Mecanismo de token y de enforcement: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-003** | Membership tiene lifecycle conceptual ACTIVE / INACTIVE. Una Membership INACTIVE no permite operar sobre el Business. | `OWNER-RULED` | **NUEVA.** Cierra blocker 8 del Requirements | Blocker 8 (no es un C-xx) | Transiciones, quién desactiva y efectos sobre sesiones: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-004** | Customer y User son entidades diferentes. Customer puede existir sin User. El vínculo Customer → User es opcional. | `OWNER-RULED` | **REAFIRMA.** Reafirma D-002-bis y OR-002-D | C-01 (RESOLVED BY OWNER); C-14 (PARTIAL, junto con 011) | Criterio de vinculación Customer→User ("mismo email", D1): OPEN OWNER DECISION no resuelta por esta decisión | `NOT AUTHORIZED` |
| **OR-B2-005** | Un email normalizado globalmente único identifica a un User. No puede haber más de un User con el mismo email normalizado. | `OWNER-RULED` | **REAFIRMA.** Reafirma OR-002-C | — (ninguno) | Algoritmo de normalización del email: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-006** | Empresa → Business y Usuario → User/Membership por transición incremental con coexistencia temporal y acotada. Coexistencia física, mecanismo, cutover y rollback quedan para la especificación técnica posterior. | `OWNER-RULED` | **REAFIRMA.** Reafirma OR-002-B, OR-001 P2-C y OR-001 P1-A | — (ninguno) | Coexistencia física, mecanismo de migración, cutover y rollback: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-007** | Un User puede tener múltiples Memberships y puede seleccionar/cambiar el Business activo. El mecanismo técnico del Business Switch queda abierto. | `OWNER-RULED` | **NUEVA.** Cierra la parte conceptual del blocker 14 | Blocker 14 (parcial; no es un C-xx) | Mecanismo técnico del Business Switch: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-008** | Membership Roles del MVP: Owner, Admin, Vendedor, Gestor de Stock (nomenclatura normalizada por el Owner; el texto original decía "Operador de Stock"). Customer y Supplier no son Membership Roles. Repartidor queda fuera del MVP: FUTURE / OPEN. | `OWNER-RULED` | **NUEVA.** Define el catálogo de Membership Roles que no estaba aprobado. Normalizada por el Owner (Gestor de Stock; Repartidor fuera del MVP) | C-10 (RESOLVED BY OWNER, junto con 001 y 009); C-11 (OPEN OWNER DECISION: Repartidor queda FUTURE / OPEN fuera del MVP; SaaS Admin sigue sin decisión) | Permisos por rol: OPEN IMPLEMENTATION DETAIL. Repartidor: FUTURE / OPEN. El AS-IS no tiene Admin y PROVEEDOR es un rol de Usuario: brecha AS-IS/TO-BE, no implementada | `NOT AUTHORIZED` |
| **OR-B2-009** | Owner y Admin son roles distintos. Owner = propiedad/control máximo del Business. Admin = administración delegada. | `OWNER-RULED` | **NUEVA.** Separa "Owner/Admin" que figuraba fusionado | C-10 (RESOLVED BY OWNER); ambigüedad Owner/Admin | Permisos concretos de Owner y de Admin: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-010** | Product es global. Los datos comerciales específicos del Business viven en una relación/oferta específica (conceptualmente Product → BusinessProduct). Modelo físico abierto. | `OWNER-RULED` | **NUEVA.** Resuelve la tensión de REQ-CAT-002 con SPEC §3/§10 y con D-001 | C-13 (RESOLVED BY OWNER, a nivel conceptual) | Qué campos son globales y cuáles del Business: OPEN OWNER DECISION. Modelo físico de BusinessProduct: OPEN IMPLEMENTATION DETAIL. Product global no arrastra stock ni precio (D-001, D-014) | `NOT AUTHORIZED` |
| **OR-B2-011** | El Cart pertenece al Customer cuando existe, con vínculo opcional al User. Debe poder existir Customer sin User. | `OWNER-RULED` | **NUEVA.** Resuelve REQ-CART-001 | C-14 (PARTIAL, junto con 004) | Titular del Cart cuando no existe Customer: NO DETERMINABLE CON LA INFORMACIÓN DISPONIBLE (OPEN OWNER DECISION) | `NOT AUTHORIZED` |
| **OR-B2-012** | Order y Sale son entidades diferentes. Order = intención/proceso comercial. Sale = operación económica confirmada. | `OWNER-RULED` | **PROMUEVE.** Promueve D-007 (DERIVED) a OWNER-RULED | C-16 (base; RESOLVED BY OWNER parcialmente junto con 013 y 014) | Atributos y estados de Order y Sale: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-013** | La Sale nace cuando el Order es confirmado/aceptado comercialmente. No se espera a la entrega. | `OWNER-RULED` | **NUEVA.** Cierra BLOCK-ORD-003 y la cláusula de D-008 | C-16 (parcial); C-06 (junto con 012 y 015) | Quién confirma el Order: OPEN OWNER DECISION (REQ-ORD-002 dice "el Customer confirma"; esta decisión dice "confirmado/aceptado comercialmente") | `NOT AUTHORIZED` |
| **OR-B2-014** | El stock se reserva al confirmar el Order. El descuento físico queda sujeto al flujo transaccional de la especificación especializada. No se inventan estados técnicos ni transaction boundaries. | `OWNER-RULED` | **NUEVA.** Cierra BLOCK-ORD-001 solo para la reserva. No altera D-010 | C-16 (parcial) | Momento y flujo del descuento físico: OPEN OWNER DECISION / especificación especializada. Estados técnicos y transaction boundaries: OPEN IMPLEMENTATION DETAIL, NO inventar | `NOT AUTHORIZED` |
| **OR-B2-015** | Una Sale confirmada es inmutable. Las correcciones se hacen por cancelación, reversión o refund, con trazabilidad. | `OWNER-RULED` | **NUEVA.** Cierra la cláusula pendiente de D-008 y REQ-SALE-002 | C-06 (RESOLVED BY OWNER) | Mecanismos concretos de cancelación, reversión y refund: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-016** | Rotación: producto con vencimiento → FEFO; producto sin vencimiento → FIFO. | `OWNER-RULED` | **NUEVA.** Resuelve la contradicción SPEC §22 (FIFO) vs REQ-INV-005 (FEFO) | C-09 (RESOLVED BY OWNER) | Unidad de rotación (lote o fecha): OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-017** | El MVP contempla Locations/Warehouses de forma mínima, con una ubicación principal/default conceptual. Sin modelo físico todavía. | `OWNER-RULED` | **NUEVA.** Resuelve el alcance de ubicaciones del MVP | C-08 (RESOLVED BY OWNER, alcance mínimo) | Cantidad de branches/warehouses del MVP: OPEN OWNER DECISION. Modelo físico de Location: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-018** | Stock negativo no permitido. | `OWNER-RULED` | **NUEVA.** Eleva a OWNER-RULED un requisito derivado. No altera D-010 | — (ninguno directo) | Mecanismo de garantía: OPEN IMPLEMENTATION DETAIL. D-010 sigue NON-COMPLIANT/GAP en el AS-IS (p. ej. AUD-D010-G02); no se declara implementado | `NOT AUTHORIZED` |
| **OR-B2-019** | Messaging es un dominio/módulo funcional de primera clase. UX conversation-centric. "Primera clase" no implica módulo visual independiente. | `OWNER-RULED` | **NUEVA.** Aclara DEC-001 y SPEC §20 sin alterar DEC-001 | C-12 (RESOLVED BY OWNER) | Forma visual/de navegación del módulo: OPEN IMPLEMENTATION DETAIL | `NOT AUTHORIZED` |
| **OR-B2-020** | IA forma parte de la dirección de producto, no opera en el MVP inicial y no se implementan asistentes IA ahora. Wapsell Messaging MVP no depende de WhatsApp. | `OWNER-RULED` | **REAFIRMA + PROMUEVE.** Reafirma DEC-001 y D-003 (WhatsApp OWNER-RULED). Promueve a OWNER-RULED la cláusula "IA inactiva en el MVP inicial" (DERIVED) | — (ninguno) | Condición de activación futura de IA: NO DETERMINABLE CON LA INFORMACIÓN DISPONIBLE | `NOT AUTHORIZED` |
| **OR-B2-021** | Una Conversation comercial pertenece a un Business. Los participantes pueden ser Users/Customers; acciones y datos comerciales quedan contextualizados al Business. | `OWNER-RULED` | **NUEVA.** Resuelve REQ-MSG-003 en el sentido de G65 | C-15 (RESOLVED BY OWNER, coincide con G65) | Customer participante sin User: NO DETERMINABLE CON LA INFORMACIÓN DISPONIBLE (OPEN OWNER DECISION) | `NOT AUTHORIZED` |
| **OR-B2-022** | Workshop 001–490 no es autoridad normativa: es fuente de discovery y produce requisitos candidatos. Una respuesta del Workshop no se vuelve decisión aprobada automáticamente. | `OWNER-RULED` | **NUEVA.** Define el estatus del Workshop 001–490 bajo ISS-08 | C-21 (RESOLVED BY OWNER) | Ninguno propio. Cada REQ sigue siendo candidato hasta que el Owner lo apruebe | `NOT AUTHORIZED` |
| **OR-B2-023** | ISS-08 aprobado como regla formal de precedencia: OWNER RULING > DECISION REGISTER > CANONICAL SPEC > TO-BE > AUDIT > WORKSHOP / PREPARATION > HISTORICAL. Los documentos derivados no adquieren autoridad por existir. | `OWNER-RULED` | **REAFIRMA.** Aprueba formalmente ISS-08, que figuraba OWNER-RULED en R2 y PROPOSED en Source of Truth | C-22 (PARTIAL) | Ubicación de Requirements, Specialized Specs, Contracts y AS-IS en la precedencia: OPEN OWNER DECISION. Los 7 documentos de gobernanza siguen PROPOSED | `NOT AUTHORIZED` |
| **OR-B2-024** | Modular Monolith aprobado como dirección arquitectónica. NO aprobados: NestJS, PostgreSQL, Docker, VPS, GraphQL, Kubernetes ni otro detalle de stack. | `OWNER-RULED` | **PROMUEVE.** Promueve solo la dirección de D-017 (Modular Monolith) | C-07 (PARTIAL); C-03 (PARTIAL) | Stack: NO aprobado (NestJS, PostgreSQL, Docker, VPS, GraphQL, Kubernetes). Cláusula K8s/GraphQL de D-017: sin ruling | `NOT AUTHORIZED` |
| **OR-B2-025** | Returns y Refunds forman parte del Commerce TO-BE. Implementación en etapa posterior. | `OWNER-RULED` | **NUEVA.** Fija el alcance TO-BE de Returns/Refunds | — (hueco del SPEC) | Implementación y reglas: etapa posterior / especificación especializada | `NOT AUTHORIZED` |
| **OR-B2-026** | Pricing y Promotions forman parte del Commerce TO-BE. Reglas concretas para la especificación especializada correspondiente. | `OWNER-RULED` | **NUEVA.** Fija el alcance TO-BE de Pricing/Promotions | — (hueco del SPEC) | Reglas concretas: especificación especializada correspondiente | `NOT AUTHORIZED` |

### 9.2 Aclaraciones del Owner que prevalecen sobre el texto original de OR-B2-008

- Nomenclatura normativa: **Gestor de Stock**. "Operador de Stock" no es nombre normativo.
- Membership Roles del MVP: Owner, Admin, Vendedor, Gestor de Stock. Customer y Supplier no son Membership Roles.
- Repartidor queda fuera del MVP como Membership Role. Estado `FUTURE / OPEN`. No se elimina del producto futuro.
- IDs `OR-B2-001 … OR-B2-026` y `OR-B2-SESSION-2026-10-03` aprobados por el Owner.

### 9.3 Efecto sobre filas históricas (sin modificarlas)

Las filas originales no se tocan. En el alcance exacto indicado, el ruling OR-B2 posterior prevalece (ISS-08). Donde §4 o §8.3 rotulan una decisión como `DERIVED` o `NOT CONSULTED`, ese rótulo se conserva como evidencia histórica; para el alcance listado rige §9.1.

| Fila histórica | OR-B2 | Alcance del efecto | Lo que NO cambia |
|---|---|---|---|
| D-005 (roles y permisos) | 001, 008, 009 | Modelo Membership → Role → Permission y catálogo de Membership Roles del MVP | Catálogo de permisos y precedencia: `IMPLEMENTATION DETAIL` |
| D-006 (4 validaciones) | 002 | Promovida a `OWNER-RULED`: 4 validaciones conceptuales | Mecanismo de token y enforcement |
| D-007 (Order ≠ Sale) | 012 | Promovida a `OWNER-RULED` | Estados y atributos |
| D-008 (Sale) | 013, 015 | Momento de nacimiento de la Sale e inmutabilidad (cláusula pendiente) | Mecanismos de cancelación/reversión/refund |
| D-010 (integridad de Inventario) | 014, 018 | Coherente; no la altera | `NON-COMPLIANT/GAP` en el AS-IS (p. ej. AUD-D010-G02). No se declara implementado |
| D-017 (arquitectura) | 024 | Solo la dirección Modular Monolith | Stack no aprobado. Cláusula K8s/GraphQL sin ruling |
| D-002-bis / OR-002-D | 004 | Reafirmadas | Criterio de vinculación "mismo email" sigue `OPEN` |
| OR-002-B / OR-002-C | 005, 006 | Reafirmadas | Normalización, coexistencia física, cutover y rollback |
| ISS-08 | 022, 023 | Aprobada formalmente (OR-B2-023) | Los 7 documentos de `00-GOVERNANCE` siguen `PROPOSED`. Ubicación de Requirements, Specialized Specs, Contracts y AS-IS en la precedencia: `OPEN OWNER DECISION` |
| DEC-001 / D-003 | 019, 020 | Aclara y reafirma Messaging/IA/WhatsApp | Condición de activación futura de IA: no determinable |

### 9.4 Estados que permanecen (sin cambio por OR-B2)

| Elemento | Estado |
|---|---|
| D-011, D-013, D-015, D-016 (cláusulas no cubiertas por OR-B2) | `OPEN OWNER DECISION` (en §8.3: `NOT CONSULTED`) |
| Vocabulario de estados de Payment (D-011 vs REQ-PAY-003), C-17 | `OPEN OWNER DECISION` |
| Operaciones sensibles de Cash (D-013), C-05 | `OPEN OWNER DECISION` |
| SaaS Admin (C-11) | `OPEN OWNER DECISION`. Repartidor: `FUTURE / OPEN`, fuera del catálogo de Membership Roles del MVP |
| Cantidad de branches/warehouses del MVP | `OPEN OWNER DECISION` |
| Campos globales vs del Business en Product/BusinessProduct | `OPEN OWNER DECISION` |
| Quién confirma el Order | `OPEN OWNER DECISION` |
| Titular del Cart sin Customer; Customer participante de Conversation sin User | `OPEN OWNER DECISION` (no determinable con la información disponible) |
| Criterio "mismo email" para vincular Customer ↔ User | `OPEN` |
| Cláusula K8s/GraphQL de D-017; CON-008, CON-011, GRF-02 | `OPEN` |
| OR-003, OR-005 | Siguen sin definir. Los IDs no se reutilizan |
| Especificación técnica | `NOT APPROVED` |
| Implementación | `NOT AUTHORIZED` |

### 9.5 Precedencia aplicable (ISS-08, aprobada por OR-B2-023)

Owner Ruling → este Registro → SPEC canónica → TO-BE → Audit → Workshop/preparation → histórico. Entre dos rulings del Owner prevalece el posterior. Las contradicciones no se resuelven en silencio: se registran como conflicto. Workshop 001–490 no es normativo (OR-B2-022).

```text
TECHNICAL SPECIFICATION = NOT APPROVED
IMPLEMENTATION = NOT AUTHORIZED
```

> **POST-OR-B3 — Owner Rulings posteriores (2026-10-03).** Las decisiones OR-B3-001…OR-B3-014 fueron aceptadas expresamente por el Owner el 2026-10-03 y registradas en `03-DECISIONS/22-OR-B3-OWNER-DECISIONS-2026-10-03.md`. Por ISS-08, estas decisiones posteriores prevalecen sobre cualquier texto histórico anterior que las contradiga.

| ID | Área | Estado |
|---|---|---|
| OR-B3-001 | Customer/User matching | CLOSED — OWNER RULING |
| OR-B3-002 | Customer/User association | CLOSED — OWNER RULING |
| OR-B3-003 | SaaS Admin | CLOSED — fuera del MVP operativo |
| OR-B3-004 | Locations | CLOSED — Location genérica, MAIN mínimo, múltiples permitidas |
| OR-B3-005 | Product / BusinessProduct | CLOSED — modelo híbrido |
| OR-B3-006 | Order confirmation | CLOSED — acción comercial autorizada por ORDER_CONFIRM |
| OR-B3-007 | Cart sin Customer | CLOSED — permitido; Customer requerido para Order |
| OR-B3-008 | Customer sin User en Messaging | CLOSED — permitido |
| OR-B3-009 | Decremento físico | CLOSED — movimiento de salida físico |
| OR-B3-010 | Cash sensible | CLOSED — permisos específicos |
| OR-B3-011 | Fulfillment | CLOSED — MVP, sin Repartidor como Membership Role |
| OR-B3-012 | Kubernetes / GraphQL | OPEN como decisión técnica; no prohibido ni aprobado |
| OR-B3-013 | G001–G105 | CLOSED — fuente funcional secundaria |
| OR-B3-014 | MFA/2FA | SUPERSEDED por OR-B4-073 (2026-12-30): opcional para todo negocio; obligatorio solo para la administración de Wapsell |

**Límite:** estos rulings no aprueban la Technical Specification ni autorizan implementación.


## 10. Master Owner Recommendation Package — 2026-10-03

**Status:** CLOSED — OWNER ACCEPTED ALL RECOMMENDATIONS

On 2026-10-03 the Owner explicitly accepted all recommendations in the Master Decision Package previously presented in the working session. The consolidated closure is recorded in:

- `03-DECISIONS/30-R8-MASTER-OWNER-DECISION-CLOSURE-2026-10-03.md`

This acceptance consolidates product and architectural directions across identity/tenancy, authorization, authentication/session, commerce, inventory, payments/cash, fulfillment, messaging, branding, audit/notifications, migration and implementation readiness.

### Authority treatment

1. Existing Owner rulings remain authoritative where they cover the same subject.
2. The master closure does not retroactively alter historical evidence.
3. Technical mechanisms explicitly left OPEN by a higher-authority ruling remain OPEN until separately closed.
4. The accepted package does not authorize schema changes, migrations, destructive code changes, deployment or production cutover.
5. Implementation remains NOT AUTHORIZED until the implementation-readiness gates are satisfied.

### Consolidated accepted directions

- Membership → Role → Permission is the authorization model.
- JWT-centric authentication is the approved incremental authentication direction; JWT alone is not authorization.
- Application-level tenant isolation is the approved tenant-isolation direction.
- Active Business Context is server-established and must correspond to an ACTIVE Membership.
- Owner/Admin MFA is mandatory.
- Customer remains distinct from User; Customer↔User association is controlled.
- Product identity is global conceptually; BusinessProduct carries Business-specific commercial configuration.
- Cart may exist anonymously, but Customer is required before Order.
- Order and Sale remain distinct; Sale is born at commercial confirmation.
- Confirmed Orders reserve stock; physical decrement is represented by actual stock-out movement.
- Negative stock is prohibited; FEFO/FIFO rules apply as approved.
- Inventory is Business-owned; Location is generic with MAIN minimum.
- Payment is separate from Sale; AR/Cuentas por Cobrar is in MVP; Cash is Business-scoped and sensitive operations require explicit Permissions.
- Fulfillment remains under Orders; Repartidor is outside MVP Membership Roles.
- Returns/Refunds and Pricing/Promotions belong to the Commerce TO-BE direction.
- Messaging is first-class, Business-scoped and does not depend on WhatsApp for MVP; AI is inactive in MVP.
- Business Brand is customer-facing over the common Wapsell Design System.
- Modular Monolith is the approved architectural direction.
- Migration remains incremental with controlled coexistence and traceability.

For the complete 43-item accepted package and its implementation-boundary treatment, the master closure artifact above is authoritative for the consolidation, subject to the precedence rule in this register.

**Evidence:** DOCUMENTADO — Owner acceptance in the 2026-10-03 working session.
**Implementation status:** NOT AUTHORIZED.


## R8-ORD-002 — OWNER RULING — 2026-10-03

The Owner explicitly accepted all recommendations A1–L1 from the R8-ORD-002 Order/Sale States and Effects workshop. The authoritative closure is:

`03-DECISIONS/38-R8-ORD-002-OWNER-DECISION-ORDER-SALE-STATES-EFFECTS-2026-10-03.md`

Approved direction:

- A1 — retain the AS-IS Order state vocabulary as transformation starting point, with semantic reconciliation.
- B1 — CONFIRMADO is the commercial confirmation boundary.
- C1 — delivery does not create the Sale or redefine its economic boundary.
- D1 — cancellation before physical exit releases the applicable reservation without inventing a physical stock-out.
- E1 — retain PARCIALMENTE_ENTREGADO as an operational Order state.
- F1 — CANCELADO is terminal.
- G1 — retain CONFIRMADA / ANULADA as conceptual Sale starting vocabulary.
- H1 — confirmed Sale is immutable; corrections use explicit traceable operations.
- I1 — Order and Sale have separate lifecycles.
- J1 — Payment does not determine the Sale lifecycle state.
- K1 — ENTREGADO represents fulfillment completion, not Sale/payment/cash completion.
- L1 — cross-domain correction effects belong to the respective specialized domains.

This ruling closes the conceptual Order/Sale lifecycle boundary. Exact technical state enforcement and cross-domain cancellation/reversal/refund effects remain OPEN in their respective specialized specifications.

**Status: APPROVED — OWNER-VERIFIED — IMPLEMENTATION NOT AUTHORIZED.**

## R8-PAY-002 — OWNER RULING — 2026-10-03

The Owner explicitly accepted all recommendations A1–H1 from the R8-PAY-002 Payment Lifecycle and Reconciliation assessment. Authoritative closure: `03-DECISIONS/39-R8-PAY-002-OWNER-DECISION-PAYMENT-LIFECYCLE-RECONCILIATION-2026-10-03.md`.

Approved direction:
- A1 — retain AS-IS Payment state vocabulary as transformation starting point, with semantic reconciliation.
- B1 — controlled manual payments may be approved at registration; external-provider payments may remain asynchronous.
- C1 — Payment lifecycle is independent from Sale lifecycle.
- D1 — partial payment is valid.
- E1 — overpayment is rejected by default.
- F1 — refund/reversal is an explicit traceable Payment operation.
- G1 — Payment and AR application remain distinct.
- H1 — Payment reconciliation remains distinct from Cash and AR reconciliation.

Exact transition enforcement, external provider mechanics, idempotency, refund persistence, Payment↔Cash effects, AR allocation, Cash reconciliation and technical contracts remain OPEN. **Implementation remains NOT AUTHORIZED.**


## R8-PAY-003 — OWNER RULING — 2026-10-03

The Owner accepted all recommendations A1, B3, C1, D1, E1, F2, G1 and H1. Authoritative closure: `03-DECISIONS/41-R8-PAY-003-OWNER-DECISION-PAYMENT-CASH-AR-EFFECTS-2026-10-03.md`.

Approved direction: Payment may affect Cash according to payment method; timing depends on method/evidence; Payment and AR application remain distinct; Payments may be allocated partially/fully across AR obligations; Payments may exist without AR; partial Payment does not automatically create AR; refunds may produce compensating Cash effects when applicable; Sale cancellation does not erase historical Payments and compensating effects belong to the respective domains.

Exact Cash/AR mechanics, reconciliation, provider mechanics, refund/cancellation workflows and technical contracts remain OPEN. **Implementation remains NOT AUTHORIZED.**

## 9. B2 Owner Decision Closure — 2026-10-04

The Owner accepted the B2 closure recommendations recorded in:
`03-DECISIONS/47-B2-OWNER-DECISION-CLOSURE-2026-10-04.md`

This is a downstream canonical addendum to the earlier register. Historical D-xxx rows are not rewritten.

| ID | Direction | Status |
|---|---|---|
| 1 | At most one ACTIVE Membership per `(User, Business)`. | ACCEPTED |
| 2 | Customer responses retain the cross-cutting security boundary against exposing secrets/authorization-sensitive data. | ACCEPTED |
| 3 | Legacy retirement is a separate process/cutover gate, not a runtime invariant. | ACCEPTED |
| 4 | Exactly one effective Role per Membership in MVP. | ACCEPTED |
| 5 | Permission domains are conceptually approved; atomic IDs, exact matrix rows and persistence remain OPEN. | ACCEPTED |
| 6 | Legacy `UsuarioPermiso`/`Permiso` requires explicit reviewed mapping to target Role→Permission before retirement. | ACCEPTED |
| 7 | Legacy coexistence is bounded and temporary; exact duration/cutover mechanics remain OPEN. | ACCEPTED |
| 8 | Protected operations revalidate current server-side authorization state; no latency SLA is fixed. | ACCEPTED |
| 9 | Public/pre-context paths may operate without Business Permission; protected Business-scoped operations fail closed without applicable authorization. | ACCEPTED |
| 10 | Critical-operation additional authorization control is preserved conceptually; exact design is deferred to a dedicated downstream contract. | ACCEPTED |

These rulings close the corresponding B2 normative questions without authorizing implementation, schema changes, migration, deployment or legacy deletion.

**Authority:** Owner acceptance, 2026-10-04.

## 10. B3 Tests/Evals Owner Decision Closure — 2026-10-04

The Owner accepted the 25 B3 Tests/Evals decisions (B3-TEST-001 … B3-TEST-025) recorded in:
`03-DECISIONS/48-B3-TESTS-EVALS-OWNER-DECISION-CLOSURE-2026-10-04.md`

This is a downstream canonical addendum to the earlier register. Historical D-xxx rows are not rewritten.

| IDs | Direction | Status |
|---|---|---|
| 001 | Canonical test level: unit + PostgreSQL/Prisma integration (unit first); E2E deferred until auth/Business context is sufficiently implemented. | ACCEPTED |
| 002-004 | Existing seed + B3 fixtures; two Businesses + users/memberships + needed entities; Businesses created inside each suite with IDs in variables. | ACCEPTED |
| 005, 021 | Verify the observable isolation property (and the mechanism when useful); PASS requires the expected result and, for mutations, the final persisted state. | ACCEPTED |
| 006, 017 | Server context determines the Business on creation; a client `empresaId` cannot override it. | ACCEPTED |
| 007-009, 018, 019 | Cross-Business read never returns the other Business's record (no imposed error code); update/delete affect only the current Business and are not allowed across Businesses; unique lookups tested only through existing mechanisms. | ACCEPTED |
| 010, 020 | Nested/related ownership: direct FK + nested writes + relevant indirect relations. | ACCEPTED |
| 011 | Legajo/DocumentoLegajo remain OPEN / NOT TESTABLE; no tenant rule invented. | ACCEPTED |
| 012-014 | Transactions preserve the Business context; unsupported operations fail explicitly; the currently relevant raw SQL surface is tested (raw SQL not prohibited in general). | ACCEPTED |
| 015, 016 | Absent or invalid context fails closed. | ACCEPTED |
| 022, 023 | `[T]` only for an executed specific test with a verifiable result; `[E]` only for real execution on target infrastructure with evidence. | ACCEPTED |
| 024, 025 | Failures are classified before any change; B3 Tests/Evals close only with criteria derived, tests implemented and executed, evidence recorded and every failure resolved or formally open/classified. | ACCEPTED |

These rulings close the corresponding B3 Tests/Evals method questions without authorizing implementation, schema changes, test execution or any claim of B3 readiness.

**Authority:** Owner acceptance, 2026-10-04.


## 10. B3 ownership and B4 Implementation Readiness Owner decisions — 2026-10-04

### B3 — Owner Decision 49

**Status:** APPROVED — PROPAGATED.

Legajo and DocumentoLegajo are Business-scoped entities and must have deterministic Business ownership. This closes the former ISO-OPEN-001 / ISO-AMBIG-001 ambiguity and establishes ISO-009 as the canonical B3 invariant. The physical schema/enforcement mechanism remains technical and downstream.

**Implementation:** NOT AUTHORIZED. **Verification:** pending.

### B4 — OD-B4-01

**Status:** APPROVED — PROPAGATED.

B4 is the transversal Implementation Readiness stage over B1/B2/B3, not a new domain block.

### B4 — OD-B4-02

**Status:** APPROVED — PROPAGATED.

Verification infrastructure may be implemented before B3 is fully VERIFIED, subject to task-local authorization, provided it does not modify product behavior, schema, migrations, domain contracts or normative decisions.

References:
- 03-DECISIONS/49-B3-LEGAJO-DOCUMENTOLEGajo-OWNER-DECISION-CLOSURE-2026-10-04.md
- 03-DECISIONS/50-B4-IMPLEMENTATION-READINESS-OWNER-DECISIONS-2026-10-04.md

## 11. FS-1 / FS-1a Customer BusinessContext Owner Decision — 2026-10-07

### D-SC01-02

**Status:** APPROVED — RECORDED.

L2 is approved for the interpretation of I-SC01-05: `Cliente.empresaId` may be used by `BusinessContextService.resolveForCustomer()` as persisted relationship data to resolve the Business associated with an authenticated Customer. This does not constitute a second tenant authority or parallel tenancy mechanism.

The canonical tenant authority remains **BusinessContext**. The legacy JWT `empresaId` claim is not authoritative for Customer BusinessContext resolution.

**Consequences:**
- No schema change is required by this decision.
- No second identity, tenancy or authorization mechanism is introduced.
- FS-1/FS-1a may use the existing `Cliente.empresaId` relation through the canonical BusinessContext resolver.
- CI/B4 coverage and FS-1a Gate closure remain separate verification concerns.

**Authority:** Owner approval, 2026-10-07.  
**Authoritative document:** `03-DECISIONS/52-FS1A-CUSTOMER-BUSINESSCONTEXT-OWNER-DECISION-2026-10-07.md`.


## 10. AUTH/TENANCY TECHNICAL DECISION CLOSURE — 2026-10-24

**Authority:** Owner explicitly accepted recommendations T-01 through T-10 in the 2026-10-24 working session.  
**Canonical closure:** `03-DECISIONS/48-AUTH-TENANCY-TECHNICAL-DECISION-CLOSURE-2026-10-24.md`  
**Status:** OWNER-ACCEPTED — CLOSED AT POLICY/DIRECTION LEVEL  
**Implementation:** NOT AUTHORIZED by this closure alone.  
**Schema / migrations / runtime / production cutover:** NOT AUTHORIZED by this closure alone.

The following directions are now accepted for downstream propagation:

| ID | Accepted direction | Remaining implementation detail |
|---|---|---|
| T-01 | Normalize email for identity lookup and comparison by trimming surrounding whitespace and normalizing to lowercase before registration, lookup, and comparison. | Audit existing duplicates/collisions and determine safe data cleanup and physical constraints before enforcing uniqueness. |
| T-02 | Google OAuth identity linking requires a verified provider email. Never link an existing User solely because an unverified or otherwise untrusted email string matches. | Exact provider response handling, error UX, and account recovery flow. |
| T-03 | JWT is an authentication/session-context mechanism, not the authorization source. Keep claims minimal; do not make embedded Permission lists authoritative. | Exact claims, signing/key management, token transport, lifetime, refresh/continuation, and storage. |
| T-04 | Protected operations revalidate current server-side Membership and authorization state. Access revocation must not depend solely on access-token expiry. | Revocation/session mechanism and operational latency characteristics; no fixed SLA is established here. |
| T-05 | Business Switch is a controlled server-side operation. A requested Business is accepted only after validating an ACTIVE Membership and establishing a server-trusted Business Context. | Endpoint/protocol, response contract, and context transport. |
| T-06 | Application-level tenant isolation is mandatory across all protected reads and writes, including ORM operations that bypass existing extensions and raw database paths. | Exact enforcement architecture and endpoint/query-level implementation. |
| T-07 | API responses must not expose passwords/hashes, tokens, authentication provider identifiers, or other secrets and authorization-sensitive fields. | Per-resource response DTO/projection and regression test coverage. |
| T-08 | MFA/2FA is mandatory for Owner and Admin. | Provider/protocol, enrollment, challenge, recovery, and enforcement mechanics. |
| T-09 | Every route must be explicitly classified as public/pre-context or Business-protected. Business-protected routes fail closed unless the applicable authorization is established. | Canonical atomic Permission IDs, complete Role→Permission matrix, and endpoint mapping. |
| T-10 | Security-sensitive changes and commercially relevant operations require appropriate traceability, including Membership/Role/Permission changes, Business Context changes, and sensitive session events. | Event schema, retention, storage, access controls, and domain-specific audit coverage. |

### Deferred by design

The following remain downstream design decisions and must not be guessed during implementation: physical schema and constraints; legacy data reconciliation; exact token/session implementation; revocation storage; Business Switch API protocol; MFA technology; atomic Permission identifiers and complete permission matrix; endpoint-level permission assignments; audit event schema/retention; coexistence duration; cutover/rollback mechanics.

### Gate

These decisions authorize propagation into the canonical TO-BE, contracts, invariants, test specifications, and transformation traceability. They do **not** by themselves authorize schema changes, migrations, code implementation, destructive legacy retirement, deployment, or production cutover. Implementation readiness remains subject to the existing governance gates.


---

## 11. AUTH-ARCH-OWNER-APPROVAL — 2026-11-04

**Status:** APPROVED — ARCHITECTURAL DIRECTION FOR MVP  
**Authority:** Explicit Owner approval of AUTH-01 through AUTH-12 on 2026-11-04.  
**Canonical closure:** [53-AUTH-ARCHITECTURE-OWNER-APPROVAL-2026-11-04.md](53-AUTH-ARCHITECTURE-OWNER-APPROVAL-2026-11-04.md)

The Owner approved the following directions:

| ID | Approved direction | Remaining technical detail |
|---|---|---|
| AUTH-01 | Canonical MVP roles: `OWNER`, `ADMIN`, `VENDEDOR`, `GESTOR_DE_STOCK`. | Physical representation and legacy-role mapping. |
| AUTH-02 | `Membership` is the sole effective-role authority. | Persistence contract and disposition of parallel RoleGrant structures. |
| AUTH-03 | One canonical `Permission` catalogue. | Atomic IDs, names, domains and persistence. |
| AUTH-04 | Fixed `Role → Permission` matrix for MVP. | Exact matrix rows and complete catalogue. |
| AUTH-05 | Multi-business Membership; explicit server-side Business Switch. | Protocol, context binding and session contract. |
| AUTH-06 | JWT carries authenticated identity and signed context; authorization is always server-side. | Claims, signature/key lifecycle, refresh, revocation and transport. |
| AUTH-07 | Explicit `Usuario.id → User.id` mapping. | Integrity and reconciliation behavior. |
| AUTH-08 | One authorization engine; `@Authorize` and `@RequirePermission` are transitional adapters. | Engine and adapter contract. |
| AUTH-09 | Progressive Guard integration; no immediate global activation. | Route-level rollout and ordering. |
| AUTH-10 | Explicit endpoint policy classification; unknown policies fail closed. | Complete route inventory and mapping. |
| AUTH-11 | Reviewed mapping and gradual transition from `UsuarioPermiso`. | Mapping, parity, cutover and rollback. |
| AUTH-12 | Incremental, reversible, tested migration. | Stages, evidence and rollback gates. |

This closure supersedes incompatible P1-2 authorization design choices for the MVP target state. Historical P1-2 artifacts remain evidence but are not current normative designs.

**Implementation boundary:** architectural direction and documentary propagation are approved. Code, schema, migrations, seeds, data changes, destructive legacy retirement, deployment and production cutover remain **NOT AUTHORIZED**.

The 2026-10-24 T-01…T-10 closure remains binding; this decision refines authorization architecture without weakening server-side validation, tenant isolation, explicit route classification or auditability.


---

## 12. OR-B4 — General SPEC approval — 2026-11-10

**Status:** APPROVED — OWNER RULING
**Authority:** Explicit Owner acceptance on 2026-11-10 ("Acepto todas las recomendaciones , quiero que tomes ese spec para seguir con el proyecto"), plus two explicit answers resolving conflicts with R8-ORD-002 and R8-ID-002.
**Canonical ruling:** [54-OR-B4-SPEC-GENERAL-APPROVAL-2026-11-10.md](54-OR-B4-SPEC-GENERAL-APPROVAL-2026-11-10.md)

| ID | Approved direction |
|---|---|
| OR-B4-001 | General SPEC approved; existing implementation accepted as AS-IS; gaps become backlog; incremental implementation authorised through gated, tested PRs (destructive migrations and legacy cut-overs still need an explicit Owner decision). |
| OR-B4-002 | §15 items that are not MVP-core stay `OPEN` for specialized specs; none blocks approval. |
| OR-B4-003 | v0.4 review decisions formalised with citable IDs (existing R8 IDs reused; OR-B4-021…023 new). |
| OR-B4-004 | Single canonical file `00-WAPSELL-SPEC-GENERAL.md`; the `-v0.4` file is `HISTORICAL`. |
| OR-B4-005 | Specialized specs subordinate and pending reconciliation; the General SPEC prevails. |
| OR-B4-006 | MVP roles OWNER / ADMIN / VENDEDOR / GESTOR_DE_STOCK; transitional `ASISTENTE_LOCAL → VENDEDOR`; PROVEEDOR and REPARTIDOR are not Membership Roles. |
| OR-B4-007 | Permission catalogue and Role→Permission matrix in a separate Authorization spec (non-blocking). |
| OR-B4-008 | Membership states ACTIVE / SUSPENDED / INACTIVE (extends R8-ID-002). |
| OR-B4-009 | MFA mandatory for Owner/Admin before onboarding a second Business; enabled now for the Otra Ronda Más Owner. |
| OR-B4-010 | Coexistence cut-over by criteria, not by date. |
| OR-B4-011 | Product/BusinessProduct in stages (current Producto acts as BusinessProduct). |
| OR-B4-012 | Stock reservation at Order confirmation implemented in the MVP (R8-INV-002). |
| OR-B4-013 | Order states: R8-ORD-002 prevails (AS-IS vocabulary as starting lifecycle). |
| OR-B4-014 | "Consumidor Final" first, then anonymous Cart, both in the MVP. |
| OR-B4-015 | One MAIN Location per Business now (R8-INV-003). |
| OR-B4-016 | Real Mercado Pago in the MVP; Stripe later. |
| OR-B4-017 | Purchases code kept, outside MVP scope. |
| OR-B4-018 | Messaging approved as is; G001–G105 reconciled later. |
| OR-B4-019 | REST for the MVP; GraphQL and Kubernetes `OPEN`; Modular Monolith confirmed. |
| OR-B4-020 | Platform admin kept for internal Owner use; permissions in the Authorization spec. |
| OR-B4-021 | Accounts Receivable / Cuentas Corrientes in the MVP (formalises the v0.4 review). |
| OR-B4-022 | Generic Customer "Consumidor Final" (formalises the v0.4 review). |
| OR-B4-023 | Cash sensitive operations governed by specific Permissions (formalises the v0.4 review). |

**Supersedes for the MVP:** the `IMPLEMENTATION = NOT AUTHORIZED` boundary stated by earlier rulings (OR-B2, OR-B3, R8, AUTH-01…12), within the scope of OR-B4-001. Those rulings remain in force otherwise.

**Documentation defect noted:** §11 (AUTH-ARCH-OWNER-APPROVAL) appears twice above with the same content; the duplicate is not normative.

### OR-B4-024 — Authorization spec approval — 2026-11-10

**Status:** APPROVED — OWNER RULING
**Spec:** `06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md` v0.2 (backlog #161)

The Owner approved the canonical Permission catalogue, the platform scope, the Role → Permission matrix and the
transition stages, answering the four open matrix questions (verbatim answers):

| Question | Owner answer |
|---|---|
| Can a Vendedor confirm orders (`ORDER_CONFIRM`)? | "Sí (Recomendado)" |
| Can a Vendedor register cash expenses (`CASH_EXPENSE`)? | "Sí, gastos chicos (Recomendado)" |
| Does a Gestor de Stock manage the catalogue (`CATALOG_MANAGE`)? | "Sí, sin precios (Recomendado)" |
| Does an Admin configure the Brand (`BRAND_MANAGE`)? | "Solo el Owner (Recomendado)" |

Implementation follows the stages of §5.3 under OR-B4-001; stage 5 (retiring the legacy source of truth and
`CapabilityGrant` overrides) still requires an explicit Owner decision.


### OR-B4-025 — Authorization stage 3 decisions and cut-over authorisation — 2026-11-10

**Status:** APPROVED — OWNER RULING
**Spec:** `06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md` v0.3 §2, §4, §5.4 (backlog #161)

The Owner first answered "Si apruebo los requerimientos"; the scope was then confirmed question by question
(verbatim answers):

| Question | Owner answer |
|---|---|
| Authorise the cut-over: the canonical engine (role matrix) decides instead of per-user permissions (`OR-B4-010`)? | "Sí, con plan previo (Recomendado)" |
| Does creating a product also require `PRICING_CHANGE`? | "Sí, requiere PRICING_CHANGE (Recomendado)" |
| Which permission cancels a pending payment (`POST /pagos/:id/cancel`)? | "PAYMENTS_REGISTER (Recomendado)" |
| Add read permissions for returns and purchases? | "Sí, RETURNS_VIEW y PURCHASES_VIEW (Recomendado)" |

Effects:

- Catalogue: `RETURNS_VIEW` and `PURCHASES_VIEW` added (38 permissions). Matrix: Owner and Admin both; Vendedor
  `RETURNS_VIEW`; Gestor de Stock both.
- Cash `Ingreso` / `Egreso` as `CASH_EXPENSE` and `arqueo` as `CASH_CLOSE` are accepted as declared (covered by the
  initial "apruebo los requerimientos").
- Cut-over: authorised **subject to a prior plan** (production divergence report and activation with immediate
  rollback) that the Owner approves before activation. Until then the engine stays in shadow mode.

### OR-B4-026 — Authorization cut-over plan approval — 2026-11-11

**Status:** APPROVED — OWNER RULING
**Plan:** `06-SPECIFICATIONS/SPECIALIZED/05a-AUTHORIZATION-CUTOVER-PLAN.md` v0.2 (backlog #161)

Asked to approve the plan required by OR-B4-025 — activate now while the production database is empty, `PROVEEDOR`
and `REPARTIDOR` lose staff access (OR-B4-006), steps 1–4 (`AUTHZ_ENGINE_MODE` shadow/enforce, B4 in enforce mode,
activation, observation) and rollback to the previous image — the Owner answered (verbatim): "Si".

The legacy tables (`UsuarioPermiso`, `Permiso`, `RoleTemplate`, `CapabilityGrant`) are kept; retiring them is stage 5
and still requires a separate Owner decision.

### OR-B4-027 — Canonical Membership Roles and transition (#160) — 2026-11-11

**Status:** APPROVED — OWNER RULING
**Spec:** `06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md` §5.2, §5.4 (stage 4)

Owner answers (verbatim):

| Question | Owner answer |
|---|---|
| Add ADMIN, VENDEDOR and GESTOR_DE_STOCK to `RolUsuario` in production (additive, `db push`)? | "Sí, agregar los 3 (Recomendado)" |
| ASISTENTE_LOCAL → VENDEDOR transition? | "Convertir ya + alias hasta 2026-12-31 (Recomendado)" |
| Turn the Owner-only service checks (all conversations, suspend/reactivate Memberships, approve wholesale dossiers) into canonical permissions per the matrix? | "Sí, según la matriz (Recomendado)" |
| Which roles can be invited as staff? | "ADMIN, VENDEDOR, GESTOR_DE_STOCK (Recomendado)" |
| Dossier for ADMIN and GESTOR_DE_STOCK? | "Lo mismo que el Vendedor (Recomendado)" |

Effects:

- `RolUsuario` gains `ADMIN`, `VENDEDOR`, `GESTOR_DE_STOCK` (additive). No value is removed.
- `ASISTENTE_LOCAL` is an alias of `VENDEDOR` until **2026-12-31**. New invitations create `VENDEDOR`; a pending
  `ASISTENTE_LOCAL` invitation activates as `VENDEDOR`; existing rows are converted by a reversible script with a
  manifest (AUTH-12). Removing the value from the enum after the deadline needs a separate Owner decision.
- Staff invitations offer `ADMIN`, `VENDEDOR`, `GESTOR_DE_STOCK` only. `PROVEEDOR` / `REPARTIDOR` are no longer
  offered (OR-B4-006). The wholesale invitation keeps its internal placeholder.
- `VENDEDOR`, `ADMIN` and `GESTOR_DE_STOCK` require the same dossier as `ASISTENTE_LOCAL` (personal data and documents,
  Owner approval).
- The Owner-only service checks follow the matrix: reading every conversation and administering conversations need
  `MESSAGING_MANAGE`; suspending/reactivating Memberships needs `USERS_MANAGE`, and only an Owner acts on an Owner
  Membership. Both permissions belong to Owner and Admin only.
- Wholesale dossier approval: **Owner and Admin**, as approved. It is checked by canonical role, not by
  `CUSTOMERS_MANAGE`, because the matrix also grants `CUSTOMERS_MANAGE` to the Vendedor (the question as asked described
  it as Owner/Admin). A dedicated permission is an open item.

### OR-B4-028 — Catalog categories and internal product code for new businesses — 2026-11-12

**Status:** APPROVED — OWNER RULING

Context (AS-IS before this decision): every `Producto` requires the 4 hierarchy levels
(Familia → Subfamilia → Tipo → Subtipo), but the API only exposed `GET /catalogo/jerarquia`; a business created with
`business:create` had no hierarchy and could not create any product. `Producto.codigoInterno` is required and unique
per Empresa with no generation policy (scaffolding-notas §SKU).

Owner answers (verbatim):

| Question | Owner answer |
|---|---|
| How to handle categories on the Catálogo screen? | "Category + subcategory (Recommended)" |
| Internal product code (SKU)? | "Automatic, editable (Recommended)" |

Effects:

- The panel manages **category** (= Familia) and optional **subcategory** (= Subfamilia). Creating a category also
  creates its "General" Subfamilia; every Subfamilia gets a "General" Tipo and Subtipo (prefix `GEN`, the convention
  already documented in `CreateProductDto`). Tipo/Subtipo are not shown in the panel. No schema change.
- Prefixes (`Char(3)`) are derived from the name (uppercase, no accents) and made unique within their scope.
- `codigoInterno` becomes optional on create: when omitted, the API generates `<Familia prefix>-<4-digit sequence>`
  (e.g. `BEB-0001`), unique per Empresa. A code typed by the user is kept as is; a duplicate is rejected.

### OR-B4-029 — Server-side Cart belongs to the authenticated Customer — 2026-11-12

**Status:** APPROVED — OWNER RULING

Context (AS-IS before this decision): every `/cart` endpoint was `@Public()`. `POST /cart` took `customerId` from the
request body and the Business from the `TIENDA_EMPRESA_ID` environment variable, so anyone who knew a customer id could
read and change that customer's cart, and the cart could only serve one Business. `Cart.customerId` is non-null, so a
truly anonymous server cart needs a schema change.

Owner answer (verbatim): "Logged-in customer only (Recommended)".

Effects:

- `/cart` requires a customer session (`CUSTOMER_POLICY`). The Customer and the Business come from the session through
  `BusinessContextService.resolveForCustomer`, never from the request. A staff token is refused.
- Every `/cart/:id…` operation first checks that the cart belongs to that Customer in that Business; otherwise 404.
- A visitor without a session keeps the cart in the browser (as the storefront already does) and it is saved on the
  server when they sign in or register. OR-B3-007 / OR-B4-014 (anonymous server cart) stay as the target; implementing
  them needs a schema change and a separate decision.
- No schema change.

### OR-B4-030 — Store per Business and customer account per store — 2026-11-12

**Status:** IMPLEMENTED — follows OR-B4-029; the checkout rule below is open to Owner revision

Context (AS-IS before this change): the public store (`/tienda` in the web, `/tienda/*` in the API) and customer
register/login (`/auth/cliente/registro|login`) served a single Business fixed by the `TIENDA_EMPRESA_ID` environment
variable. The API already had slug-scoped catalog endpoints (`/:businessSlug/tienda/*`, STORE-V1-02) without a web
page using them. `Cliente` is per Empresa (`@@unique([empresaId, email])`).

Effects:

- Web: each Business has its store at `/tienda/:slug` and its customer account at `/tienda/:slug/cuenta` (sign in,
  create an account, my orders, sign out). The legacy `/tienda` page and API routes are unchanged.
- API: `GET /:slug/tienda` (public store name), `POST /auth/cliente/negocio/:slug/registro|login`, and
  `POST|GET /:slug/tienda/mis-pedidos` (signed-in customer, `CUSTOMER_POLICY`). The Business always comes from the slug
  and the Customer from the session; a customer of another Business gets 403.
- Accounts are per store: the same email can hold separate accounts in two Businesses, and an account never signs in
  to another store.
- The customer session is a separate httpOnly cookie on the web server (`__wapsell_customer`); the staff session is
  untouched and the token never reaches the browser.
- A visitor's cart lives in the browser; on sign-in it is merged into the account's server cart (OR-B4-029) and kept
  in sync from then on.
- In the new store an order is confirmed only by a signed-in customer, with the name/email/phone of their account
  (consistent with the Owner's "Logged-in customer only" in OR-B4-029). The anonymous order endpoint stays for the
  legacy page. Open for the Owner: anonymous `POST /:slug/tienda/pedidos` identifies the customer by email and
  overwrites that customer's name and phone, so a third party can order in someone else's name.
- No schema change.

### OR-B4-031 — A store customer's chat opens with the Business Owner — 2026-11-12

**Status:** APPROVED — OWNER RULING (closes, for customer-initiated chats, the "asignación" item left open in D-003)

Context (AS-IS before this decision): `MessagingService` already accepted a Customer as actor (participant, author,
idempotent send), but every HTTP route required `MESSAGING_USE`, so a customer could not write. Who receives a
conversation a customer starts was not decided (D-003: asignación `OPEN`).

Question asked: "When a customer writes from the store for the first time, who on the team receives the
conversation?" Owner answer (verbatim): "El Owner (Recommended)".

Effects:

- Web: `/tienda/:slug/chat` (signed-in customer; a visitor is sent to sign in and back), linked from the store header
  and an "Escribinos" button. New answers appear every 5 s while the page is visible (same polling as the panel).
- API: `GET /:slug/tienda/chat` and `POST /:slug/tienda/chat/mensajes` (`CUSTOMER_POLICY`). The Customer comes from the
  session and must belong to the Business of the slug (403 otherwise); staff tokens are refused.
- The customer's chat is their most recently active conversation in that Business (including one the team opened from
  Clientes → "Escribirle"). If there is none, the first message opens a DIRECT conversation Customer ↔ the Business's
  ACTIVE Owner (conversation admin), associated to the Customer. The Owner can add teammates from Mensajes.
- A Business without an active Owner answers 409 ("todavía no puede recibir mensajes"); no conversation is created.
- The customer sees only content, time and whether each message is theirs: no staff identities or internal fields.
- No schema change.

### OR-B4-032 — Each Business collects online payments in its own Mercado Pago account; customers pay after the Business confirms — 2026-11-12

**Status:** APPROVED — OWNER RULING (details D-011 left `OPEN`: credentials and checkout timing)

Context (AS-IS before this decision): `MercadoPagoProviderService` was a mock (invented ids, always "approved", a
signature check that is not Mercado Pago's scheme). Production had one global `MERCADOPAGO_ACCESS_TOKEN` (a real MLA
account), so every store would have collected into that single account.

Questions and Owner answers (verbatim):
- "¿A qué cuenta de Mercado Pago entra la plata que pagan los clientes de cada tienda?" → "Cada negocio la suya (Recommended)".
- "¿Cuándo paga el cliente un pedido de la tienda o del chat?" → "Después de que el negocio confirma (Recommended)".

Effects:

- Each Business connects its own account through Mercado Pago's official OAuth from the panel (**Cobros**). Wapsell
  never sees the Mercado Pago password; it keeps the access/refresh tokens encrypted (AES-256-GCM, key
  `MERCADOPAGO_TOKEN_KEY` in the API environment) inside `Empresa.configuracion.mercadoPago`. No schema change.
- One Mercado Pago account can be connected to only one Business (webhooks are routed by the account's user id).
- Platform configuration: the Wapsell application in Mercado Pago Developers (`MERCADOPAGO_CLIENT_ID`,
  `MERCADOPAGO_CLIENT_SECRET`, `MERCADOPAGO_OAUTH_REDIRECT_URI`). The global `MERCADOPAGO_ACCESS_TOKEN` is not used by
  this flow.
- The customer pays an order once the Business has confirmed it (CONFIRMADO onwards; RECIBIDO/CANCELADO cannot be
  paid). The checkout (Mercado Pago preference in the Business's account) charges what is still unpaid; a fully paid
  order cannot be charged again (R8-PAY-002 D1/E1). Payment lifecycle independent of the Sale (R8-PAY-002 C1).
- Payments are recorded only from a webhook signed with Mercado Pago's scheme (`x-signature`, manifest
  `id;request-id;ts`, app secret `MERCADOPAGO_WEBHOOK_SECRET`), reading the payment from Mercado Pago with the
  Business's token; it must be collected by that Business's account and reference one of its orders. Stored as the
  AS-IS `Pago` (`medio=MERCADOPAGO`, `referencia=mercadopago:<id>`, states mapped to `EstadoPago`), idempotent per
  Mercado Pago payment. The return URL never records anything. No schema change.
- Not automatic: refunding a paid order that is later cancelled (done in Mercado Pago; the panel warns).

### OR-B4-033 — PAYMENTS_CONFIGURE: only the Owner connects the payment account — 2026-11-12

**Status:** APPROVED — OWNER RULING (amends the fixed matrix of OR-B4-024)

Question: "¿Quién puede conectar o desconectar la cuenta de Mercado Pago del negocio (la cuenta donde entra la plata)?"
Owner answer (verbatim): "Solo el Owner (Recommended)".

Effects: new canonical permission `PAYMENTS_CONFIGURE` (high sensitivity), held only by OWNER (ADMIN = all except
`BRAND_MANAGE` and `PAYMENTS_CONFIGURE`). Checked when the connection starts and again when Mercado Pago calls back.
Authorization spec updated (§2 catalogue, §4 matrix).

### OR-B4-034 — Customer returns: registered by the team, inspected before restocking, refunded by the original method, 10 days — 2026-11-13

**Status:** APPROVED — OWNER RULING (first slice of the Returns spec; builds on workshop items 391–426)

Context (AS-IS before this decision): `/devoluciones` existed only as a scaffold — every service method threw
`NotImplementedException('P3-2')`. The tables (`DevolucionCliente`, `DevolucionClienteItem`, `Reembolso`) exist in
production.

Questions and Owner answers (verbatim):
- "¿Quién registra una devolución?" → "El equipo en el panel (Recommended)".
- "Cuando el producto vuelve físicamente, ¿qué pasa con el stock?" → "Revisión antes de volver (Recommended)".
- "¿Cómo se devuelve la plata?" → "Por el mismo medio que pagó (Recommended)".
- "¿Hasta cuántos días después de la venta se acepta una devolución?" → "10 días".

Effects:

- Flow `SOLICITADA → AUTORIZADA → RECIBIDA → PROCESADA`. Registering needs `SALES_CREATE` (Owner, Admin, Vendedor);
  authorizing and receiving `REFUNDS_MANAGE`, refunding `PAYMENTS_REFUND` (Owner, Admin); viewing `RETURNS_VIEW`.
  Checked against the role matrix in the controller too (holds in shadow mode).
- Registered from the original sale, up to 10 days after it; never more units than sold minus earlier returns. A return
  never edits the Sale. A sale to "Consumidor final" asks for the customer (the schema requires one; no schema change).
- Receiving inspects each product: "vuelve a la venta" returns the units to the lots the sale took them from (stock
  movement `Entrada`, motivo `Devolución #n`); "descarte" keeps them out of stock.
- Refund by the method the sale was paid with, never more than what was collected minus earlier refunds of that sale.
  Cash leaves the open register as a `Devolucion` cash movement; transfer/QR/Mercado Pago are recorded as
  `PENDIENTE_MANUAL` for the team to return outside Wapsell.
- Cash count fix in the same change: expected cash now subtracts `Egreso` (a manual cash-out the Caja screen offers, which
  was ignored) and `Devolucion`.
- Not in this slice (workshop items still open): customer-initiated returns from the store, exchanges, rejection after
  inspection, configurable rules per Business/Product/Customer, events in the conversation.

### OR-B4-035 — Customer returns, second round: 13 rules — 2026-11-13

**Status:** APPROVED — OWNER RULING. Owner answer (verbatim) to the 13 proposals with three options each: "All recommended ITS ok".

1. Customers request returns from "Mis pedidos" in the store; they arrive "Por autorizar" (workshop 391).
2. Exchange instead of refund: the return closes and a sale of the new product is created, charging or giving back the difference (422–423).
3. After inspection the Owner chooses: full refund, partial refund (amount entered) or reject (no money, product back to the customer) (404).
4. Each Business sets its return window (Ajustes); per-product exceptions later (405, 406).
5. Past the window the Owner can still authorize, with a recorded reason.
6. Reasons from a fixed Wapsell list (roto, vencido, producto equivocado, no le gustó, otro) plus a comment (415–416).
7. Sales paid with several methods: the person refunding chooses method and amount for each, pre-filled proportionally.
8. Mercado Pago refunds automatic through the connected account once Mercado Pago is live; manual until then (398).
9. Cash refund with the register closed stays blocked until it is opened.
10. A return can be cancelled, with a reason, while "Por autorizar" or "Por recibir" (no stock or money moved yet).
11. The Gestor de stock can receive and inspect returns; money stays with Owner/Admin (amends the role matrix).
12. Each step posts an automatic message in the customer's conversation (400).
13. Shipping cost refunded when the fault is the Business's (by reason) (426).

Implementation note: `EstadoDevolucion` has no CANCELADA/RECHAZADA value and the migration history is broken, so a cancelled or
rejected return is stored as PROCESADA with a `Reembolso` in state RECHAZADO and its reason; the panel shows it as
"Cancelada" / "Rechazada". Delivered in batches: 6, 10, 3, 12 first; then 1, 2; then 4, 5, 7, 8, 11, 13.

Amendment 2026-11-13 (Owner answer "Mis compras (Recommended)"): store orders (`Pedido`) never become sales, and returns
are tied to sales, so rule 1 works from **«Mis compras»** in the store account: the sales made to that customer. Store
orders join once a delivered order becomes a sale (not designed yet).

Implementation status 2026-11-13: rules 1, 2, 3, 4, 5, 6, 10, 11 and 12 delivered (PRs #207-#211). Rule 11 adds the
canonical permission `RETURNS_RECEIVE` (Authorization spec v0.4). Rules 8 and 13 have nothing to act on yet and stay
open: Mercado Pago payments exist only on store orders, which are not returnable (rule 1 amendment), and no sale or
delivery records a shipping cost. Rule 7 (several payment methods) delivered after them (PR #212): the refund is split
by method, pre-filled in proportion to what each paid; cash leaves the register, the rest is returned by hand.

### OR-B4-036 — What Reportes counts as sold — 2026-11-13

**Status:** APPROVED — OWNER RULING. Owner answer (verbatim) to three options: "Todo, neto (Recommended)".

**Context:** the existing `/metrics/*` mixed sources: revenue and top products from counter sales (`Venta`), orders, average
ticket and channels from store orders (`Pedido`), and returns were never subtracted.

**Decision:** on Reportes, «sold» = counter sales not cancelled + store orders paid (an approved payment) or delivered, not
cancelled, by their stored total (already net of discounts). Returns = refunds made or left to make by hand, including the
credit used on exchanges (whose new sale counts as sold). Net = sold − returns. Average ticket, channels, payment methods (exchange
credit aside) and products are computed over that same set. Days are Argentina days; the comparison is the previous period
of the same length. Implemented as `GET /reportes/resumen` (REPORTS_VIEW: Owner, Admin); `/metrics/*` is left unchanged.

### OR-B4-037 — Selling in the conversation — 2026-11-14

**Status:** APPROVED — OWNER RULING. The Owner asked to add, to messaging, sharing the catalogue, loading the customer's
cart from the chat, photos and files, quick replies and automatic order notices (not WhatsApp nor notifications outside
the panel), and chose the recommended option of each question:

1. Photos and files: a new Docker volume on the server (like the legajo documents; not backed up until a backup exists);
   up to 10 MB; images and PDF.
2. Loading the customer's cart from the chat: Owner, Admin and Vendedor (SALES_CREATE). The customer confirms from the
   store, or the team uses «Crear pedido».
3. Order notices: every change (received, confirmed — with the pay link when online payments are on —, in preparation,
   ready, on the way, delivered, cancelled with reason, payment approved).
4. Quick replies: one list per Business; Owner and Admin edit it, everyone uses it.

A product shared in the chat is a message plus an `Attachment` with media type `application/vnd.wapsell.product+json`
(product id, name and price at the time); no schema change. Products have no image field, so the card shows name and price.

**Open conflict (decision owner: Owner):** OR-B4-031 says the Owner receives the customer's first store message "and can add
teammates", but that conversation is DIRECT and the messaging contract (P2, invariant I-2) refuses a third participant in a
DIRECT conversation. Today the team can only work a customer together in a conversation started as a group (from Clientes or
Mensajes). Options: open store chats as groups; or convert a DIRECT customer chat into a group when a teammate is added (needs
amending I-2); or keep it as is.

### OR-B4-038 — Wapsell platform administration, first stage — 2026-11-16

**Status:** APPROVED — OWNER RULING. Owner answers (verbatim) to three questions:

| Question | Owner answer |
|---|---|
| What does this first stage include? | "Solo ver (Recomendado)" |
| What can a platform administrator see of each Business? | "Solo agregados (Recomendado)" |
| Who is enabled in production? | "Solo mi cuenta (Recomendado)" |

**Decision:** within OR-B4-020, the platform area is read-only: overview, list of Businesses (search, pages) and the
detail of one Business, with `PLATFORM_BUSINESSES_VIEW` only. Per Business: name, store, dates, Owner name and email,
contact details, team size and roles, counts (products, customers, orders, conversations, returns), sold in the last
30 days (OR-B4-036 definition) and last activity; never its customers' personal data. Opening a Business's detail is
written to that Business's audit log (`PLATFORM_VIEW`). Access: only the emails in `PLATFORM_ADMIN_EMAILS` (empty list =
nobody); in production, only the Owner's account.

Still open, each needing its own decision: suspend/reactivate a Business (`PLATFORM_BUSINESSES_MANAGE`; `Empresa` has
no status field), time-boxed support access (`PLATFORM_SUPPORT_ACCESS`), subscriptions/plans, and the Security spec's
rules for who holds platform permissions and with which MFA.

### OR-B4-039 — Creating Businesses from the platform — 2026-11-16

**Status:** APPROVED — OWNER RULING. Owner answers (verbatim): next platform feature "Crear negocios (Recomendado)"; how the new
Owner sets the password "Mail de bienvenida (Recomendado)".

**Decision:** platform administrators (`PLATFORM_BUSINESSES_MANAGE`, same `PLATFORM_ADMIN_EMAILS` allowlist) create a Business
with its Owner: Business, cash register, Owner account (dossier approved, no password), membership and link — the same code
as the `business:create` script. Strict: an existing store address, name or Owner email creates nothing. The Owner gets a
welcome email with a single-use link to create the password, valid 7 days; the link is also shown once to the platform
administrator to pass on if the email does not arrive. Recorded in the new Business's audit log (`PLATFORM_CREATE`). The
store address is not editable afterwards. Still open: suspend/reactivate, support access, plans, MFA.

### OR-B4-040 — Platform insights: health, activity, feature use, platform audit — 2026-11-16

**Status:** APPROVED — OWNER RULING. Owner request (verbatim): "comenza a agregar toda alas vistas necesarias para la gestión
inteligente de wapseel"; views chosen: "Actividad y crecimiento,Uso de funciones,Auditoría de la plataforma,Salud de negocios".

**Decision:** four read-only platform views inside the OR-B4-038 boundary (`PLATFORM_BUSINESSES_VIEW`, `PLATFORM_ADMIN_EMAILS`
only; aggregates, never the Businesses' customers' data):

- **Health** (`GET /platform-admin/health`): per Business, alerts with severity and what to do — urgent: no active Owner, or
  the Owner never created a password (no password and no Google); attention: no sales, orders or messages in 14 days (only
  for Businesses older than 7 days), no active products, dossiers waiting for approval, returns stuck more than 2 days;
  suggestion: Mercado Pago not connected. Most urgent first.
- **Activity** (`GET /platform-admin/activity?months=6|12`, max 24): per month in Argentina time, new Businesses, active
  Businesses (with a sale, order or message), sold (counter sales not cancelled + orders delivered or paid and not
  cancelled, the OR-B4-036 definition), counter sales, orders and messages.
- **Feature use** (`GET /platform-admin/adoption`): how many Businesses (and %) used counter sales, orders, messages and
  returns in the last 30 days, and have online payments, quick replies and store contact data configured.
- **Platform audit** (`GET /platform-admin/audit`): the `PLATFORM_*` audit entries (views and creations) with Business and
  who, newest first. Viewing these four pages is not itself audited (they show no single Business's detail).

Thresholds (14 days, 7 days, 2 days) are product defaults, adjustable without a new decision. Still open: suspend/
reactivate, support access, plans, MFA, and acting on alerts from the platform (e.g. resending the Owner's link).

### OR-B4-041 — Business audit trail — 2026-11-16

**Status:** APPROVED — OWNER RULING. Owner answers (verbatim): first stage "Pantalla + precios, caja y equipo (Recomendado)";
who sees the whole Business "Solo el Owner"; retention "5 años (Recomendado)"; download "CSV desde el principio (Recomendado)".

**Decision:**

- **Who sees:** the Owner sees the whole Business's trail (`AUDIT_VIEW_ALL` leaves the Admin's matrix). The Admin, Vendedor
  and Gestor de stock see only their own entries (`AUDIT_VIEW_OWN`). Authorization spec v0.5.
- **Screen** (`GET /auditoria`, `/auditoria/:id`): newest first, filters by dates (Argentina), person (Owner only) and topic
  (sales, orders, returns, products and prices, cash, team, business settings, sign-ins, Wapsell); detail with what changed
  field by field. Secrets (passwords, hashes, tokens, keys) are never shown, to anyone.
- **What is recorded from now on**, in the same transaction as the change: product created, price changed, edited,
  (de)activated; cash opened, manual movement, count (expected, counted, difference), difference authorized, closed; team
  invitation, joined, suspended, reactivated, dossier approved. One catalog of action names; older entries keep their names
  and are read through the same catalog.
- **Download:** CSV of the filtered trail (max 5,000 rows, Excel in Spanish), Owner only; each download is itself recorded
  (`AUDITORIA_EXPORTADA`).
- **Immutable and kept 5 years:** the app never edits or deletes entries; the dormant cleanup routine now keeps 5 years and is
  still not scheduled.

Still open: recording stock adjustments, discounts, Mercado Pago connect/disconnect and failed sign-ins; alerts on the trail.

### OR-B4-042 — Creating Businesses closed until MFA; production backups — 2026-11-16

**Status:** APPROVED — OWNER RULING. Context: general audit `13-AUDIT/38-AUDITORIA-GENERAL-DOCS-SPEC-GAP-2026-11-16.md`.
Owner answers (verbatim): MFA vs second Business "Bloquear altas hasta MFA (Recomendado)"; backups "Arreglar ya (Recomendado)".

**Decision:**

- **Creating Businesses is closed until MFA exists**, as OR-B4-009 requires ("before incorporating a second Business").
  `POST /platform-admin/businesses` answers 423 with the reason; `GET /platform-admin/businesses/creation-status` tells the
  platform screen, which shows the reason instead of the form; the `business:create` script refuses in production when another
  Business exists. When MFA ships (#163) the check becomes "the requesting administrator has MFA active". OR-B4-039 stays
  approved; it is paused, not revoked.
- **Production backups:** every 6 hours, the database (`pg_dump` custom format, checked with `pg_restore --list`) and the chat
  and dossier volumes; kept 7 days on the server; restore tested on 2026-11-16 into a temporary database (same counts). Still
  open: an off-site copy.

### OR-B4-043 — General SPEC v0.6, TO-BE by domain, fiscal after the MVP — 2026-11-16

**Status:** APPROVED — OWNER RULING (direction; the v0.6 text itself needs the Owner's approval). Owner answers (verbatim):
"v0.6 + TO-BE por dominio (Recomendado)"; fiscal "Después del MVP (Recomendado)".

**Decision:** the General SPEC v0.6 incorporates OR-B4-024 … OR-B4-043 and replaces §21 with the gap table verified on
2026-11-16, adding no new rule of its own. The TO-BE is reorganised into one document per domain (15), without duplicates.
Electronic invoicing (AFIP/ARCA) stays out of the MVP: a TO-BE domain marked OPEN, to decide with the Business's accountant.

**Superseded in part — 2026-12-14:** the Owner decided that electronic invoicing enters the MVP, in a new Billing & Fiscal Documents domain (ADR-015 in `06-SPECIFICATIONS/00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`; SPEC-BIL-001). The rest of OR-B4-043 stays in force.

### OR-B4-044 — Second factor (MFA) with an authenticator app — 2026-11-16

**Status:** APPROVED — OWNER RULING. Owner answers (verbatim): "Si dale i.plementalo" to the proposal (authenticator app,
mandatory at sign-in for Owner/Admin, recovery codes); schema change "Sí, autorizo (Recomendado)"; remember device
"Sí, 30 días (Recomendado)".

**Decision (implements OR-B3-014 / OR-B4-009, closes #163):**

- **Method:** time-based codes from an authenticator app (TOTP, RFC 6238: Google Authenticator, Microsoft Authenticator,
  Authy). No SMS.
- **Who:** mandatory for an Owner or Admin of any Business and for Wapsell platform administrators; optional for Vendedor
  and Gestor de stock (they turn it on and off from Mi perfil). Mandatory = the API refuses any session of that account
  that did not pass the second factor, whatever issued it (password, invitation, business switch, Google, older tokens).
- **Enrolment:** at the next sign-in after the password (a 10-minute ticket that only allows the second step): scan a QR,
  type a code, get 10 single-use recovery codes shown once.
- **Every sign-in:** password + code (or a recovery code). «Remember this device» skips the code for 30 days in that
  browser; resetting or re-enrolling the factor invalidates every remembered device.
- **Protection:** the secret is encrypted (`MFA_SECRET_KEY`, AES-256-GCM); recovery codes stored as hashes; a code is
  never accepted twice; 5 wrong codes lock it for 15 minutes.
- **Lost phone:** the Owner resets the factor of someone in their Business (never another Owner, never themselves);
  an Owner who lost phone and codes is helped by Wapsell from the server.
- **Audit (OR-B4-041):** activation, deactivation, reset, use of a recovery code, new recovery codes and lockouts.
- **Platform:** creating Businesses is open to a Wapsell administrator whose account has MFA active (lifts the pause of
  OR-B4-042); the `business:create` script keeps refusing a second Business in production.
- **Schema:** new table `MfaFactor` (additive; applied by the deploy's non-destructive `prisma db push`).

**Amendment — 2026-12-23 (testing pause):** Owner request (verbatim): "Quiero que en modo de pruebas dejar de poner doble
factor despues lo dejamos opcional". While the date in `MFA_PAUSED_UNTIL` is ahead (at most 45 days), sign-in does not ask
any staff account for the second factor, Wapsell platform administrators included. Factors already enrolled are kept and
cannot be turned off meanwhile where they are mandatory. The pause ends by itself; without the variable nothing changes.
Making the second factor optional after the tests is a separate change, still to be specified (for whom).

**Proposed refinement — 2026-12-29 (pending: approved only if the Owner merges the PR):** D-PLT-01 A made the platform
require a session that passed the second factor, but during the pause sign-in never asked for it, so no administrator
could open the platform. Proposal: during the pause, a Wapsell platform administrator whose factor is already active is
asked for the code at sign-in (or a remembered device); one without a factor signs in as before and turns it on from
«Mi cuenta», which opens the platform in that session. Business accounts keep the pause unchanged.

### OR-B4-045 — Public sign-up of a new Business — 2026-11-17

**Status:** APPROVED — OWNER RULING. Owner request (verbatim): "Quiero que el view register sea similar al login, y que tena la
posibilidad de registrarse con autenticacion de tercero al menos con google en un principio, como estaba en el frontend anterior";
answer to what «Crear cuenta» creates: "Alta de negocio (Recomendado)". Amends OR-B4-039 (only Wapsell created Businesses).

**Decision:**

- Anyone can register **a new Business** and becomes its Owner. Nobody joins an existing Business this way: staff accounts still
  come from the Owner's invitation (RF-17; the Google auto-signup into a Business stays disabled since `fecb387`).
- **With email:** business name, name and email — no password on the form. A welcome email with a single-use link (7 days)
  proves the address and lets the Owner create the password.
- **With Google:** a Google sign-in with no account comes back to «Crear cuenta» with a 30-minute signed ticket (verified email,
  name, Google id); the person only names the Business; the account is linked to Google.
- In both cases the Owner enrols MFA at the first sign-in (OR-B4-044); the sign-up is recorded in the new Business's audit trail
  (`NEGOCIO_REGISTRADO`); repeated email or business name is refused; the store address is derived and made unique.
- Abuse limit: 20 sign-ups per hour platform-wide (sign-ups reach the API through the web server, so there is no visitor IP).
  Still open: per-visitor limits / CAPTCHA, terms acceptance checkbox, plans or billing for self-registered Businesses.

### OR-B4-061 — Sign-in with Facebook for buyers and creators — 2026-12-23

**Status:** APPROVED — OWNER RULING. Owner request (verbatim): "ahora lo que quiero es agregar autenticacion de terceros de
facbook (o instagram) y traerme todos los datos absolutamente todos los que pueda de la integracion, (ejemplo la foto , datos
personales, y todos los posibles )". The options and their limits were explained; answer: "si, arrancá con Facebook y conectar
Instagram para los creadores".

**Decision:**

- **«Continuar con Facebook»** opens the universal buyer account (the one creators also use). It is never a staff sign-in: a
  business keeps signing in with Google or its email.
- **Data taken:** name, email and photo, the same as with Google. Birthday and city stay out until there is a concrete use for
  them; posts, photos and likes are out. Facebook's token is used once, to read the profile, and is not stored.
- **Facebook's email proves nothing** (Meta does not say whether it was confirmed). The first time, a 6-digit code goes to that
  email, or to the one the person types when Facebook gives none; whoever reads the inbox gets the account, new or existing.
  After that the Facebook id (`Comprador.facebookId`) signs in directly. The code lasts 30 minutes and takes 5 tries; at most
  10 codes a day per email and per Facebook account. Nothing is stored before the code is confirmed.
- **Photo:** a copy, only when the account has none.
- **Deletion:** `/cuenta/eliminar`, the page Meta asks for, deletes the account with its Facebook id and its photo file.
- **Visibility:** the button shows only with `FACEBOOK_LOGIN_ENABLED=1`, once Meta approves the app. Before that
  `/registro/facebook` works by its address for whoever has a role in the Meta app. Without the keys nothing changes.
- **«Conectar mi Instagram»**, in the creator's showcase (SSD-CRE-001 v0.3; D-CRE-05 becomes B for Instagram): user name, name,
  photo, biography, web, account type and the numbers of followers, following and posts. Only professional accounts, and only to
  read (`instagram_business_basic`): Wapsell does not read posts or messages and cannot publish.
  - It replaces the Instagram the creator typed, is marked as Instagram's own numbers and is read again every day. The other
    networks stay «declared».
  - Its token is stored encrypted, never leaves the API and is renewed before it ends. One Instagram belongs to one person.
  - Disconnecting it, removing Wapsell in Instagram, asking Meta to delete the data or deleting the account deletes everything
    Instagram gave, the photo file included.
  - The button shows only with `INSTAGRAM_CONNECT_ENABLED=1`, once Meta approves the app. Before that `/cuenta/red/instagram`
    works by its address for whoever has a role in it.

### OR-B4-062 — The customer app opens with products, not with stores — 2026-12-23

**Status:** APPROVED — OWNER RULING. Owner request (verbatim): "Me gustaría cambiar eso de elegir en una tienda para comprar,
quiero que sea más práctico , como entrar a wapsell ( intuitivamente sería la tienda donde los owner públicas los productos
ofertas y demás )". The proposal was to open with the products of every business together and to keep one «Tu carrito», grouped
by business and paid to each one; answer: "Si". This entry covers the first part; the cart is a change of its own.

**Decision:**

- **Inicio (`/explorar`) shows the products of every store right away**, to anyone, signed in or not. Nobody has to choose a store
  first. Each product says whose it is and opens in that store, which is still the one that sells it, sets its price and gets paid.
- **Order («variado»):** the stores take turns, so none fills the screen, and a different one starts each day. Inside a store, the
  featured products go first, then what sells more, then the newest. What has a photo goes before what has none. No store pays or
  asks to be first.
- **Zone:** with a zone chosen by hand, the stores within 15 km go first; the others stay below. The zone is kept in a cookie of
  the phone, so the page already comes in that order. Wapsell keeps no record of it and no GPS is used.
- **Categories:** the names each store gives to its own, joined when they are the same word («Bebidas» = «BEBIDAS»). There is no
  common list of categories yet; two different names stay apart.
- **Offers** are a tap away and get a row of their own only when they are at most half of what is on sale, so the same products
  are not shown twice. What the person buys often and «Para vos» stay, for who is signed in.
- **Stores** come in a row among the products and keep their tab, with the rubros. Old links to Inicio by rubro go there.
- **«Ver más»** adds 24 products at a time, up to 240; from there on, the search or a category is the way.
- Only what a store publishes and has in stock is shown, with the price that store charges: the rules of OR-B4-046 and OR-B4-051
  do not change, and a store that chose not to appear does not appear.

### OR-B4-063 — One «Tu carrito» for every store, paid to each one — 2026-12-23

**Status:** APPROVED — OWNER RULING. Second part of the request quoted in OR-B4-062: the proposal the Owner answered "Si" to keeps
one «Tu carrito», grouped by business and paid to each one. It closes D-CHK-02 (SSD-CHK-001) with its option A.

**Decision:**

- **«Tu carrito» (`/carrito`) has everything the person picked, grouped by store**, at today's price. Each store has its subtotal and
  its own «Ir a pagar»: it charges and delivers its part, as before (OR-B4-055). No payment joins several stores.
- **«+» on the product cards** (Inicio, search, favourites and what the person buys often) adds one without opening the store. The
  bar shows how many products the cart has.
- **Nobody needs an account to fill it.** A visitor's cart lives in the phone; paying is what asks for the account, and afterwards the
  person goes on to pay, also when they come in with Google, Facebook or the link of the email.
- **What a business gets to know does not change.** A cart is saved with a store only when the buyer already is its customer. In any
  other store the lines stay in the phone, and that business gets the person's name and email when they go to pay; the page says so.
- **A store where the buyer already is a customer opens with their session**, without asking again. For the same reason «Cerrar
  sesión» in a store closes the Wapsell session too.
- **Nothing leaves the cart by itself.** What is no longer on sale or has no stock stays and says so, and that store is paid once it is
  taken out. When less is left than what was asked, the quantity comes down and says so. A store that cannot charge online says why
  and offers its chat.
- **Quantities:** the ones the person sees on a cart screen are the ones saved. A «+» tapped without seeing the cart adds to what the
  account already had. With two phones, the last one to change the cart wins.
- **An account of one store only** (OR-B4-030) keeps its cart in that store, and «Tu carrito» links to it.
- No schema change: there still is one cart per customer and store (OR-B4-029).

---

## Phase 3 Owner decision closure — Payments, Cash & Accounts Receivable — 2026-12-03

**Status:** OWNER SELECTIONS RECORDED — TECHNICAL CONTRACT PENDING  
**Authority:** [Phase 3 Owner Decisions v0.2](../07-DESIGN/CONTRACTS/DOMAIN/06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md)  
**Technical translation:** [Payments, Cash & AR Technical Contract v0.1](../07-DESIGN/CONTRACTS/DOMAIN/06-PAYMENTS-CASH-AR-TECHNICAL-CONTRACT-v0.1.md)

The Owner explicitly selected all 15 functional options. The detailed selection, constraints and evidence are maintained in the linked Owner Decisions package. Canonical summary:

| ID | Owner selection | Binding direction |
|---|---|---|
| P3-01 | A | Keep Pago and Payment separate with a durable common identity |
| P3-02 | A | One canonical route/service for manual Sale collections |
| P3-03 | B | Mercado Pago default; Stripe selectively enabled for eligible Businesses outside LatAm |
| P3-04 | A | Public provider callbacks with signature, anti-replay and idempotency |
| P3-05 | A | MVP methods: cash, bank transfer and Mercado Pago |
| P3-06 | A | Method-specific evidence is required before approval |
| P3-07 | A | Only explicitly designated credit Sales create Debt |
| P3-08 | D | No credit limit in MVP; explicit due date and manual authorization |
| P3-09 | A | Explicit Debt selection and allocation amounts |
| P3-10 | A | Reject any amount that cannot be fully allocated; no implicit customer credit |
| P3-11 | A | Only physical cash changes the physical Cash drawer |
| P3-12 | C | Debt-detail and independent collection flows share one Payment identity |
| P3-13 | B | Separate audited compensating adjustment; closed Cash shifts remain immutable |
| P3-14 | B | Independent Refund records linked to original collections |
| P3-15 | A | Read-only historical diagnostic before any correction or migration |

**Authority boundary:** these selections close the functional option-selection step only. The technical contract remains DRAFT until its exit criteria and open technical decisions are reviewed. No schema/API/migration, permission cutover, provider activation, financial-data correction or production behavior is authorized by this register entry. P3-15 authorizes read-only diagnostic design only; any data repair or migration requires separate explicit authorization.


## Payments, Cash & AR technical decision closure — 2026-12-03

**Status:** 12 technical option selections recorded — consolidated contract remains DRAFT.  
**Authority:** [Payments, Cash & AR Technical Contract v0.2](../07-DESIGN/CONTRACTS/DOMAIN/06-PAYMENTS-CASH-AR-TECHNICAL-CONTRACT-v0.1.md)  
**Functional authority:** [Phase 3 Owner Decisions v0.2](../07-DESIGN/CONTRACTS/DOMAIN/06-ERP-PHASE3-OWNER-DECISIONS-v0.1.md)

The Owner explicitly selected option A for TECH-01 through TECH-12, without additional observations:

| ID | Selection | Recorded direction |
|---|---|---|
| TECH-01 | A | One Pago to multiple Payment provider attempts; one successful winner; stable Pago identity across retries; respect Order-to-Sale conversion boundary. |
| TECH-02 | A | Business legal country in master data determines region/provider eligibility. |
| TECH-03 | A | Durable webhook inbox, official signature verification, anti-replay, idempotency, retries and quarantine. |
| TECH-04 | A | Authorized manual verification against home banking or bank statement before transfer approval. |
| TECH-05 | A | One Debt per explicitly authorized credit Sale, financed amount and single due date; no installments in MVP. |
| TECH-06 | A | Debt amount reservation for asynchronous collection; release only after reliable terminal provider outcome. |
| TECH-07 | A | Immutable application ledger with compensating reversal records. |
| TECH-08 | A | Independent financial Refund per original Pago, optionally linked to provider Payment and return workflow. |
| TECH-09 | A | Second-person approval for every closed-shift adjustment; no self-approval; closed shifts immutable. |
| TECH-10 | A | Explicit typed source relations with database foreign keys and exactly-one-origin integrity. |
| TECH-11 | A | Backward-compatible API extension; version only for incompatible changes. |
| TECH-12 | A | Integral read-only diagnostic across all financial domains, grouped by Business and period, with classifications and coverage metrics. |

**Authority boundary:** these selections close the 12 technical option choices, but do not approve the complete technical contract, Prisma schema, migrations, API implementation, permission changes, provider activation, production diagnostic execution or financial-data repair. Remaining provider-specific, security, retention, threshold, timeout, schema and API parameters are enumerated in §15.2 of contract v0.2 and must be specified/reviewed before implementation. No financial data may be modified under this decision closure.


---

## 14. Process Platform — Owner decisions and authorization boundary (2026-12-13)

**Status:** PARTIALLY RECONCILED — documentary addendum.  
**Baseline used by source artifacts:** `669ee89c` (2026-12-12), not the later `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969` baseline used by this documentation branch.  
**Sources:**
- D1 amendment: `03-DECISIONS/55-PROCESS-PLATFORM-D1-ENMIENDA-SCHEMA-2026-12-13.md`
- D2 engine specification: `06-SPECIFICATIONS/DRAFTS/01-PROCESS-PLATFORM-D2-SPEC-MOTOR-BPMN-v0.1.md`
- D3 controls and E2E approval plan: `06-SPECIFICATIONS/DRAFTS/02-PROCESS-PLATFORM-D3-CONTROLES-APROBACION-E2E-v0.1.md`
- F1 process map: `04-ASIS/15-PROCESS-PLATFORM-F1-MAPA-DE-PROCESOS-2026-12-13.md`
- Production baseline evidence: `13-AUDIT/PROCESS-PLATFORM-LINEA-BASE-PRODUCCION-2026-12-13.md`

### 14.1 Keep the three documents and their authority separate

| Artifact | Documentary status | What is approved / decided | What is not approved by the artifact |
|---|---|---|---|
| **D1 — modernization-plan amendment** | `PROPUESTA — pendiente de aprobación del Owner` | The source records a separate Owner direction on 2026-12-13 to use `businessId` consistently as the target tenant-column name, including gradual replacement of `empresaId`. This is a naming/target direction only. | The amendment E-1/E-2 to permit Process Platform schema changes and changes to existing tables remains pending approval. No blanket authorization for schema, migration, code, data correction or deployment follows from the naming direction. |
| **D2 — BPMN runtime specification** | `BORRADOR PARA APROBAR` | A technical proposal for a runtime engine, with a first shadow-mode use case around PR-01 and later incremental processes. | No engine code, runtime schema, migrations, contracts or production activation are authorized by D2 itself. |
| **D3 — process controls / E2E plan** | Incorporated in main through PR #472; decision content recorded as Owner-selected on 2026-12-13 | The eight entries in §8 are recorded below with their individual scope and limitations. | D3 explicitly says it does not authorize code, migrations or production changes; each implementation step requires a separate PR and approval. |
| **F1 — process map** | `BORRADOR PARA REVISAR` | A source-based process inventory and proposed correction sequence. | It is not an approved TO-BE, technical contract or implementation authorization. |

**Important distinction:** a decision embedded in a draft may have authority only for the exact Owner-selected point it records. It does not elevate the whole draft to APPROVED.

### 14.2 D3 Owner selections — 2026-12-13

D3 §8 contains **eight** numbered entries, although the introductory line of D3 currently says “las seis decisiones”. The count mismatch is a documentation defect. Do not silently delete or renumber entries; reconcile the header with the eight rows in a controlled revision.

| D3 §8 item | Owner-selected direction | Canonical status / limit |
|---|---|---|
| 1 — Level 3 thresholds | Minimum 14 days in SHADOW; every path exercised at least once (test order accepted); 10 real cases or 30 days; zero pending incidents; one pilot Business. Volume-based review remains a proposal. | **OWNER-SELECTED** as recorded in D3. The volume-based rule is not approved. |
| 2 — Version signature | Only the Owner signs a process version. | **OWNER-SELECTED**. Technical signature mechanism remains open. |
| 3 — `ProcessCheckRun` | Yes; a new table in D1 category A, delivered through its own migration PR. | **OWNER-SELECTED in principle**. The table and migration remain subject to D1/schema authorization, technical design, tests and a separate PR. |
| 4 — Production baseline | Yes to the read-only baseline procedure in D3 §7.1. | **OWNER-SELECTED**. The production baseline artifact records an execution by the Owner on 2026-12-13; this register does not independently validate the server or its output. |
| 5 — Violation while process is ON | A `VIOLACION` automatically returns that Business/process to `SHADOW` and notifies. | **OWNER-SELECTED**. Notification mechanism and safe transition implementation remain technical design. |
| 6 — Accounts Receivable / current account | Yes; use current account. INV-5 and INV-6 enter with its design. | **OWNER-SELECTED direction**. Detailed AR lifecycle, invariants and technical contract remain separate work; do not infer the missing rules. |
| 7 — Tenant-column rename vs. engine | The rename to `businessId` precedes the engine (D3 says step 4 before step 5). D3's interpretation that phases 0–4 across all domains must finish first, while phases 5 and 6 may run in parallel, is explicitly marked “a confirmar”. | **PARTIALLY RESOLVED**. The ordering principle is recorded; exact phase boundary and parallelism require confirmation. |
| 8 — Six historical delivered Orders without Sale | Accept these six as historical; INV-1 should monitor new Orders only. | **OWNER-SELECTED historical treatment**. The exclusion must be reflected in the checker and verified; the decision alone does not prove code implementation. |

No new `OR-B4` or `D-` IDs are invented for these entries. D3's numbered items remain referenced as `D3 §8 item 1…8` until the Owner-approved ID convention and exact verbatim source are reconciled.

### 14.3 Process Platform decisions still open

1. **D1 amendment approval:** E-1/E-2 remain proposed in the D1 artifact. The fact that schema migrations or PRs may already exist does not retroactively prove approval of the amendment. Reconcile the migration/PR history and Owner authorization separately.
2. **D2 approval:** the runtime engine specification remains draft. No Process Platform runtime should be treated as authorized solely because the BPMN editor and `DevProceso` / `DevProcesoVersion` design-time models exist.
3. **D3 header defect:** “six decisions” conflicts with eight entries in §8.
4. **D3 item 7:** exact interpretation of “rename before engine” (phases 0–4 vs. phases 5–6) remains to be confirmed.
5. **ProcessCheckRun:** D3 approves the concept, not a migration or implementation. It needs a requirement, schema contract, tenant/RLS policy, grants, invariants, tests and task-local approval.
6. **INV-5 / INV-6:** the current-account decision is not a substitute for their detailed definitions and acceptance criteria.
7. **Historical Order exception:** code/CLI behavior must be reconciled with the Owner's accepted historical exception; evidence of the decision is not evidence that the checker implements it.

### 14.4 Baseline and evidence caveats

- D1, D2 and F1 cite baseline `669ee89c`, which is behind the current documentation baseline. Their code references and claims must be revalidated against the current SHA before implementation.
- D3 reports eight Owner selections and states that each implementation step requires a separate PR and approval.
- The production baseline report is an artifact of a read-only run attributed to the Owner. It is not a substitute for a fresh execution or a code-level verification.
- The Process Platform design-time editor and models are not a runtime BPMN engine.
- The Decision Register records authority and open decisions; it does not certify code, CI, deployment or production state.

### 14.5 Relationship to existing authority

- ISS-08 / OR-B2-023 remains the approved documentary precedence.
- OR-B4-001 remains the authorization for incremental implementation against the approved General SPEC v0.5 through reviewed, tested PRs and required CI gates, within its scope.
- OR-B4-005 keeps specialized specifications subordinate and subject to reconciliation; the General SPEC prevails where an applicable specialized draft conflicts with it.
- OR-B4-001 does not approve D1, D2 or every Process Platform change. The explicit limitations in D1, D2 and D3 remain applicable until the relevant Owner approval is recorded.
- Destructive data changes, legacy cutovers and production deployments remain subject to their specific approval gates.

**Next required governance action:** obtain an explicit Owner ruling on D1 E-1/E-2 and D2, or record a formal decision to defer them. Until then, keep Process Platform runtime implementation blocked at those gates.

## 15. Sales (Ventas) — Owner decisions D-SAL-01..14 (2026-12-15)

**Status:** OWNER-DECIDED 2026-12-15. The Owner approved all the recommended options of `SPEC-SAL-001` (SSD v0.3) §37.2 and authorized incremental implementation, each step in its own PR.
**Source:** `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SPEC-SAL-001_Sales_v0.1.md` §37.2.

| ID | Decision | Option |
|---|---|---|
| D-SAL-01 | Rename the file to `SSD-SAL-001_…` when the document is approved | B |
| D-SAL-02 | A sale can be voided only on the same business day, with `SALES_CANCEL` and a reason; afterwards, a return | A |
| D-SAL-03 | Sale number assigned by a DB trigger (like `Pedido_numerar`) plus UNIQUE `(businessId, numero)` | A |
| D-SAL-04 | Sale and payments in one transaction (`POST /ventas` with `pagos[]`, additive contract) | A |
| D-SAL-05 | Unpaid balance only for identified customers with current account, within their credit limit; final consumer pays in full. Detail closes with the Accounts Receivable SSD | A |
| D-SAL-06 | Manual discount with new permission `SALES_ADJUST` and a % cap per business | B |
| D-SAL-07 | Order-originated sale recognized at delivery and created by a Sales command (resolves CON-015 of the SPEC-pack conflict register) | A |
| D-SAL-08 | While Billing does not exist, sales are marked «sin comprobante» and issued in batch later; Billing stays on the roadmap | B |
| D-SAL-09 | Return status on the sale is derived, not stored | A |
| D-SAL-10 | Remove the `mayorista` counter channel; wholesale price comes from the customer | A |
| D-SAL-11 | Process Intelligence: backfill from tables now, outbox events when D2 `ProcessOutbox` exists | C |
| D-SAL-12 | Sale idempotency key unique per business `(businessId, idempotencyKey)` | A |
| D-SAL-13 | UI events (sale started/abandoned) captured aggregated, without personal data | A |
| D-SAL-14 | Indicators on processes only, never a ranking of people (same as D-CASH-20) | A |

Limits: each decision is implemented and verified in its own PR; schema changes go through new migrations. A decision does not prove implementation.

## 16. The customer app before Google Play — Owner decisions (2026-12-23)

**Status:** APPROVED — OWNER RULING, both entries. The proposal was sent with a picture of the stores, today and with real data only,
and asked: "¿Hago «Reportar» y «Bloquear» así, y saco de las tiendas los puntajes, opiniones y tiempos de entrega inventados?".
Answer (verbatim): "Si acepto la propuesta segui".

### OR-B4-064 — A store shows only real data — 2026-12-23

It replaces D06 of the customer app (2026-12-10), which showed ratings, reviews, delivery times and ways of delivering that did not
exist yet as samples marked «Muestra».

- **Stars and number of opinions** are the ones its customers left on delivered orders, the same in the list and inside the store.
  A store nobody rated shows none.
- **«Envío a domicilio» and «Retiro»** are the ones the store set (OR-B4-054).
- **No delivery time** is shown until a real one exists.
- **«Frecuentes»**, in Tiendas, is now called «Las más pedidas», which is what it already listed.
- The number of opinions is public, as it already was inside the store. Orders and units sold stay hidden.

### OR-B4-065 — «Reportar» and «Bloquear» — 2026-12-23

Google Play asks for both, as separate buttons, of any app where people publish or write to each other, and for terms that say what
is not allowed.

- **Reportar:** a button in the store, the product, the chat and the creator's profile. The person picks a reason. It reaches
  Wapsell by email and in a new screen of the platform administration, where Wapsell suspends or dismisses. Who was reported is not
  told who did it.
- **Bloquear:** the store can no longer write to that person, and its products stop appearing to them. If they have an order in
  progress, its notices keep arriving. The store is not told, and the person can undo it from their account.
  What the store wrote while blocked never reaches them, not even afterwards; they cannot write to it or buy from it until they undo it.
- **Terms:** offensive content, harassment and pretending to be someone else are not allowed.
- Each part ships in its own change; this entry does not prove implementation.

## 17. The Android apps — Owner decisions (2026-12-24)

### OR-B4-066 — Two apps on Google Play, with these package names — 2026-12-24

**Status:** APPROVED — OWNER RULING. Asked whether the package names were right, being permanent. Answer (verbatim): "si me parece bien".

- **«Wapsell»** is `com.wapsell.app`: buyers, and creators in «Modo creador».
- **«Wapsell Negocios»** is `com.wapsell.negocios`: the owner and the team of a business.
- Both show the live site full screen (Trusted Web Activity, `apps/android`), so a change in the site reaches them without a new version.
- The signing key is the Owner's. It is kept by the Owner and in the `google-play` environment of GitHub, never in the repository.
- Google Play first, iOS afterwards. This entry does not prove publication.

### OR-B4-067 — A business reports and blocks a person — 2026-12-24

**Status:** APPROVED — OWNER RULING. Asked: "¿Hago «Reportar» y «Bloquear» clientes en «Wapsell Negocios» de esa manera?". Answer
(verbatim): "si, hacé Reportar y Bloquear clientes en Wapsell Negocios".

What was approved, as it was put to the Owner:

- Two buttons in the chat, «Reportar» and «Bloquear», the same way as in the buyer's app (OR-B4-065).
- The report reaches Wapsell.
- A blocked customer can no longer write to that business and is not notified. Their orders in progress go on as normal.

How it is built (engineering choices within that ruling):

- It covers whoever the business writes to from outside its team: customers and creators.
- Whoever attends the chat, or the Owner or an Admin, can block and unblock. The audit trail keeps who did it.
- The team cannot write to a blocked person either, until it unblocks them.
- A blocked person who opens the chat sees that they cannot write there for now, never that they were blocked.
- From the console Wapsell can suspend a reported customer: they cannot write to any store, and can still buy.
- This entry does not prove implementation.

### OR-B4-068 — Authorization stage 5: retire the legacy permission code, keep its tables — 2026-12-29

**Status:** APPROVED — OWNER RULING (the separate decision that Authorization spec §5.3 stage 5 and OR-B4-001 ask for).
Asked: "Etapa 5 del #161: retirar el sistema viejo de permisos, que desde el 11/11 ya no decide nada. ¿Hasta dónde lo
retiro?". Answer: "Solo el código (Recomendado)", whose stated consequence was: "Saco el modo shadow, la lógica vieja de los
dos guards y los @RequirePermission/@Authorize. Las tablas viejas quedan en la base sin usarse y no hay migración. Se pierde
la vuelta atrás por variable: si algo sale mal, se vuelve a la imagen anterior."

What it means (engineering choices within that ruling):

- The role matrix (`@CanonicalPermission` → `authorization-engine.ts`) is the only authorization decider.
  `AUTHZ_ENGINE_MODE` no longer exists; rollback is the previous image (`05a-AUTHORIZATION-CUTOVER-PLAN.md` §5).
- `UsuarioPermiso`, `Permiso`, `RoleTemplate`, `RoleGrant`, `CapabilityGrant` and their peers stay in the schema, unread by
  any guard. Dropping them needs its own decision and migration.
- Not part of it: the Business role rows of OR-B4-060 (`RolNegocio`), which keep their shadow comparison.
- This entry does not prove implementation.

### OR-B4-069 — Logos drawn with AI, by plan — 2026-12-29

**Status:** APPROVED — OWNER RULING. Request (verbatim): "ahi podemos agregar (segun la suscripcion) creacion de logo con IA".
Asked whether to build it with the AI Wapsell already has, with 3 requests a month in Negocio, 10 in Cadena, 30 in Franquicia and
"a convenir" in Holding. Answer (verbatim): "listo, ya mergee el 800, hacé el logo con IA".

What it means (engineering choices within that ruling):

- In «Tu marca» the Owner says what the business sells and picks a style; the AI draws up to four simple logos; one is chosen.
- The AI answers shapes only. Wapsell puts the background, the store's colors and the name. The name is never sent to the AI.
- The chosen logo is saved as any uploaded logo. Nothing else is kept.
- A request counts when it brings at least one logo, by calendar month in Argentina, apart from the photo readings (D-ALTA-07).
  «A convenir» is a plan without a fixed number, as the other limits of Holding.
- It does not need «Sugerencias con IA» (D-ALTA-08) turned on: that switch covers photos of the business. Here only the text the
  Owner types is sent, when they press the button, and the screen says so.
- It uses its own model (`AI_LOGO_MODEL`, by default `claude-opus-5-6`): a logo is asked for a few times a month and drawing needs
  more than reading a photo.
- This entry does not prove implementation.

### OR-B4-070 — The cover of Inicio drawn with AI — 2026-12-29

**Status:** APPROVED — OWNER RULING. Request (verbatim): "listo, ya mergee el 818, pero me gustaria generarcon con IA la Portada, y
que esta sea utilizada para el inicio".

What it means (engineering choices within that ruling):

- It works as the logos of OR-B4-069: the AI draws shapes, Wapsell puts the store's colors and writes the name in the middle.
- The chosen cover is saved as any uploaded cover and opens the panel's Inicio. The public store still does not show it.
- A cover uses one of the plan's monthly requests, shared with the logos, so the cost per plan does not change.
- This entry does not prove implementation.

### OR-B4-071 — A color of one's own, more logo shapes and «Mejorar con IA» — 2026-12-29

**Status:** APPROVED — OWNER RULING. Request (verbatim, first part): "quiero mejorar en la parte de la marca, la gama de colores del
logo elegir el token, o de tal forma se pueda elegir #RRVVAA en cuanto a la gama de rojo verde y azul, o lo que vos recomiendes, y
ademas mejorar las opciones de la parte fija, en cuanto a la forma y los distintos formas que puede usar el logo, y ademas de las
posiilidad de elegir una parte fija y mejorarla con IA".

What it means (engineering choices within that ruling):

- The palettes stay as the recommendation. The Owner can also mix a color: with the color box, as #RRVVAA, or by red, green and blue.
- A color nobody could read is darkened, keeping its hue, to WCAG AA. The screen says so. This replaces the closed list of
  2026-12-01 without losing its reason: no store ends up unreadable.
- The logo can follow the store's color or have its own.
- The logo Wapsell draws has nine shapes, three fills and three kinds of letter.
- «Mejorar con IA» keeps the shape and the fill the Owner chose and adds a drawing. It uses the same monthly requests (OR-B4-069).
- The second part of the request, styles for the product publications, is a separate delivery.

### OR-B4-072 — The style of the product publications — 2026-12-29

**Status:** APPROVED — OWNER RULING. Request (verbatim, second part of OR-B4-071): "quiero que se genera estilos para las publicaciones de
los productos, en cuando al fondo, atributos, descripciones, y demas, esto tiene que ser coherente con la tienda, es decir que pueda
tener un margen de customizacion, pero que siempre cumpla con la estructura base de la tienda, ejemplo, color de fondo (tiene que haber
recomendaciones y soplo dejar que retoque y que quede bien la publicacion, ejemplo opacidad, colores (tener cuidado aca de no ser oscuro
o que quede feo) , iluminaccion, efecto sobras, efecto 3d, si en los cambios de atributos tiene que cumplir ciertas reglas de estetica)".

What it means (engineering choices within that ruling):

- One style for the whole store, chosen by the Owner (`BRAND_MANAGE`), so every product looks part of it. A style per product is not
  included.
- Seven recommended styles, painted with the store's colors. Touch-ups: photo, background, its color and intensity, light, shadow and 3D.
- Rules nobody can break: the background is always light, whatever the color and the intensity; shadows are a soft gray; a 3D effect
  always has a shadow; the card, the price and the buttons do not change.
- The attributes of a product become public only when the Owner chooses to show them. Until then the API does not send them.
- A store that chooses nothing looks as before. The explorer, with products of many stores, keeps its own look.
- Stored in `Empresa.configuracion.marca.publicacion`; no migration.
- This entry does not prove implementation.

### OR-B4-073 — The second factor is optional for Businesses — 2026-12-30

**Status:** APPROVED — OWNER RULING. Question: "¿Querés que lo haga opcional para los negocios y lo deje obligatorio solo para la
administración de Wapsell?". Answer (verbatim): "si, hacelo opcional para los negocios". It closes what the testing pause left open
("despues lo dejamos opcional", amendment of OR-B4-044).

**Supersedes:** OR-B3-014 and OR-B4-009 in what they require of a Business's Owner and Admin, the «Who» of OR-B4-044, and the enrolment
at the first sign-in of OR-B4-045.

- No role of a Business (Owner, Admin, Vendedor, Gestor de stock) must have a second factor. Each person turns it on or off from «Mi
  cuenta»; turning it off needs a current code.
- Whoever turned it on is asked for it at every sign-in, as before (code, recovery code or remembered device).
- It stays mandatory for the Wapsell platform administrators (`PLATFORM_ADMIN_EMAILS`), who cannot turn it off. The platform keeps
  refusing any session that did not pass it, and creating Businesses from the platform still needs it.
- A Business registered with Google opens its panel at once: Google verified the identity.
- The testing pause (`MFA_PAUSED_UNTIL`) ends by itself on its date. From then on, an Owner who still has a factor on is asked for it
  until they turn it off.
- Accepted risk: a Business account without a second factor is protected by its password (sign-in limit per account, D-IAM-01) or by
  its Google account. The panel recommends turning it on to whoever handles the till or the payments.
- No schema change. This entry does not prove implementation.

### OR-B4-074 — The Wapsell plans are charged every month with Mercado Pago — 2026-12-30

Merged as OR-B4-072 (PR #827); renumbered because the publication styles had already taken OR-B4-072.

**Status:** APPROVED — OWNER RULING. Request (verbatim): "quiero que configures las suscripciones con mercado pago o pasarela de
pagos para visa, mastercard, naranja x, go coutas y banco cordoba". Answers to the four questions asked the same day:

| Asked | Answer |
|---|---|
| ¿Quién paga la suscripción? | "Negocios a Wapsell (Recomendado)" |
| GoCuotas no hace cobro mensual automático. ¿Cómo lo usamos? | "Pagar varios meses (Recomendado)" |
| Si el débito mensual falla y no se paga, ¿qué le pasa al negocio? | "7 días, después pausa (Recomendado)" |
| ¿Tenés una cuenta de Mercado Pago de Wapsell para recibir los cobros? | "Sí, la tengo" |

What was approved, as it was put to the Owner:

- Each business pays its plan (D-PLT-03 prices) to Wapsell every month, debited from its card by Mercado Pago.
- GoCuotas is for paying 3 or 12 months at once, in 4 debit installments (it has no monthly charge of its own).
- When a debit fails, Mercado Pago retries and the business is warned. After 7 days without paying, the online store and new
  orders pause; the panel and its data stay.

How it is built (engineering choices within that ruling):

- Stage 1 is Mercado Pago: a «preapproval» in Wapsell's own account (not the business's of OR-B4-033). The Owner enters the
  card in Mercado Pago; Wapsell never sees it. The plan applies when the card is authorized.
- Only the Owner sees and pays the plan (`PAYMENTS_CONFIGURE`, where the business's money goes, OR-B4-033). Holding stays «a
  consultar» and is not offered.
- Cards: Visa, Mastercard and Cordobesa (Banco de Córdoba) are on Mercado Pago's list for subscriptions; Naranja X is to be
  confirmed with Mercado Pago. Stage 2 is GoCuotas, which needs Wapsell's GoCuotas merchant account.
- A paused store closes like a suspended one (OR-B4-065), but its customers never learn why: they read that it is not available
  for now. It opens again as soon as a payment is approved.
- Businesses without a subscription are not affected: nothing here makes paying mandatory for the businesses already in
  Wapsell. Who pays, the free days and what a cancelled subscription leaves are decided by OR-B4-075.
- This entry does not prove implementation.

### OR-B4-075 — Only new businesses pay, with the card first and 14 free days — 2026-12-30

**Status:** APPROVED — OWNER RULING. Answers to the questions asked the same day, and the Owner's message:

| Asked | Answer |
|---|---|
| Los negocios que ya existen hoy no tienen débito cargado. ¿Desde cuándo tienen que empezar a pagar el plan? | "Solo los nuevos" |
| Cuando un Owner da de baja el débito, ¿qué pasa con su plan? | "Hasta fin del mes pago (Recomendado)" |
| Un negocio que se registra desde ahora, ¿cuánto tiempo puede usar Wapsell antes de tener que cargar la tarjeta? | "14 días de prueba (Recomendado)" |
| (message) | "A pesar de los 14 días d prueba deben poner la tarjeta de crédito o debio" |
| Un negocio nuevo que todavía no cargó la tarjeta, ¿qué puede hacer? | "Nada hasta cargarla" |
| (message, on a business from before that pays a higher plan and stops; and the ones Wapsell creates) | "1 cual quiere suscripción que no pague se pone en  pausa, los que crear wapsell es opcional o le asigna un plan o lo deja gratis" |

What was approved:

- The businesses that already exist do not pay. Only the businesses that register from now on pay their plan (OR-B4-074).
- A new business enters its credit or debit card first. Until it does, it cannot use the panel, and its store is not open.
- From the card on, 14 days are free; the first monthly debit comes after them.
- A business that ends its debit keeps its plan until the last paid day; then its store pauses as for not paying.
- Any subscription that is not paid pauses the store, whichever the business (also one that existed before).
- When Wapsell's platform administration creates a business, it chooses: free, or a plan the business pays (card first and
  14 free days, like a business that registers itself).

How it is built (engineering choices within that ruling):

- `Empresa.cobroPlanDesde` marks a business that has to pay: set when a business registers itself, or when the platform
  administration creates it with a plan (Holding, «a consultar», cannot be given this way); null for the existing ones and the
  free ones.
- A new business starts paused (`pausadaPorPagoAt`) and the panel sends it to «Tu plan». When Mercado Pago authorizes its card
  the store opens and the 14 days count as paid; the preapproval's first debit is dated at their end.
- The hourly sweep pauses a paying business with no card, or whose cancelled subscription reached its last paid day.
- A business with no `cobroPlanDesde` is never asked for a card; a subscription it takes and leaves unpaid pauses it after the
  grace days. Ending one it paid leaves it free again; its plan stays as it is (not decided otherwise).
- This entry does not prove implementation.

### OR-B4-076 — Gratificaciones of the plan, and plan changes at month end — 2026-12-30

**Status:** APPROVED — OWNER RULING. The Owner's messages and answers the same day (the questions are summarized; the answers
are verbatim):

| Asked | Answer |
|---|---|
| (message, on the scenarios of OR-B4-075) | "A1, si se sube de plan lo hago yo (wapsell)no puede subirse ni bajarse , si lo paso a otro plan sigue sin pagar , b todo perfecto los puntos , cuando wapsell crea es siempre gratis salvo que se le asigna un plan, al momento de asignarle un plan y se obliga a pagar pasa a comportarse como cualquier owner ,quizás en vez de tanto lío podemos hacer una en vez de tanto quilombo , una series de gratificaciones y yo le asignó como wapsell a los que están suscriptora , una gratificación del 100% renovable cad  6 meses ( si no recuerdo de volver a gratificar no pausar ni nada solo comunicarme , se entiende" |
| Which percentages can a gratificación have? | «Cualquier porcentaje» |
| The businesses that exist today: how do they get theirs? | «Automática, 100% por 6 meses (Recomendado)» |
| How is Wapsell told that one ends unrenewed? | «Panel de Wapsell y email (Recomendado)» |
| Can a business choose its plan? (message, replacing "no puede subirse ni bajarse") | "En realidad el negocio tiene que tener la facultad de elegir el plan cambiarlo subirse y bajarse , siempre a mes vencido los cambios" |
| What does the percentage apply to? | «El % vale para el plan que tenga (Recomendado)» |
| When Wapsell removes or lowers one, for a business with no card? | «Aviso y 7 días para la tarjeta (Recomendado)» |
| From when does «a mes vencido» count? | «Desde el día del débito (Recomendado)» |

What was approved:

- Wapsell gives a business a gratificación: any percentage (1 to 100) of the plan it has, for 6 months, renewable. The
  card is debited the plan's price less that share; with 100 % nothing is debited and no card is asked for.
- Every business that existed before OR-B4-075 gets 100 % for 6 months, automatically.
- A business Wapsell creates «Gratis» gets 100 % for 6 months; one created with a plan pays it like any Owner.
- When a gratificación ends and Wapsell did not renew it, nothing pauses and nothing changes for the business: Wapsell is told
  in its panel and by email (also some days before it ends).
- When Wapsell lowers or removes one from a business with no card, the business is told and has 7 days to enter its card;
  then it behaves like any business that pays.
- The business chooses its plan, up or down, whenever it wants; the change applies from the day of its next debit, or the
  1st of next month when it pays nothing.

How it is built (engineering choices within that ruling):

- Table `GratificacionPlan` (business-scoped, RLS): percentage, from, until, reason, when Wapsell was told; one in force per
  business (`finalizadaAt` null). One that passed its date stays in force until Wapsell renews, changes or removes it.
- Renewing with the same percentage adds the months after the current end; another percentage starts today.
- `Empresa.planSiguiente` / `planSiguienteDesde`: the plan the Owner chose and from when; the hourly sweep applies it. The
  Mercado Pago debit is updated at once to the price of the next debit. Holding («a consultar») is arranged with Wapsell.
- When Wapsell changes a business's plan itself, it applies at once; a business that now has to pay and never did gets the
  same 7 days for its card.
- The hourly sweep emails the addresses in `PLATFORM_ADMIN_EMAILS` the gratificaciones ending within 14 days and the ones that
  ended; each is told once of each.
- Only a business that never had a card nor a gratificación is limited to «Tu plan» until it enters one (OR-B4-075).
- This entry does not prove implementation.

### OR-B4-077 — A customer's comment can be reported — 2026-12-30

**Status:** APPROVED — the Owner approved it by merging its pull request (#840) on 2026-12-30. It was OR-B4-076 there; the
number was also taken by the gratificaciones (#841), and this entry was lost when both were joined. The migration
`20270109010000_reportar_opiniones` keeps the old number, because an applied migration is not edited.

It extends OR-B4-065 to the one content written by
people that had no «Reportar»; Google Play asks for it in apps with content written by their users.

- Each comment in a store's «Opiniones» has «Reportar», for a buyer or a customer of that store. A rating without words has
  nothing to report.
- Wapsell suspends it or dismisses the report, as with the rest. Suspending hides only the words: the stars keep counting, so
  a report never improves a store's average.
- Whoever wrote it gets an email with the reason and never learns who reported it. The store's audit trail shows that Wapsell
  did it.
- `ValoracionPedido.suspendidoAt` and `suspensionMotivo`; `Reporte.tipo = 'OPINION'` with `opinionId`.
- This entry does not prove implementation.

### OR-B4-046 and OR-B4-052 — Rulings cited in the code, recorded from it (D-PROC-18) — 2026-12-28

**Status:** RECORDED FROM THE CODE — PENDING OWNER CONFIRMATION. The code cites both rulings, but no document in
`docs/` held their text (SPEC-PROC-001 §11, H-16). D-PROC-18 (approved 2026-12-19, option A) asks to record what the
code implements, for the Owner to confirm. Nothing below is a new decision, and the original wording of each ruling
is not reconstructed: only what the code does today, at `origin/main` `7e08638`.

**OR-B4-046 — products in the store, costs and prices** (as implemented):

- A product is active or not, published in the store or not, and featured or not; a new product stays out of the
  store until it is published, and deactivating or unpublishing takes it out (`apps/api/src/catalog/catalog-flags.ts`,
  `catalog.controller.ts`).
- Many products are published or unpublished at once (`catalog/dto/publish-products.dto.ts`).
- Rule 9: whether a product's lots carry an expiry date (FEFO) or not (FIFO) (`catalog/dto/create-product.dto.ts`).
- Rule 12: up to 5 photos per product, the first one is the store's photo (`catalog/product-photos.service.ts`).
- Stage C1: an entry of goods with a cost (a purchase reception, the opening stock) updates the last cost and the
  average cost, and suggests the price that keeps the markup, to review (`catalog/product-cost.ts`, D10).
- §4.3, stage C2: a bulk price update by category, brand or supplier, under `PRICING_CHANGE` (Owner and Admin)
  (`catalog/bulk-pricing.ts`, `catalog/catalog-prices.controller.ts`).

**OR-B4-052 — suppliers and what they provide** (stage D1, as implemented):

- A supplier keeps its CUIT (11 digits, check digit verified), IVA condition and days to pay
  (`apps/api/src/purchases/cuit.ts`, model `Proveedor`).
- Each supplier has its products: its own code, the box it sells in, minimum and multiple, last cost and when its
  price list is from, and at most one usual supplier per product (model `ProductoProveedor`,
  `purchases/supplier-products.service.ts`).
- A reception records the supplier's last cost and purchase date for each product (`purchases.service.ts`).
- The purchase suggestion lists the products under their minimum stock grouped by usual supplier, respecting box,
  minimum and multiple (`supplier-products.service.ts`).

**Decision needed:** the Owner confirms that these are the rulings, or corrects them. Until then they are evidence
of what the code does, not authority.

## 18. Loading from supplier documents — Owner decisions D-DOC-01..17 (2026-12-28)

**Status:** OWNER-DECIDED 2026-12-28. Asked, on a decision card: "¿Aprobás las decisiones sugeridas del SSD de carga desde
facturas?". The Owner picked "Aprobar todas las sugeridas", whose stated consequence was: "Quedan aprobadas D-DOC-01 a 16 con la
opción sugerida (costo con IVA, remito X genera deuda, sin IA para el QR) y arranco la etapa E0."
**Source:** `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-PROC-DOC-001_Carga_Desde_Documentos_v0.1.md` §37.2.

| ID | Decision | Option |
|---|---|---|
| D-DOC-01 | Rename the file to `SSD-…` when the document is approved, as D-PROC-01 | A |
| D-DOC-02 | Inventory = the business's products (with or without stock); supplier catalog = what each supplier offers; store = what is published. Panel wording follows | A |
| D-DOC-03 | Stored cost follows the business's IVA condition: monotributo or exempt → with IVA and internal taxes; registered taxpayer → net plus internal taxes | A |
| D-DOC-04 | A remito X creates debt at reception (D-PROC-04); a later invoice adjusts it | A |
| D-DOC-05 | ARCA QR read without AI for the header; AI for the lines only with «Sugerencias con IA» enabled | A |
| D-DOC-06 | Matching: supplier code → EAN → base catalog → name suggestion confirmed by a person; confirmed matches are remembered | A |
| D-DOC-07 | Quantity format learned per supplier on the first confirmed load, editable (DOC-V06) | A |
| D-DOC-08 | A shortage does not enter stock, lowers the debt and is recorded on the reception; with an order, it stays pending or closes with shortage (D-PROC-09) | A |
| D-DOC-09 | Without a prior order, the load creates the purchase already issued and receives it in the same step | A |
| D-DOC-10 | A product created from a document is active and unpublished, with supplier code and cost, listed in «Nuevos para revisar» | A |
| D-DOC-11 | Supplier combos are mapped once to their components; stock receives the components | A |
| D-DOC-12 | The photo is kept as a private attachment of the document | A |
| D-DOC-13 | A repeated document is blocked by supplier + type + point of sale + number; the same photo warns | A |
| D-DOC-14 | Order documents (nota de pedido, presupuesto, order image) load as an issued purchase order in stage E3 | A |
| D-DOC-15 | No CAE validation against ARCA for now; a document printed without CAE or without QR is marked unauthorized | A |
| D-DOC-16 | Ask the Owner what handwritten per-product numbers mean before reading them | A |
| D-DOC-17 | An order with more than one document: the invoice fixes the debt (with a reason when it differs from what was received) and replaces the order's delivery notes; a debit note adds its amount; a credit note takes off its amount except what a return already took off; a document that would leave the order in the business's favour is refused until payments on account exist (D-PROC-06) | A |

D-DOC-17 was asked separately the same day, on its own card: "¿Cómo cambia la deuda de una orden al cargar factura o nota de
crédito?". The Owner picked "La factura fija la deuda", whose stated consequence was: "La deuda pasa a ser lo que dice la factura
(con motivo si difiere de lo recibido) y reemplaza al remito. La NC baja la deuda, salvo lo que ya bajó una devolución." Refusing a
saldo in the business's favour is an engineering choice within that ruling, pending payments on account.

Limits: each stage (E0–E3 of the SSD §37.3) is implemented and verified in its own change; schema changes go through new
migrations. D-DOC-05 does not choose an AI provider (that stays with D-ALTA-03 of SSD-CAT-ALTA-001). A decision does not prove
implementation.

### OR-B4-078 — «Consumidor Final» is a sale without a customer, and the visitor's cart stays in the browser — 2026-12-30

**Status:** APPROVED — OWNER RULING (closes #167). The questions are summarized; the answers are verbatim:

| Asked | Answer |
|---|---|
| A counter sale without a customer is already «Consumidor final». Keep that, or create a real «Consumidor Final» customer in each business? | «Dejarlo como está (Recommended)» |
| A visitor without an account keeps the cart in the browser and it moves to the account on sign-in (OR-B4-029). Keep that, or also save it on the server before there is an account? | «Dejarlo en el navegador (Recommended)» |

What was approved:

- The generic Customer «Consumidor Final» of OR-B4-022 is a sale with no customer (`Venta.clienteId` null). There is no
  «Consumidor Final» row in `Cliente`. The rules that already exist stay:
  - such a sale cannot leave a balance (`VENTA_CON_SALDO_REQUIERE_CLIENTE`);
  - its return asks which customer it belongs to (OR-B4-034).
- An online-store order always has the signed-in customer (OR-B4-029, OR-B4-055), so it never needs «Consumidor Final».
- The anonymous Cart of OR-B4-014 / R8-COM-004 is the browser cart: a visitor chooses products without an account, and on
  sign-in or registration they move to the account's server cart (OR-B4-029). No anonymous cart is saved on the server, so
  the business does not see the carts of visitors without an account.
- No schema change and no code change: this records what the code already does (verified on `9809fe0`).

Limits: a server-side anonymous cart, or a real «Consumidor Final» customer, needs a new ruling.

### OR-B4-079 — The global Product is the base catalog, and each business keeps a linked copy — 2026-12-30

**Status:** APPROVED — OWNER RULING (closes #169). The question is summarized; the answer is verbatim:

| Asked | Answer |
|---|---|
| Each business has a copy of the base product, linked to it; what Wapsell changes reaches it as «hay una actualización» and the business decides. Is that the global Product, or should every business point to one shared product? | «Sí, copia vinculada (Recommended)» |

What was approved:

- The global `Product` of R8-COM-003 / OR-B4-011 is the base catalog item (`CatalogoBaseItem`, F1e E1–E5): Wapsell's
  data, with barcode, brand, maker and Wapsell's category, and no price or cost.
- The `BusinessProduct` is the business's `Producto`. When it comes from the base catalog, it is a copy linked by
  `catalogoBaseItemId` and `catalogoBaseVersion`. Its price, cost, stock, name and visibility belong to the business.
- A change Wapsell makes to a base product reaches the business as «hay una actualización», and the business applies it
  or keeps its own (F1e E4). Nothing changes on its own.
- A product that does not come from the base catalog has no global Product. The business can propose it for the base
  catalog, and Wapsell reviews the proposal (F1e E5).
- No schema change and no code change: this records what the code already does (verified on `dc61ca9`).

Limits: every business pointing to one shared product, with Wapsell's changes applied to all at once, needs a new ruling
and a migration.

### OR-B4-054 decision 1 — Repartidor is a Membership Role again, recorded from the code — 2026-11-27

**Status:** RECORDED FROM THE CODE — PENDING OWNER CONFIRMATION. The code and PR #300 (`05d91eb`, 2026-11-30) cite an
Owner decision of 2026-11-27, OR-B4-054 decision 1, amending OR-B2-008 and OR-B4-006, but no document in `docs/` held
its text. Following D-PROC-18 (the precedent of OR-B4-046 and OR-B4-052 above), this records what the code implements,
for the Owner to confirm. The original wording is not reconstructed, and the rest of OR-B4-054 (delivery and pickup,
live orders, tracking, the delivery code) is not recorded here.

As implemented at `origin/main` `dc61ca9`:

- `REPARTIDOR` is a canonical Membership Role (`apps/api/src/authorization/canonical-permissions.ts`, `ROLES`): a team
  member who only carries their own deliveries. The Owner or an Admin invites one from «Equipo»; their panel is
  «Mis entregas».
- Its permissions are `DELIVERIES_OWN` and `AUDIT_VIEW_OWN` only: no catalog, sales, cash, customer list or other
  orders.
- `DELIVERIES_OWN` (carry the orders assigned to oneself: the address, the customer's phone during the delivery, the
  code check and sharing one's location) is also held by Owner, Admin, Vendedor and Gestor de Stock: any team member
  may carry a delivery.
- `COURIER_PAYOUTS` (pay each courier the fees of their deliveries, OR-B4-054 #10) is Owner and Admin only, and
  high-sensitivity.

Effects on the documents: the Authorization SPEC v0.8 adds both permissions and the `REPARTIDOR` column; the General
SPEC v0.6 draft §7 lists the role. OR-B2-008 and OR-B4-006 stay as history; where they say Repartidor is not a
Membership Role, this decision prevails.

### OR-B4-080 — What is left of #161: the old roles leave, the old tables stay, wholesale approval stays with Owner and Admin — 2026-12-30

**Status:** APPROVED — OWNER RULING. The questions are summarized; the answers are verbatim:

| Asked | Answer |
|---|---|
| D-IAM-06 removes ASISTENTE_LOCAL and PROVEEDOR after 2026-12-31, converting whoever has them; the migration runs by itself in production on merge. Prepare it now? | «Preparar el PR ya (Recommended)» — to merge from 2027-01-01 |
| D-IAM-07 dropped the old permission tables after 30 days with 0 differences, but OR-B4-068 removed that comparison, so it cannot be measured; nothing reads them. What to do? | «Dejarlas sin usar (Recommended)» |
| Approving a wholesale customer's dossier is Owner and Admin by role; should it have its own permission? | «Owner y Admin, como hoy (Recommended)» |

What was approved:

- **D-IAM-06 is carried out** by migration `20270112010000_quitar_roles_viejos`, merged only from 2027-01-01. In one transaction
  it converts every row and then removes both values from `RolUsuario`:
  - `ASISTENTE_LOCAL` → `VENDEDOR` (its alias since OR-B4-027: same permissions);
  - a wholesale customer invitation, which used `PROVEEDOR` as a placeholder, gets the new `Invitacion.mayorista` mark and
    no team role;
  - a person or a business role with `PROVEEDOR` (no permission since OR-B4-006) → `VENDEDOR`, removed from the team
    (`INACTIVE` Membership, inactive account or role), so nobody gains a permission.
  Engineering choices within that ruling: a wholesale link no longer activates a team member, nor a team link a wholesale
  customer; a session issued before the change that still carries a removed value resolves as it did.
- **D-IAM-07's condition is void.** `UsuarioPermiso`, `Permiso`, `RoleTemplate`, `RoleGrant`, `CapabilityGrant` and
  their peers stay in the schema, unread (as OR-B4-068 left them). Dropping them needs a new ruling.
- **Wholesale dossier approval** stays with Owner and Admin by role; no dedicated permission. The open item of the
  Authorization SPEC §6 is closed.

Limits: verified on `07b3af2`; the migration and its code are in their own PR. Closes #161.

### OR-B4-081 — Cuenta corriente inside Clientes: pay later, who owes, and prior debts — 2026-12-31

**Status:** APPROVED — OWNER RULING. The three parts were proposed to the Owner without a credit limit; the Owner's answer:
«ahora quiero que crees el modulo de cuenta corriente dentro del modulo (clientes)». The need, in the Owner's words: «gente
que debe de un dia o dos para el otro, esos datos tenemos que tener en cuenta».

What was approved:

- **«Lo paga después» when selling.** It needs a named customer, who may leave part of the money now. A walk-in customer
  still pays in full (D-SAL-05 stays).
- **«Cuenta corriente», a screen inside Clientes:** who owes, how much and since when, with the button to collect.
- **Prior debts:** what people owed before Wapsell is written down without touching the stock or the day's sales.

**No credit limit for now.** This amends D-SAL-05 A («within their credit limit»): any named customer can owe. A limit, if
wanted later, needs its own ruling. It also closes D-CASH-09 and D-PAY-08 (B).

Engineering choices within that ruling:

- No balance is stored (D-ACC-04 A stays): the debt is the confirmed sales with a balance plus the prior debts left.
- A collection takes any amount up to the debt and goes to the oldest debt first. What belongs to a sale is a normal payment
  of that sale (`Pago`); what belongs to a prior debt is a `CobroDeudaAnterior` and, in cash, a `DeudaCobro` cash movement.
- Permissions already in the matrix: see `RECEIVABLES_VIEW`, collect `PAYMENTS_REGISTER` (Owner, Admin, Vendedor), write or
  void a prior debt `RECEIVABLES_MANAGE` (Owner, Admin).
- A prior debt written by mistake is voided with a reason, only while nothing of it was collected.

Limits: a return does not lower what is owed on the sale (BR-ACC-007, as before this ruling). Collections of prior debts are
not in the sales reports nor in «Cobros», since there is no sale behind them.

### OR-B4-082 — Rules for selling on credit: how each customer pays decides how much more they take — 2026-12-31

**Status:** APPROVED — OWNER RULING. The need, in the Owner's words: «identificar los comportamientos de los deudores, financiar
a los que son buenos pagadores». The four rules were proposed as a table; the Owner's answer: «si me parece bien, dame un plan
para hacer el modulo de cuentas corrientes, que este alineado a ssd module y panel-layout, y ejecutalo».

What was approved:

- **Paid 70% or more:** sold on credit, with a limit of about what they usually pay each time.
- **Paid 35% to 70%:** their debt does not grow; to take more, they first pay a part.
- **Paid less than 35%:** they pay at once, and the old debt is agreed in installments.
- **Suspended:** no credit. Whoever owns the business may authorize a sale anyway; it stays in the audit.

This is the ruling OR-B4-081 left for later about a limit, and amends its «No credit limit for now». Built as SSD-CTA-001. The
automatic rules start **off** in every business, as advice only; that and three more details are open as D-CTA-01..04. How a
customer pays is computed from their purchases and payments in that business, never stored nor shared with another business.
No debt from the notebooks is loaded by this ruling.

**Update 2027-01-01:** the Owner confirmed D-CTA-01..04 with option A («Confirmo las 4»): the automatic rules start off, as
advice, until each business turns them on; a customer is judged after 5 counted debts, and an unpaid one counts after 30 days;
installments carry no interest; a suspension is lifted by hand only. The code already worked this way, so nothing changed in it.

### OR-B4-083 — Ingresos y gastos: the money that came in and went out, in one screen — 2027-01-01

**Status:** APPROVED — OWNER RULING. The proposal was shown with its rules; the Owner's answer: «si, acordate que de ahora en mas
las compras y los ingresos deben impacrat en la misma pantalla».

- **Income is money that came in:** sales collected and debts paid. What is sold on credit counts when it is paid. Returns are
  taken off.
- **An expense is money that went out:** payments to suppliers, couriers, expenses from the cash register, and those written by
  hand (rent, services, wages, taxes, goods without an invoice, others).
- **Money the owner takes out of the register** (or puts in) is shown apart: it is not an expense of the business.
- **Nothing is typed twice:** the screen reads what sales, collections, purchases and the register already wrote. A purchase not
  paid yet shows as «Compras sin pagar» and becomes an expense when it is paid.
- **Days kept on paper before Wapsell** count only what the paper says; debts copied from the notebooks are not added again.
- **Only the Owner** sees it and writes expenses, with no new permission, as D-FIN-16 C rules for Finanzas. The first proposal
  included the Admin; the Owner's ruling after seeing both: «si, dejala solo para el dueño y subila a github».

The difference is not called profit: it is one only when every expense is written. New tables `Gasto` and `IngresoAnotado`; they
touch neither the register, the stock nor the sales. This adds tables to Reportes, which D-RPT-06 kept calculated only: the sums
still are, and the tables hold what no other module records. Loading the paper sheets is a separate step, after release.

This is a first step before SSD-FIN-001, which stays as approved. When its phases F1 and F2 are built, the rows of both tables
move to `MovimientoFondos` (D-FIN-02, D-FIN-04) and the tables are retired.

### OR-B4-084 — Branches: several tills, warehouses and one set of books, and the stored roles start to be assigned — 2027-01-01

**Status:** APPROVED — OWNER RULING. The Owner was shown the 14 decisions of SSD-SUC-001 §20, each with a suggested option, and
answered: «sí, apruebo las 14, subí el borrador y empezá con los roles».

What was approved (D-SUC-01..14, option A in all):

- The plan for several branches is **Cadena**; no new plan. Today's business is still one legal company with one CUIT.
- **Several tills**, one or more per point of sale. This amends D-CASH-01 A (one till per business).
- **Several warehouses and transfers** of goods. This moves D-INV-03 from A to B.
- One average cost per product for the whole company. Goods in transit belong to the branch that sent them until received.
- A person is limited by a **profile with a scope**; no scope means every branch. Results stay for the Owner only (D-FIN-16 C).
- One online store; the nearest branch that has everything prepares a delivery; a branch may have its own price.
- Sharing out central expenses is optional and always shown before and after. `BRANCHES_MANAGE` is a new, Owner-only permission.
- Migrations that only add, in a draft PR. Applying them in production needs its own authorization.

**One document (2027-01-02):** two specifications carried the code SSD-SUC-001 and the numbers D-SUC-01..14 with different
questions, and the Owner had approved both. Told so, the Owner asked to leave only one. `SSD-SUC-001_Multisucursal_v0.1.md`
stays; the other is retired, and every decision above is kept there. The D-SUC numbers of this entry are the retired ones: §37.3
of the document maps them.

**Who prepares a delivery (D-SUC-10 A, 2027-01-02).** The two approvals contradicted each other. Asked which one stays, the Owner
answered: «sí, dejá la sucursal que elijo yo y anotalo en el #910». The branch the Owner picks prepares the store's deliveries, and
an order can be reassigned by hand (stage E4). This replaces «the nearest branch that has everything» above.

**Roles first (D-PRO-01 A):** the roles stored per business decide for whoever is given one, starting with Encargado de local,
Cajero and Gerente de compras. The five roles of today keep being decided by the fixed matrix until the shadow comparison
shows no differences for 14 days. D-PRO-02..06 stay open.

OR-B4-060 is cited by the code and the specifications but has no entry of its own in this register. That gap is still open.

### OR-B4-085 — The Android app shows the Wapsell plan and does not sell it — 2027-01-02

**Status:** APPROVED — OWNER RULING. Asked: "¿Saco el botón de pagar de la app del celular y lo dejo solo en la página web?" Answer:
"si, de hecho, quiero que se guarden las facturas de wapsell" (Wapsell's invoices are OR-B4-086).

- Inside «Wapsell Negocios» for Android the Wapsell plan (OR-B4-074..076) is not chosen, changed nor paid, and no price, card nor
  Mercado Pago is mentioned to do it: Google Play wants what an app sells inside it charged through Google. The web stays the same.
- The app still shows the plan in force, what is paid, and «Dar de baja el débito».

How it is built (engineering choices within that ruling):

- The app is known by its cookie (`__wapsell_app`) and by not being a browser tab: the app and Chrome share their cookies on the
  phone, and paying from the phone's browser has to stay possible.
- It is what the screens show, not a permission: the API accepts the same requests as before.

### OR-B4-086 — Wapsell's invoices for the plan are kept and the Owner downloads them — 2027-01-02

**Status:** APPROVED — OWNER RULING. Request (verbatim): "quiero que se guarden las facturas de wapsell". Two ways were offered:
upload by hand the PDF made in ARCA, or have Wapsell issue it by itself. Asked whether to start with the first; answer: "Si empezá".

- Wapsell makes the invoice in ARCA, as always, and uploads its PDF with number, date and amount from the Business's page in the
  platform administration.
- The Owner of that Business sees its invoices in «Tu plan» and downloads them. Nobody else in the team does, nor another Business.
- Issuing them in ARCA automatically (D-PLT-08) stays for later.

How it is built (engineering choices within that ruling):

- `FacturaWapsell`, private files next to the supplier documents, PDF only, up to 10 MB. Uploading and taking one back are written
  to the Business's audit log. One taken back is hidden, not deleted, and its number can be uploaded again.
- An invoice is not matched with its charge (`PagoSuscripcion`), and no notice is sent when it is uploaded.

### OR-B4-087 — Ready-made profiles by area, offered by plan — 2027-01-02

**Status:** APPROVED — OWNER RULING. The Owner was shown D-PRO-02..06 of the profiles proposal (05b §9), each with a suggested
option, and answered: «sí, apruebo las cinco, empezá con los perfiles nuevos».

- **D-PRO-02 C:** how many profiles a business sees depends on its plan.
- **D-PRO-03 A:** a person may hold more than one profile, and their permissions add up. Not built yet: it needs new tables.
- **D-PRO-04 A:** risky combinations (05b §5) warn and ask for a reason; they are not forbidden. Comes with D-PRO-03.
- **D-PRO-05 A:** no new permissions for now.
- **D-PRO-06 A:** limiting a profile to a branch comes with branches (SSD-SUC-001).

The same day the Owner asked «No hay más perfiles o roles que se podrían hacer ?», was shown six more that today's permissions allow,
and answered: «sí, sumá los seis perfiles al mismo borrador». They are Responsable de cobranzas, Encargado de devoluciones,
Coordinador de entregas, Responsable de inventario, Responsable de creadores and Contador externo.

How the first one is built, 21 profiles that only use today's permissions:

- **Cadena, Franquicia and Holding** offer them; Negocio keeps the 8 templates. They were first published for Franquicia and
  Holding only, and no business had those plans. The Owner then ruled: «sí, abrí los 21 perfiles también al plan Cadena».
  «Roles a medida», designed by Wapsell for one business, stays as the promise of Franquicia.
- If the plan is lowered, whoever has one keeps it; it is not given again.
- They live in code (`role-library.ts`). The business gets the row the first time it gives one, so there is no migration.
- Who may give them follows the rules of any stored role: never one with permissions the giver lacks.

### OR-B4-088 — More than one profile per person — 2027-01-02

**Status:** APPROVED — OWNER RULING, built in a draft PR; the production migration waits for its own authorization. It carries out
D-PRO-03 A and D-PRO-04 A of OR-B4-087. Asked whether to start «varios perfiles por persona en un PR borrador, con el cambio de base
de datos incluido pero sin aplicarlo en producción», the Owner answered: «sí, empezá con varios perfiles por persona en un borrador».

How it is built (engineering choices within that ruling):

- **The main role stays as it is.** A new table, `MembershipPerfil` (owner: Identity & Access), holds the profiles added to it. It
  starts empty, so nobody's access changes. Row-level security and every reference carries the business.
- **The sum is worked out in one place** (`storedPermissionsOf`), which every check already used: main role plus the added profiles in
  force. An added fixed role gives what the approved matrix says, not what its row holds.
- **An end date is optional** and only the Owner gives one; the last day counts whole, Argentine time. Nothing has to run to end it:
  each request looks at the date.
- **Who may add or take one** follows the rules of giving a role: never your own, never more than you hold, and only the Owner for
  whoever manages the team. Owner and Administrador are not combined; making someone Administrador ends their added profiles.
- **Risky combinations (05b §5)** that the sum creates ask for a reason, which goes to the audit log, and only the Owner can decide
  them. Changing the main role of someone with added profiles follows the same rule. Roles given alone ask nothing new: the contract
  of giving a role and of inviting does not change.
- Leaving the team ends the added profiles. Suspending does not.
- Left out: adding profiles in the invitation, and limiting one to a branch (D-PRO-06).
