# Roadmap de actualización de módulos: SSD + marco del panel

**Estado:** DRAFT. Propuesta para el Owner; no aprueba nada.
**Fecha:** 2026-12-18, **remedido el 2026-12-29** · **Base medida:** `origin/main` @ `7fce67a` (la medición anterior, del 2026-12-18, fue sobre `c642037b`)
**Complementa a:** [01-SSD-BACKLOG-ROADMAP.md](01-SSD-BACKLOG-ROADMAP.md) (backlog de 37 módulos). Este documento agrega dos cosas que el backlog no tiene:
1. el estado de cada pantalla del panel frente al marco `panel-layout`;
2. un orden de trabajo donde **cada módulo se especifica y enseguida se programa**.

---

## 1. Qué se midió y cómo

| Eje | Herramienta (skill) | Qué significa «actualizado» |
|---|---|---|
| Especificación | `ssd-modulo` (`.claude/skills/ssd-modulo/`) | El SPEC del dominio tiene el esqueleto SSD: 40 secciones, vistas `XXX-Vnn`, reglas `BR-XXX-nnn`, decisiones `D-XXX-nn`, Process Intelligence, Mermaid y BPMN. Modelo: SPEC-CASH-001. |
| Pantallas del panel | `panel-layout` (`.claude/skills/panel-layout/`) | La ruta `_business.panel.*` sigue el marco v1.1: `PageHeader`, tabs, 4–5 KPIs, `FilterBar`, listado + detalle 7/5, `Pagination` y solo tokens (checklist L1–L16). |

**Método (reproducible):**
- **SPECs:** en `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` se contaron por archivo las líneas, los IDs de vistas, `BR-`, `D-`, las menciones de Process Intelligence y los bloques Mermaid, y se leyó el campo «Estado».
- **Panel:** en `apps/wapsell-remix/app/routes/_business.panel.*.tsx` se buscaron por archivo:
  - `<PageHeader`;
  - `handle.pageHeader`;
  - KPIs;
  - `<FilterBar`;
  - `<Pagination`;
  - `ws-workspace`;
  - colores hex sueltos.

**Límite:** la medición del panel es **estática**, por búsqueda de texto. No verifica L9 (alto de filas), L12 (radios), L13 (responsive) ni L14 (estados de carga, vacío y error). Cada módulo necesita su auditoría completa con `/panel-layout <módulo>` antes de tocarlo.

---

## 2. Resultado: especificaciones (2026-12-29)

