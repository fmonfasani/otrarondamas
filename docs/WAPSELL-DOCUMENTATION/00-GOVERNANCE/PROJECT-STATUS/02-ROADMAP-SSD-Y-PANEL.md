# Roadmap de actualización de módulos: SSD + marco del panel

**Estado:** DRAFT. Propuesta para el Owner; no aprueba nada.
**Fecha:** 2026-12-18 · **Base medida:** `origin/main` @ `c642037b`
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

## 2. Resultado: especificaciones

### 2.1 Ya pasaron por `ssd-modulo` (🟩)

| Módulo | Documento | Decisiones | Implementación |
|---|---|---|---|
| Caja | SPEC-CASH-001 (+BPMN), 2.326 líneas | Aprobadas 2026-12-15 | En curso (#521…#581). D-CASH-13 espera el outbox D2 |
| Ventas | SPEC-SAL-001 (+BPMN) | Decididas 2026-12-15 | En curso (#537–#560). D-SAL-11 espera D2 |
| Pagos | SPEC-PAY-001 (+BPMN) | D-PAY-01..20 aprobadas 2026-12-17 | En curso. Faltan D-PAY-04, D-PAY-10 (migración de enum) y D-PAY-14 |
| **Compras** | SPEC-PROC-001 (+BPMN) | **22 `D-PROC` PENDIENTES** (§37.2 del SPEC) | No arrancó contra el SSD |
| Red: Perfiles, Colaboraciones | SSD-PRF-001, SSD-COL-001 | Aprobadas 2026-12-17 | PRF en curso; COL sin empezar |

### 2.2 Siguen en el SPEC base v0.1 (🟨): 17 módulos

Todos tienen alrededor de 300 líneas y fecha 2026-12-14. No tienen vistas, reglas `BR-`, decisiones `D-`, BPMN ni Process Intelligence.

| SPEC | Dominio | Se usa en |
|---|---|---|
| ORD-001 | Pedidos | Ambos |
| IAM-001 | Identidad y acceso | Ambos |
| CAT-001 | Catálogo (Mercadería) | Ambos |
| INV-001 | Inventario | Panel |
| MSG-001 | Mensajería | Ambos |
| CUS-001 | Clientes | Panel |
| FUL-001 | Entregas | Ambos |
| ORG-001 | Organización (equipo, legajo) | Panel |
| CHK-001 | Carrito y checkout | App Cliente |
| PI-001 | Process Intelligence | Panel |
| RPT-001 | Reportes | Panel |
| BIL-001 | Facturación y fiscal | Panel |
| PLT-001 | Plataforma (admin) | Plataforma |
| TEN-001 | Negocios (tenancy) | Plataforma |
| INT-001 | Integraciones | Panel |
| BPM-001 | Workflow / BPM | Panel |
| ACC-001 | Contabilidad | Panel |

---

## 3. Resultado: pantallas del panel frente a `panel-layout`

**Leyenda:**
- 🟩 = tiene `PageHeader`, KPIs, filtros y paginación.
- 🟧 = parcial: tiene `PageHeader` y faltan piezas.
- 🟥 = fuera del marco: sin `PageHeader`, con encabezado propio.
- ➖ = no aplica (Inicio, redirecciones, descargas o endpoints de recursos).

**Hallazgo transversal:** **ninguna** pantalla usa un contenedor común de listado + detalle 7/5 (`ws-workspace`). No existe en `panel.css`. La skill ya lo registra como diferencia abierta (§9), junto con el alto del header (64 px contra 68–72 px) y los breakpoints (640/1024/1280 contra 768/1280).

| Módulo (SPEC) | Pantallas | Estado | Detalle |
|---|---|---|---|
| Caja (CASH) | `caja`, `caja_.movimientos`, `.arqueo`, `.cierres`, `.turnos.$id` | 🟧 | `PageHeader` en todas y KPIs en la principal. `FilterBar` solo en Movimientos; sin `Pagination` ni marco 7/5. Es la pantalla de referencia de la lámina. |
| Ventas (SAL) | `ventas`, `ventas_.historial`, `ventas_.$id` | 🟧 | La principal tiene encabezado y KPIs, pero no filtros ni paginación. Historial está bien. **`ventas_.$id` no tiene encabezado.** |
| Devoluciones (TO-BE 09) | `devoluciones`, `_.$id`, `_.nueva` | 🟩 / 🟧 | La lista cumple; el detalle y el alta tienen solo el encabezado. |
| Cobros (PAY) | `cobros`, `_.movimientos`, `_.movimientos_.$id`, `_.reembolsos` | 🟧 | **`cobros` (principal) no tiene `PageHeader`.** Movimientos tiene paginación. |
| **Compras (PROC)** | `compras` (906 líneas) | 🟥 | Sin `PageHeader`, con 5 bloques de KPIs propios. Sin filtros ni paginación. |
| Pedidos (ORD) | `pedidos`, `_.$id`, `_.entregas`, `_.vivo` | 🟩 / 🟧 | La lista y Entregas cumplen. En vivo no tiene filtros. **`pedidos_.$id` tiene 1 color hex suelto.** |
| Pedidos Wapsell (ORD) | `pedidos-wapsell` | 🟥 | Sin encabezado del marco. |
| Entregas (FUL) | `entregas`, `_.posicion` | 🟥 | Sin `handle` ni encabezado. Verificar si es la vista del repartidor y si le aplica el marco. |
| **Mercadería (CAT)** | `mercaderia` (830 líneas) y 11 tabs: actividad, actualizaciones, catálogo base, categorías, importar, ofertas, precios, presentaciones, propuestas, fotos… | 🟥 | **Ninguna usa `PageHeader`.** Es el módulo con más pantallas fuera del marco. |
| **Inventario (INV)** | `inventario`, `_.conteo`, `_.carga-inicial` | 🟥 / 🟧 | La principal no tiene `PageHeader`; Conteo y Carga inicial sí. |
| Clientes (CUS) | `clientes` | 🟩 | `PageHeader`, KPIs, filtros y paginación. |
| Creadores (Red) | `creadores`, `_.favoritos` | 🟩 | Hecha con el marco (#599). |
| Mensajería (MSG) | `mensajes` (2.181 líneas) y 9 endpoints de recursos | 🟥 (¿exenta?) | Diseño propio de chat. **Decisión:** ¿queda fuera de la plantilla, como Inicio? |
| Equipo (ORG) | `equipo` | 🟧 | Encabezado y KPIs, sin filtros ni paginación. |
| Mi legajo (ORG) | `mi-legajo` | 🟥 | — |
| Roles (IAM) | `roles` | 🟥 | — |
| Perfil (IAM) | `perfil` | 🟧 | — |
| Reportes (RPT) | `reportes`, `auditoria`, `auditoria_.$id` | 🟥 | Tienen KPIs, pero no `PageHeader`. Solo el detalle de auditoría lo tiene. |
| Ajustes / Marca (TEN/PLT) | `ajustes`, `marca` | 🟥 | Pantallas de formulario. Decidir qué partes del marco les aplican: probablemente encabezado y tabs, sin KPIs. |
| Inicio | `_index` | ➖ | Exenta por la regla 10. |

**Conteo de pantallas principales:**

| Estado | Cantidad | Cuáles |
|---|---|---|
| 🟩 | 4 | Clientes, Creadores, Pedidos, Devoluciones |
| 🟧 | 6 | Caja, Ventas, Cobros, Equipo, Perfil, Inventario (tabs) |
| 🟥 | 11 | Compras, Mercadería, Inventario, Mensajería, Entregas, Pedidos Wapsell, Mi legajo, Roles, Reportes, Ajustes, Marca |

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

### Ola 1 — Cerrar lo ya especificado (sin escribir SSD nuevos)

| Orden | Módulo | SSD | Panel | Qué falta |
|---|---|---|---|---|
| 1.1 | Red: Creadores | 🟧 (compacto) | 🟩 | PR 4 (pantallas de la App), PR 5 («Contactar» en el panel) y reacciones (#603 + API). Completar vistas, BPMN y PI del SSD. |
| 1.2 | **Compras** | 🟩 | 🟥 | 22 `D-PROC` **aprobadas 2026-12-18**. Implementar según §37.3 del SPEC; normalizar `compras` en paralelo. |
| 1.3 | Pagos | 🟩 | 🟧 | D-PAY-04, D-PAY-10 (migración: consultar) y D-PAY-14. Normalizar `cobros`. |
| 1.4 | Ventas | 🟩 | 🟧 | Normalizar `ventas` (filtros, paginación) y `ventas_.$id`. D-SAL-11 tras D2. |
| 1.5 | Caja | 🟩 | 🟧 | Aplicar el 7/5 de la Ola 0. D-CASH-13 tras D2. |

### Ola 2 — Núcleo operativo (P0/P1, SSD nuevo + mucha deuda de panel)

| Orden | Módulo | SSD | Panel | Notas |
|---|---|---|---|---|
| 2.1 | **Pedidos** (+ Entregas y adenda de captura de la Red) | 🟨 → 🟩 | 🟩/🟧, Pedidos Wapsell y Entregas 🟥 | P0. Absorbe SSD-ORD-SAL-ADENDA-RED-001 y OR-B4-054 (pedidos tipo Uber). |
| 2.2 | **Identidad y acceso** (+ Roles, Perfil) | 🟨 → 🟩 | Roles 🟥, Perfil 🟧 | P0. Absorbe SSD-IAM-002 (falta su PR 4) y OR-B4-060 (roles). |
| 2.3 | **Catálogo / Mercadería** | 🟨 → 🟩 | 🟥 en 12 pantallas | P1. Ya hay decisiones de Mercadería ERP F0/F1 (catálogo base, GTIN, presentaciones) que deben entrar al SSD como AS-IS o decisión aprobada. Es el bloque de normalización más grande: conviene partirlo por tab. |
| 2.4 | **Inventario** | 🟨 → 🟩 | 🟥 / 🟧 | P1. Va junto con Catálogo. Ideas TO-BE: alertas de stock bajo y lotes por vencer. |

### Ola 3 — Relación con el cliente y equipo (P2)

| Orden | Módulo | SSD | Panel | Notas |
|---|---|---|---|---|
| 3.1 | Mensajería | 🟨 → 🟩 | 🟥 (según D-UI-04) | El código es grande y reciente (E1–E6, chat del creador). El SSD documenta sobre todo AS-IS. |
| 3.2 | Clientes | 🟨 → 🟩 | 🟩 | Solo el SSD: el panel ya cumple. |
| 3.3 | Organización (Equipo, Mi legajo) | 🟨 → 🟩 | 🟧 / 🟥 | Alta desde postulación (Trabajo, de la Red). |
| 3.4 | Carrito y checkout | 🟨 → 🟩 | ➖ (App Cliente) | No lleva panel. |
| 3.5 | Process Intelligence | 🟨 → 🟩 | — | Va atado al outbox D2 de Process Platform (decisiones D1/D2/D4 abiertas). |

### Ola 4 — Soporte y plataforma (P3)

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

| Fila | Dice | Debería decir | Evidencia |
|---|---|---|---|
| M17 Compras | Decisiones «A verificar» | **PENDIENTES (22 `D-PROC`)**; implementación NOT_STARTED contra el SSD | Campo «Estado» de SPEC-PROC-001 |
| M14 Creadores | NOT_STARTED | **IN_PROGRESS**: tablas, API, pantallas de la App y el panel, mensajería y chat del creador | PRs #595–#602 mergeados; #603 abierto |

---

## 7. Reglas de trabajo para quien ejecute el roadmap

**Git y entregas**
- Cada PR sale de `origin/main`. No hay PRs apilados: si uno depende de otro sin mergear, se arma localmente y se abre recién cuando la base está en main.
- No se usa «Update branch» de GitHub: main se mergea localmente.
- Commit, push y PR solo con autorización del Owner por etapa. **Merge y deploy los hace el Owner.**

**Base de datos**
- Todo cambio de esquema es una **migración nueva** y se consulta antes. Nada de `db push`.

**Seguridad**
- Multi-negocio: cada consulta, del controlador a Prisma, queda acotada al negocio.
- Las pruebas de integración corren en los modos `shadow` y `enforce`.
- No se debilitan pruebas de seguridad.

**Panel**
- La normalización del layout va en un PR separado de la lógica.
- Se usan los componentes de `PageParts.tsx` y los tokens del DSM, sin hex sueltos.
- No se corre Prettier sobre las rutas del panel que no lo usan.

**Documentos**
- El AS-IS es lo que dicen el código y las pruebas, no un documento.
- AS-IS, TO-BE y decisiones van siempre separados.

---

## 8. Próximo paso sugerido

1. El Owner resuelve **D-UI-01..05** (Ola 0) y las **22 `D-PROC`** (Ola 1.2).
2. Mientras tanto: `/ssd-modulo Pedidos` (Ola 2.1) y `/panel-layout compras` en modo Auditar.