**Cambio desde el 2026-12-18:** los 17 SPEC que seguían en el SPEC base v0.1 pasaron por `ssd-modulo` entre el 2026-12-19 y el 2026-12-28 (PRs #614 a #632). Hoy **los 21 SPEC de dominio están 🟩**. El estado de cada decisión y de la implementación sigue en [01-SSD-BACKLOG-ROADMAP.md](01-SSD-BACKLOG-ROADMAP.md); acá solo va el tamaño de cada documento.

### 2.1 SPEC de dominio (todos 🟩)

Columnas: líneas · vistas `XXX-Vnn` distintas · reglas `BR-` distintas · decisiones `D-` distintas · bloques Mermaid · archivos BPMN.

| SPEC | Dominio | Líneas | Vistas | BR | D | Mermaid | BPMN |
|---|---|---|---|---|---|---|---|
| CASH-001 | Caja | 2.326 | 26 | 43 | 32 | 30 | 2 |
| PROC-001 | Compras | 1.616 | 28 | 42 | 29 | 14 | 2 |
| PAY-001 | Pagos | 1.295 | 8 | 33 | 31 | 19 | 2 |
| SAL-001 | Ventas | 1.217 | 11 | 29 | 24 | 16 | 2 |
| ORD-001 | Pedidos | 1.207 | 8 | 26 | 11 | 15 | 2 |
| CAT-001 | Catálogo | 1.164 | 13 | 26 | 11 | 17 | 2 |
| IAM-001 | Identidad y acceso | 1.002 | 9 | 30 | 17 | 15 | 2 |
| MSG-001 | Mensajería | 960 | 4 | 24 | 15 | 16 | 2 |
| FUL-001 | Entregas | 851 | 7 | 22 | 10 | 14 | 2 |
| INV-001 | Inventario | 844 | 5 | 23 | 11 | 15 | 2 |
| CHK-001 | Carrito y checkout | 832 | 5 | 20 | 11 | 15 | 2 |
| CUS-001 | Clientes | 799 | 3 | 16 | 13 | 16 | 2 |
| ORG-001 | Organización | 755 | 2 | 16 | 15 | 15 | 2 |
| PI-001 | Process Intelligence | 727 | 4 | 11 | 14 | 15 | 2 |
| BPM-001 | Workflow / BPM | 721 | 6 | 11 | 13 | 15 | 2 |
| BIL-001 | Facturación | 716 | 4 | 14 | 15 | 15 | 2 |
| RPT-001 | Reportes | 691 | 4 | 13 | 12 | 15 | 2 |
| TEN-001 | Negocios | 657 | 4 | 11 | 11 | 15 | 2 |
| PLT-001 | Plataforma | 636 | 4 | 9 | 11 | 15 | 2 |
| INT-001 | Integraciones | 624 | 4 | 9 | 11 | 15 | 2 |
| ACC-001 | Contabilidad | 617 | 4 | 9 | 16 | 15 | 2 |

Los que tienen menos vistas (ORG 2, CUS 3, y 4 en ACC, BIL, INT, MSG, PI, PLT, RPT y TEN) son los candidatos a ampliar la §27 cuando se trabaje su panel.

### 2.2 SSD de la Red y de iniciativas

Con el esqueleto completo (40 secciones, vistas, reglas y BPMN): ATR, BST, CAT-ALTA, COL, CRE, EXP-RED, INV-QR, JOB, OFF-LOY-RED, PRF, PROC-DOC, RED-000, REP, SCM, SOC y STL. CAT-ALTA, COL, PRF y PROC-DOC tienen 1 archivo BPMN en lugar de 2.

Sin el esqueleto completo:

| Documento | Líneas | Qué es | Estado en el backlog 01 |
|---|---|---|---|
| SSD-IAM-002 Identidad única | 831 | 43 secciones, sin vistas numeradas ni BPMN | ↪ absorbido en SPEC-IAM-001 (propuesto en #635) |
| SSD-IAM-003 Separación por app | 113 | Nota de diseño de 7 secciones (PRs #714, #721, #722, #741, #744, #748) | **No tiene fila** (ver §6) |
| Adenda ORD/SAL RED-001 | 140 | Adenda de 10 secciones | ↪ absorbida (#635) |
| WAP-INV-CV-001 Smart Inventory Vision | 607 | Iniciativa del Owner, 27 secciones | 🟨 M38 |

Partes del producto que existen y no tienen SPEC: Explorar (M41) y Ofertas y Fidelización (M42).

## 3. Resultado: pantallas del panel frente a `panel-layout`

**Leyenda:**
- 🟩 = tiene `PageHeader`, KPIs, filtros y paginación.
- 🟧 = parcial: tiene `PageHeader` y faltan piezas.
- 🟥 = fuera del marco: sin `PageHeader`, con encabezado propio.
- ➖ = no aplica (Inicio, redirecciones, descargas o endpoints de recursos).

**Hallazgo transversal (2026-12-29):**
- El contenedor común listado + detalle 7/5 **ya existe**: `.ws-workspace` en `apps/wapsell-remix/app/styles/panel.css:1436`, con el 7/5 desde 1280 px. Lo usan solo las 7 pantallas de Inventario (#734). No hay todavía un componente `Workspace` en `PageParts.tsx`: la rama `feat/panel-ola0-base` (Ola 0) sigue sin mergear.
- El alto del header sigue en 64 px en celular y tablet (`panel.css:16`) y 72 px desde 1024 px (`panel.css:189`). D-UI-02 no se aplicó. **Actualización 2027-01-02:** D-UI-02 A aplicada (68 px en celular y tablet, 72 px desde 1024 px), en el PR de la Ola 0.
- Los cortes siguen en 640/1024/1280 (D-UI-03 C: se suma 768 solo para apilar el detalle, que tampoco se aplicó). **Actualización 2027-01-02:** D-UI-03 C aplicada: `.ws-workspace` separa 12 px en celular y 16 px desde 768 px; el 7/5 sigue desde 1280 px. El componente `Workspace` de la rama vieja no se suma: las pantallas ya usan la clase directamente.
- Ninguna ruta tiene colores hex sueltos (el de `pedidos_.$id` ya no está).

La tabla usa la misma leyenda que el 2026-12-18. Una pantalla con encabezado armado a mano (clases `ws-page__*` sin `<PageHeader>`) cuenta como sin `PageHeader`, igual que antes, y se aclara en el detalle.

| Módulo (SPEC) | Pantallas | 2026-12-18 | 2026-12-29 | Detalle (2026-12-29) |
|---|---|---|---|---|
| Caja (CASH) | `caja`, `caja_.movimientos`, `.arqueo`, `.cierres`, `.turnos.$id` | 🟧 | 🟧 | `PageHeader` en todas y KPIs en la principal (6, excepción D-UI-07 A). `FilterBar` solo en Movimientos; sin `Pagination`. El 7/5 (`ws-workspace`) llega con el PR de la Ola 1.5. |
| Ventas (SAL) | `ventas`, `ventas_.historial`, `ventas_.$id` | 🟧 | 🟧 | Sin cambios: la principal no tiene filtros ni paginación; Historial tiene paginación. `ventas_.$id` sin `PageHeader`: queda así por D-UI-06 A (el título es parte del comprobante). |
| Devoluciones | `devoluciones`, `_.$id`, `_.nueva` | 🟩 / 🟧 | 🟩 / 🟧 | Sin cambios. |
| Cobros (PAY) | `cobros`, `_.movimientos`, `_.movimientos_.$id`, `_.reembolsos` | 🟧 | 🟧 | Sin cambios: **`cobros` sigue sin `PageHeader`** (encabezado a mano). |
| **Compras (PROC)** | `compras` y 7 tabs: a pagar, comparar, documentos, listas, proveedores, sugerencia, carga de documentos | 🟥 | 🟥 (mejoró) | Ahora tiene tabs como rutas hermanas, `SectionTabs` y `KpiCards` (`components/panel/PurchasesPage.tsx`), pero el encabezado sigue armado a mano, sin `PageHeader`. Sin filtros, paginación ni 7/5. |
| Pedidos (ORD) | `pedidos`, `_.$id`, `_.entregas`, `_.vivo` | 🟩 / 🟧 | 🟩 / 🟧 | La lista y Entregas cumplen; En vivo no tiene filtros. Ya no hay hex suelto en `pedidos_.$id`. |
| Pedidos Wapsell (ORD) | `pedidos-wapsell` | 🟥 | 🟥 | Tiene `SectionTabs`, sin encabezado del marco. |
| Entregas (FUL) | `entregas`, `_.posicion` | 🟥 | ➖ | Es la vista del repartidor (mapa a pantalla completa, `wc-courier`): exenta por D-UI-08 A (2026-12-29). |
| **Mercadería (CAT)** | `mercaderia` y 10 tabs | 🟥 | **🟧** | **#735 a #738:** `PageHeader` en la principal y en actividad, actualizaciones, catálogo base, categorías, importar, ofertas, precios y propuestas; KPIs en la principal. Faltan filtros, paginación y 7/5. `mercaderia_.nuevo` (alta rápida, SSD-CAT-ALTA-001) no usa `PageHeader`. |
| **Inventario (INV)** | `inventario`, `_.conteo`, `_.carga-inicial`, `_.etiquetas` (+ detalle e impresión), `_.sesiones` (+ detalle y diferencias) | 🟥 / 🟧 | **🟩 / 🟧** | **#734:** la principal, Etiquetas y Sesiones tienen `PageHeader`, KPIs, filtros, paginación y `ws-workspace`. Conteo y Carga inicial, solo encabezado. Es el primer módulo con el 7/5. |
| Clientes (CUS) | `clientes` | 🟩 | 🟩 | Sin cambios. |
| Creadores (Red) | `creadores` | 🟩 | 🟩 | Sin cambios. |
| Mensajería (MSG) | `mensajes` y sus endpoints | 🟥 (¿exenta?) | ➖ | Exenta por D-UI-04 A (2026-12-18). |
| Equipo (ORG) | `equipo` | 🟧 | 🟧 | Sin cambios: encabezado y KPIs, sin filtros ni paginación. |
| Mi legajo (ORG) | `mi-legajo` | 🟥 | 🟥 | Encabezado a mano. Por D-UI-05 A lleva encabezado y tabs, sin KPIs. |
| Roles (IAM) | `roles` | 🟥 | 🟥 | Tiene `SectionTabs`, sin encabezado del marco. |
| Perfil (IAM) | `perfil` | 🟧 | 🟧 | Sin cambios (D-UI-05 A: sin KPIs). |
| **Reportes (RPT)** | `reportes`, `auditoria`, `auditoria_.$id` | 🟥 | **🟧** | **#743:** `PageHeader` en las tres; KPIs en Reportes. Sin filtros ni paginación. |
| Ajustes / Marca (TEN/PLT) | `ajustes`, `marca` | 🟥 | 🟥 | Encabezado a mano. Por D-UI-05 A llevan encabezado y tabs, sin KPIs. |
| Inicio | `_index` | ➖ | ➖ | Exenta por la regla 10. |

**Conteo de pantallas principales:**

| Estado | 2026-12-18 | 2026-12-29 | Cuáles (2026-12-29) |
|---|---|---|---|
| 🟩 | 4 | 5 | Clientes, Creadores, Pedidos, Devoluciones, Inventario |
| 🟧 | 6 | 8 | Caja, Ventas, Cobros, Equipo, Perfil, Mercadería, Reportes, tabs de Inventario |
| 🟥 | 11 | 7 | Compras, Entregas, Pedidos Wapsell, Mi legajo, Roles, Ajustes, Marca |
| ➖ | 1 | 2 | Inicio, Mensajería |

---

## 4. Ciclo por módulo («especificar → decidir → programar»)

Cada módulo pasa por estos pasos, en este orden. Un módulo no empieza a programarse contra el TO-BE hasta tener sus decisiones resueltas.

| # | Paso | Cómo | Entregable |
|---|---|---|---|
| 1 | **SSD** | `/ssd-modulo <dominio>`. El AS-IS se verifica en el código y en `schema.prisma`, con ruta y línea. | PR solo de docs. El SPEC queda 🟩 DRAFT con las `D-XXX-nn` pendientes. |
| 2 | **Decisiones** | El Owner elige; por cada `D-` van 3 opciones y una sugerida, explicadas con analogías cotidianas. | Decisiones registradas en el SPEC y en el Decision Register. |
| 3 | **Auditoría del panel** | `/panel-layout <módulo>` en modo **Auditar** (checklist L1–L16 con `archivo:línea`). | Lista de diferencias. |
| 4 | **Normalizar el panel** | `/panel-layout <módulo>` en modo **Normalizar**: solo layout, sin tocar loaders, actions ni reglas. | **Un PR aparte** del de lógica, con capturas en 1280, 1024 y 390 px. |
| 5 | **Implementar el TO-BE** | PRs chicos, uno por decisión o grupo de reglas, con pruebas de integración en shadow y enforce. | PRs; cambios de esquema solo con migración nueva. |
| 6 | **Cerrar** | Actualizar la fila del módulo en `01-SSD-BACKLOG-ROADMAP.md` en el mismo PR. | Backlog al día. |

Los pasos 3 y 4 pueden ir **en paralelo** con el 1 y el 2: normalizar el layout no depende de las reglas de negocio.

---

## 5. Roadmap propuesto (olas)

Criterio de orden:
1. cerrar lo que ya está especificado;
2. P0 y P1 del backlog;
3. dentro de eso, primero los módulos con más pantallas 🟥 que el negocio usa a diario.

### Ola 0 — Base común del panel (antes de normalizar nada)

Un PR chico en `PageParts.tsx` y `panel.css`. **Necesita decisión del Owner**, porque cambia todas las pantallas a la vez:
- **D-UI-01:** el contenedor común listado + detalle 7/5 (`ws-workspace`). Hoy cada módulo arma el suyo.
- **D-UI-02:** el alto del header global, 64 px hoy contra 68–72 px del marco.
- **D-UI-03:** los breakpoints, 640/1024/1280 hoy contra 768/1280 del marco.
- **D-UI-04:** si Mensajería queda exenta de la plantilla, como Inicio.
- **D-UI-05:** qué partes del marco aplican a las pantallas de formulario (Ajustes, Marca, Perfil, Mi legajo).

### Ola 0 — Decisiones (APROBADAS por el Owner el 2026-12-18 con la recomendada; ver Decision Register §17)

> **Estado 2026-12-18:** D-UI-01..03 quedaron **preparadas** en la rama `feat/panel-ola0-base` (`.ws-workspace` + `Workspace`, header 68 px, 768 en el contenedor). El PR #607 se **cerró a pedido del Owner**: la Ola 0 espera a que termine Compras y se reabre desde esa rama. D-UI-04/05 son reglas de la skill `panel-layout`. Corrección del relevamiento: en escritorio el header ya medía 72 px; el gap de 64 px era solo en celular y tablet.

| ID | Pregunta | A | B | C | Recomendación |
|---|---|---|---|---|---|
| D-UI-01 | ¿Contenedor común listado + detalle 7/5? | Una clase `ws-workspace` en `panel.css` y un componente en `PageParts.tsx`; cada módulo lo adopta al normalizarse | Crear la pieza común y pasar **todos** los módulos en un único PR grande | Sin pieza común: cada módulo arma su propia grilla, como hoy | **A** |
| D-UI-02 | ¿Alto del header global? | Subir el token `--panel-toolbar-h` de 64 a 68 px, dentro de la norma | Mantener 64 px y corregir la lámina | 64 px en celular, 68 px en escritorio | **A** |
| D-UI-03 | ¿Cortes por tamaño de pantalla? | Adoptar 768/1280 del marco y quitar 640/1024 | Mantener 640/1024/1280 y corregir la lámina | Mantener los actuales y sumar 768 solo para apilar el detalle debajo de la lista | **C** |
| D-UI-04 | ¿Mensajería sigue la plantilla? | Exenta como Inicio: header y sidebar comunes; adentro, chats a la izquierda y conversación a la derecha | Marco completo: encabezado, tabs, KPIs y filtros | Exenta, pero con encabezado del módulo y tabs (Chats, Destacados, Avisos) | **A** |
| D-UI-05 | ¿Qué llevan las pantallas de formulario (Ajustes, Marca, Perfil, Mi legajo)? | Encabezado del módulo y tabs; formulario en tarjetas de 12 columnas, sin KPIs ni 7/5 | Marco completo, con KPIs inventados si hace falta | Libres, sin marco | **A** |
| D-UI-06 | ¿El detalle de venta (`ventas_.$id`) lleva `PageHeader`? Su título vive dentro del comprobante que se imprime | **Queda como está:** el título sigue dentro del comprobante; la pantalla queda exenta de L2 | Título arriba con `PageHeader`, como las demás pantallas; el comprobante no cambia al imprimir | — | **A — APROBADA por el Owner el 2026-12-29** («A») |
| D-UI-07 | Caja muestra 6 KPIs con «Ventas del turno» (pedida por el Owner el 2026-12-17); el marco pide 4 o 5 | **Dejar las 6:** Caja queda como excepción a L5 | Juntar dos tarjetas (por ejemplo Ingresos y Egresos) para quedar en 5 | — | **A — APROBADA por el Owner el 2026-12-29** («si deja 6») |
| D-UI-08 | ¿Entregas (`entregas`, `entregas_.posicion`) usa el marco del panel? Es la vista del repartidor: mapa a pantalla completa en el celular | **Queda exenta:** conserva su diseño propio (`wc-courier`), como Mensajería | Llevar `PageHeader` y tabs del panel arriba del mapa | — | **A — APROBADA por el Owner el 2026-12-29** («a») |

### Ola 1 — Cerrar lo ya especificado (sin escribir SSD nuevos)

> **Estado 2026-12-29:** 1.1 Creadores ya es 🟩 (SSD-CRE-001 completo) y está en curso. 1.2 Compras: pasos 1 a 3 y la carga desde documentos (SSD-PROC-DOC-001) en curso; el panel mejoró pero sigue 🟥. 1.3, 1.4 y 1.5 sin cambios en el panel.

| Orden | Módulo | SSD | Panel | Qué falta |
|---|---|---|---|---|
| 1.1 | Red: Creadores | 🟧 (compacto) | 🟩 | PR 4 (pantallas de la App), PR 5 («Contactar» en el panel) y reacciones (#603 + API). Completar vistas, BPMN y PI del SSD. |
| 1.2 | **Compras** | 🟩 | 🟥 | 22 `D-PROC` **aprobadas 2026-12-18**. Implementar según §37.3 del SPEC; normalizar `compras` en paralelo. |
| 1.3 | Pagos | 🟩 | 🟧 | D-PAY-04, D-PAY-10 (migración: consultar) y D-PAY-14. Normalizar `cobros`. |
| 1.4 | Ventas | 🟩 | 🟧 | Normalizar `ventas` (filtros, paginación) y `ventas_.$id`. D-SAL-11 tras D2. |
| 1.5 | Caja | 🟩 | 🟧 | Aplicar el 7/5 de la Ola 0. D-CASH-13 tras D2. |

### Ola 2 — Núcleo operativo (P0/P1, SSD nuevo + mucha deuda de panel)

> **Estado 2026-12-29:** los cuatro SSD están 🟩 (#614, #616, #617, #618). Panel: Inventario 🟩 (#734) y Mercadería 🟧 (#735 a #738); Pedidos Wapsell, Entregas y Roles siguen 🟥.

| Orden | Módulo | SSD | Panel | Notas |
|---|---|---|---|---|
| 2.1 | **Pedidos** (+ Entregas y adenda de captura de la Red) | 🟨 → 🟩 | 🟩/🟧, Pedidos Wapsell y Entregas 🟥 | P0. Absorbe SSD-ORD-SAL-ADENDA-RED-001 y OR-B4-054 (pedidos tipo Uber). |
| 2.2 | **Identidad y acceso** (+ Roles, Perfil) | 🟨 → 🟩 | Roles 🟥, Perfil 🟧 | P0. Absorbe SSD-IAM-002 (falta su PR 4) y OR-B4-060 (roles). |
| 2.3 | **Catálogo / Mercadería** | 🟨 → 🟩 | 🟥 en 12 pantallas | P1. Ya hay decisiones de Mercadería ERP F0/F1 (catálogo base, GTIN, presentaciones) que deben entrar al SSD como AS-IS o decisión aprobada. Es el bloque de normalización más grande: conviene partirlo por tab. |
| 2.4 | **Inventario** | 🟨 → 🟩 | 🟥 / 🟧 | P1. Va junto con Catálogo. Ideas TO-BE: alertas de stock bajo y lotes por vencer. |

### Ola 3 — Relación con el cliente y equipo (P2)

> **Estado 2026-12-29:** los cinco SSD están 🟩 (#615, #619 a #623). Mensajería exenta (D-UI-04 A). Panel sin cambios en Equipo y Mi legajo.

| Orden | Módulo | SSD | Panel | Notas |
|---|---|---|---|---|
| 3.1 | Mensajería | 🟨 → 🟩 | 🟥 (según D-UI-04) | El código es grande y reciente (E1–E6, chat del creador). El SSD documenta sobre todo AS-IS. |
| 3.2 | Clientes | 🟨 → 🟩 | 🟩 | Solo el SSD: el panel ya cumple. |
| 3.3 | Organización (Equipo, Mi legajo) | 🟨 → 🟩 | 🟧 / 🟥 | Alta desde postulación (Trabajo, de la Red). |
| 3.4 | Carrito y checkout | 🟨 → 🟩 | ➖ (App Cliente) | No lleva panel. |
| 3.5 | Process Intelligence | 🟨 → 🟩 | — | Va atado al outbox D2 de Process Platform (decisiones D1/D2/D4 abiertas). |

### Ola 4 — Soporte y plataforma (P3)

> **Estado 2026-12-29:** los seis SSD están 🟩 (#624 a #629, #632). Facturación (D-BIL-01..09) y BPM (D-BPM-01..08) tienen decisiones pendientes. Reportes pasó a 🟧 (#743).

| Orden | Módulo | SSD | Panel |
|---|---|---|---|
| 4.1 | Reportes y auditoría | 🟨 → 🟩 | 🟥 |
| 4.2 | Facturación y fiscal (ARCA) | 🟨 → 🟩 | — |
| 4.3 | Negocios y plataforma (Ajustes, Marca, admin) | 🟨 → 🟩 | 🟥 (según D-UI-05) |
| 4.4 | Integraciones | 🟨 → 🟩 | — |
| 4.5 | Workflow / BPM | 🟨 → 🟩 | — |
| 4.6 | Contabilidad | 🟨 → 🟩 | — |

Los módulos de la Red que todavía no tienen documento (Trabajo, Comisiones, Social, Reputación y otros) siguen el orden del backlog y el del plan maestro de la Red. No se repiten acá.

---

## 6. Correcciones al backlog 01 detectadas en esta medición

Las dos correcciones del 2026-12-18 (M17 Compras y M14 Creadores) ya están en el backlog. Nuevas al 2026-12-29:

| Fila | Dice | Debería decir | Evidencia |
|---|---|---|---|
| (falta) | — | Una fila para **SSD-IAM-003 Separación por app**, o una nota en M02 que diga que IAM-003 se sigue ahí | `SSD-IAM-003_Separacion_por_App_v0.1.md`; PRs #714, #721, #722, #741, #744 y #748 |
| M04, M13, M36 | ↪ absorbido (PROPUESTO en #635) | Sin cambios hasta que el Owner confirme #635 | — |

## 7. Reglas de trabajo para quien ejecute el roadmap

**Git y entregas**
- Cada PR sale de `origin/main`. No hay PRs apilados: si uno depende de otro sin mergear, se arma localmente y se abre recién cuando la base está en main.
- No se usa «Update branch» de GitHub: main se mergea localmente.
- Commit, push y PR solo con autorización del Owner por etapa. **Merge y deploy los hace el Owner.**

**Base de datos**
- Todo cambio de esquema es una **migración nueva** y se consulta antes. Nada de `db push`.

**Seguridad**
- Multi-negocio: cada consulta, del controlador a Prisma, queda acotada al negocio.
- Las pruebas de integración corren con el único motor de permisos (el modo `shadow` se retiró el 2026-12-29, OR-B4-068).
- No se debilitan pruebas de seguridad.

**Panel**
- La normalización del layout va en un PR separado de la lógica.
- Se usan los componentes de `PageParts.tsx` y los tokens del DSM, sin hex sueltos.
- No se corre Prettier sobre las rutas del panel que no lo usan.

**Documentos**
- El AS-IS es lo que dicen el código y las pruebas, no un documento.
- AS-IS, TO-BE y decisiones van siempre separados.

---

## 8. Próximo paso sugerido (2026-12-29)

1. **Ola 0:** reabrir `feat/panel-ola0-base` cuando termine Compras, como pidió el Owner. Mientras tanto, cada módulo que se normaliza usa la clase `.ws-workspace` que ya existe.
2. **Ola 1, sin decisiones nuevas:** normalizar Ventas (1.4) y Cobros (1.3): `PageHeader` en `cobros` (`ventas_.$id` queda exenta por D-UI-06 A), y filtros o paginación donde el loader ya los soporta. Un PR de layout por módulo, con auditoría `/panel-layout` antes y después.
3. Compras (1.2) se normaliza cuando paren los PRs de lógica, para no pisarse con ellos.
