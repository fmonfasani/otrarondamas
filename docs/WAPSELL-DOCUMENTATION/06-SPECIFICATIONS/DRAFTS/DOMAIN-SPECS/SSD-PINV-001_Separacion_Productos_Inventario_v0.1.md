# SSD-PINV-001 — Separación de Gestión de Inventario en dos módulos: Productos e Inventario

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, cambios de contratos ni despliegues.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-PINV-001 |
| Versión | 0.3 |
| Estado | **DRAFT**. D-PINV-01 **APROBADA B** por el Owner el 2026-12-31 15:08 UTC («van en producto»): Precios y Ofertas van en la sección Productos. El Owner definió el arqueo de inventario el 2026-12-31 15:11 UTC: un conteo de stock **todos los días, en cada cambio de turno** (§12.4). D-PINV-03 A, D-PINV-04 B y D-PINV-05 B **APROBADAS** por el Owner el 2027-01-02 00:03 UTC («Aprobar las tres»). D-PINV-02, 06..12 **PENDIENTES** (§37.2). Fase 1 implementada en el PR #887. De la fase 3 están implementadas INV-V06 (Actividad) e INV-V07 (Exportar stock); faltan INV-V08, INV-V09 y la fase 2 |
| Fecha | 2026-12-31 |
| Dominio | Navegación del panel sobre dos dominios que ya existen: Catálogo (SSD-CAT-001) e Inventario (SSD-INV-001). No crea un dominio nuevo ni mueve responsabilidades entre dominios |
| Se usa en | **Panel del negocio**: la sección «Gestión de Inventario» pasa a ser dos secciones, «Productos» e «Inventario» |
| Patrón | Skill `ssd-modulo` (40 secciones). Vistas medidas con la skill `panel-layout` v1.2 (checklist L1–L20, decisiones DL-01..13, backlog N-01..20) |
| Precedente | D-PROC-02 (Owner, 2026-12-19; confirmada 2026-12-28, PR #712): Compras salió de «Gestión de Inventario» y es un ítem propio de la barra lateral |
| Depende de | SSD-CAT-001, SSD-INV-001, SSD-INV-QR-001, SSD-CAT-FOTO-001, SSD-CAT-ALTA-001, SSD-SRC-001, PLAN-PLT-USO-002, 05-AUTHORIZATION-SPEC (permisos canónicos) |
| AS-IS verificado | `origin/main` `423404e` (merge de #868), 2026-12-31 |
| BPMN | [`SSD-PINV-001-bpmn/`](SSD-PINV-001-bpmn/) |

Pedido del Owner, en sus palabras:

- 2026-12-31 14:08 UTC: «quiero que analices el modulo gestion de inventario, quiero que analices la posibilidad de separar, todo lo relacionado a productos, esto es, alta, modificacion y baja de productos, etiquetas y QR, Categorias, y fotos, y la gestion de stock quede intrinseco a lo que es inventario, conteo de inventario, arqueo de inventario, ofertas, precios, actividad, importar, exportar, dame un plan».
- 2026-12-31 15:00 UTC: «quiero que me hagas el plan, alineado a los skills de ssd module y el disenio panel-layout».
- 2026-12-31 15:08 UTC, sobre Precios y Ofertas: «van en producto» (D-PINV-01 B).
- 2026-12-31 15:11 UTC, sobre el arqueo: «cada conteo de inventario, deberia haber un arqueo todos los dias que se hacen los cambios de turno».
- 2027-01-02 00:03 UTC, sobre las tres decisiones de la sección Productos (D-PINV-03, 04 y 05 con la opción sugerida): «Aprobar las tres».

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-31 | Primera versión: AS-IS verificado contra el código, propuesta de los dos módulos, vistas medidas con `panel-layout`, plan por fases y decisiones D-PINV-01..12. D-PINV-01 aprobada B (Precios y Ofertas en Productos). Arqueo de inventario por cambio de turno (INV-V09, P-PINV-07, D-PINV-06 y D-PINV-09..12) |
| 0.1.1 | 2027-01-02 | El Owner aprueba D-PINV-03 A (la sección se llama Productos), D-PINV-04 B (Importar de productos queda en Productos; Inventario suma Exportar stock e Importar stock) y D-PINV-05 B (una Actividad por sección). Se quitan las variantes descartadas. Sin cambios de código |
| 0.2 | 2027-01-02 | Fase 1 implementada (PR #887): grupos `productos` e `inventario` en `AppShell.tsx`, pestaña Conteo, eyebrows con la sección (DL-07 A) y registro de uso con los dos módulos. Combos (SSD-CAT-COMBO-001, posterior a la v0.1) queda en Productos, al lado de Ofertas |
| 0.3 | 2027-01-02 | Fase 3, primera parte (pedido del Owner: «Armar el PR»): INV-V06 Actividad de inventario e INV-V07 Exportar stock. Ajustes al diseño por lo que ya trajo SSD-SRC-001 etapa 2: las dos usan el buscador común (`ListSearch`) en lugar de `FilterBar` y `loadAuditPage`; Actividad de Productos deja de mostrar el stock (BR-PINV-007); el límite del archivo queda en 10.000 filas (§17, §33); con una fila por lote el valor es el del lote |

## 2. Resumen ejecutivo

Hoy la sección «Gestión de Inventario» del panel tiene 10 pestañas que responden dos preguntas distintas: **qué vendo y a qué precio** (productos, categorías, fotos, QR, precios, ofertas) y **cuánto tengo y qué pasó con eso** (stock, conteos, inventarios por escaneo). El pedido es partirla en dos secciones.

Analogía: hoy la libreta de precios y la libreta del depósito están abrochadas juntas. La propuesta las separa en dos carpetas, sin reescribir ninguna hoja.

Lo que el análisis del código muestra (verificado en `423404e`):

- **La API ya está partida.** Productos, categorías, presentaciones, precios, fotos, importación, QR y etiquetas viven en `apps/api/src/catalog/`; stock, ajustes, carga inicial, conteo, alertas e inventarios por escaneo en `apps/api/src/inventory/`; ofertas en `apps/api/src/offers/`. Lo único que los junta es el grupo `inventario` del menú (`AppShell.tsx:136-152`).
- **Separar el menú no necesita migración de base.** `Producto` no guarda stock: el stock es la suma de `Lote.cantidad` y cada cambio deja un `MovimientoStock` (SSD-INV-001 §2). La función nueva de arqueo por turno probablemente sí necesita una migración aditiva (D-PINV-10).
- **No hace falta ningún permiso nuevo.** Cada pestaña conserva el permiso canónico que hoy le exige la API.
- **Una función nueva que pidió el Owner: el arqueo de inventario en cada cambio de turno.** Hoy existe el arqueo de caja con saliente y entrante (`ArqueoCaja.usuarioEntranteId`, CASH-P05) y un conteo diario sugerido de 5 productos (`inventory/daily-count.ts`), pero nada cuenta stock en el relevo. Se especifica como INV-V09 (§27.2).
- **Tres huecos que el corte deja a la vista:** Actividad solo muestra el tema de auditoría «Productos y precios», así que los movimientos de stock no se ven en ninguna Actividad; Conteo físico no tiene pestaña; Exportar no tiene pantalla (es un botón que baja el Excel de productos).

El plan tiene cuatro fases (§36): documentos, menú en dos sin mover URLs, URLs que coinciden con el módulo y, por último, las vistas nuevas que pidió el Owner (Arqueo de turno, Actividad de inventario, Exportar stock y, si se aprueba, Importar stock). El Owner ya decidió que **Precios y Ofertas van en Productos** (D-PINV-01 B), que es su dominio, y que el **arqueo de inventario es diario, en cada cambio de turno**. Quedan once decisiones (§37.2). Las que más cambian el plan son **D-PINV-04** (si la importación de productos se muda a Inventario) y **D-PINV-06, 09 a 12** (cómo funciona el arqueo de turno).

## 3. Contexto del negocio

Un comercio chico usa el panel con cuatro perfiles: el Owner, el Administrador, el Gestor de stock y el Vendedor (`canonical-permissions.ts`, `ROLE_PERMISSIONS`). El Gestor de stock pasa el día en el depósito: recibe, cuenta, etiqueta y ajusta. El Vendedor consulta productos, fotos, stock y ofertas para vender. El Owner y el Administrador fijan precios, ofertas y cargan el catálogo.

Con 10 pestañas en una sola sección, cada perfil ve una mezcla. El Gestor que entra a contar pasa por Productos, Categorías y Fotos; el Vendedor que busca una oferta pasa por pestañas de depósito que no puede usar.

El panel ya resolvió un caso igual: Compras era parte de «Gestión de Inventario» y salió a su propia sección (D-PROC-02, PR #712), con redirección de los enlaces viejos.

## 4. Problema y objetivos

### 4.1 Problemas (verificados)

| ID | Problema | Evidencia |
|---|---|---|
| PR-PINV-01 | Una sección mezcla dos responsabilidades y dos prefijos de ruta (`/panel/mercaderia` y `/panel/inventario`) | `AppShell.tsx:136-152` |
| PR-PINV-02 | Actividad muestra solo el tema `precios`; las acciones de tema `stock` (ajustes, carga inicial, conteo, QR, etiquetas, inventarios) no aparecen en ninguna Actividad de la sección | `_business.panel.mercaderia_.actividad.tsx:20` (`extra: { tema: 'precios' }`); `audit-catalog.ts:202-216` |
| PR-PINV-03 | Conteo físico existe pero no tiene pestaña; se llega por un botón de Stock | `_business.panel.inventario.tsx` (enlace a `/panel/inventario/conteo`) |
| PR-PINV-04 | Exportar no es una pantalla: es una descarga del Excel de productos desde Productos. No hay exportación de stock | `_business.panel.mercaderia_.exportar.tsx` (proxy a `/catalogo/importaciones/exportar`) |
| PR-PINV-05 | La importación crea y edita productos y precios; no trae cantidades de stock, solo dos parámetros del producto (`stock_minimo`, `controla_vencimiento`) | `catalog/import/product-import.ts:11-30` |
| PR-PINV-06 | Los eyebrows de la sección siguen tres criterios: el nombre del negocio, «MERCADERÍA» escrito en mayúsculas y «Gestión de Inventario» | `panel-layout/conformidad.md` filas de la sección; `mercaderia_.actividad.tsx:30`, `mercaderia_.fotos.tsx:183` |
| PR-PINV-07 | La nota DL-13 de `panel-layout` dice que «Fotos» no tiene pantalla, pero en `main` ya la tiene (FOTO-V01) | `_business.panel.mercaderia_.fotos.tsx:154` (`export default`) |

### 4.2 Objetivos

| ID | Objetivo | Cómo se mide |
|---|---|---|
| O-PINV-01 | Cada pestaña pertenece a una sola sección, y cada sección responde una pregunta | Revisión de `allGroups` contra §12 |
| O-PINV-02 | Ningún rol ve una pestaña que la API le rechazaría | `tests/nav-roles.test.ts` por rol |
| O-PINV-03 | Ningún enlace guardado se rompe | Toda URL vieja responde 301 a la nueva con la misma query |
| O-PINV-04 | Los movimientos de stock se pueden consultar desde Inventario | INV-V06 lista acciones de tema `stock` |
| O-PINV-05 | Todas las vistas de las dos secciones cumplen el checklist L1–L20 o tienen la diferencia registrada en `normalizaciones.md` | Matriz de §27.4 |

## 5. Alcance funcional y exclusiones

**Dentro del alcance:**

- El menú del panel: partir el grupo `inventario` de `allGroups` en dos grupos (`productos` e `inventario`), con sus pestañas y roles.
- Las rutas del panel: mover las que quedan con el prefijo del otro módulo y dejar redirección 301 (fase 2, D-PINV-02).
- Los textos de encabezado (eyebrow, título, descripción) de las vistas afectadas, según `panel-layout` §6.1.
- El registro de uso (`platform-admin/usage/feature-registry.ts`), que agrupa las pantallas por módulo y por ruta.
- Vistas nuevas de Inventario: Actividad de inventario (INV-V06), Exportar stock (INV-V07), Importar stock (INV-V08, PROPUESTO con D-PINV-04 B) y **Arqueo de turno (INV-V09)**.
- El proceso nuevo de arqueo de stock en cada cambio de turno (P-PINV-07), a nivel de diseño, con sus decisiones abiertas. Su implementación necesita antes extender SSD-INV-001 y, si se elige D-PINV-12 A, la especificación de autorización.
- Los tests que fijan el menú y las rutas.

**Fuera del alcance:**

- Mover endpoints o servicios entre `catalog/`, `inventory/` y `offers/`.
- Cambiar el modelo de datos, los permisos canónicos o la matriz de roles.
- Cambiar reglas de negocio de productos, precios, ofertas o stock. Esas reglas siguen en SSD-CAT-001, SSD-INV-001 y SSD-INV-QR-001.
- Resolver las decisiones globales de layout (DL-01..12). Este documento las cita; no las resuelve.
- El editor de Productos (`.ws-catalog`) y el alta rápida (`mercaderia/nuevo`), que son exenciones de estructura en `panel-layout` §9.
- La app Android y la tienda (App Cliente).

## 6. Actores, roles y permisos

### 6.1 Roles

| Rol | Permisos canónicos que importan acá (EXISTENTE) |
|---|---|
| Owner | Todos |
| Admin | Todos menos `BRAND_MANAGE`, `PAYMENTS_CONFIGURE` y `AUDIT_VIEW_ALL` |
| Gestor de stock | `CATALOG_VIEW`, `CATALOG_MANAGE`, `INVENTORY_VIEW`, `INVENTORY_MOVE`, `INVENTORY_ADJUST`, `PURCHASES_VIEW`, `AUDIT_VIEW_OWN` (sin `PRICING_CHANGE` ni `PROMOTIONS_MANAGE`) |
| Vendedor | `CATALOG_VIEW`, `INVENTORY_VIEW`, `AUDIT_VIEW_OWN` (sin ver costos: D-SRC-05 A, `cost-visibility.ts`) |
| Repartidor | Sin acceso a estas secciones |

### 6.2 Pestañas visibles por rol (TO-BE con la tabla de §12, D-PINV-01 B y las opciones sugeridas del resto)

| Sección | Pestaña | Owner | Admin | Gestor | Vendedor | Permiso que exige la API |
|---|---|---|---|---|---|---|
| Productos | Productos | ✓ | ✓ | ✓ | ✓ | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Etiquetas y QR | ✓ | ✓ | ✓ | — | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Categorías | ✓ | ✓ | ✓ | — | `CATALOG_MANAGE` |
| Productos | Ofertas | ✓ | ✓ | ✓ | ✓ | `CATALOG_VIEW` / `PROMOTIONS_MANAGE` |
| Productos | Precios | ✓ | ✓ | — | — | `PRICING_CHANGE` |
| Productos | Fotos | ✓ | ✓ | ✓ | ✓ | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Importar (productos) | ✓ | ✓ | — | — | `CATALOG_MANAGE` + `PRICING_CHANGE` (D-PINV-04 B) |
| Productos | Actividad | ✓ | ✓ | ✓ | — | `AUDIT_VIEW_OWN` / `AUDIT_VIEW_ALL` (D-PINV-05 B) |
| Inventario | Stock | ✓ | ✓ | ✓ | ✓ | `INVENTORY_VIEW` / `INVENTORY_ADJUST` |
| Inventario | Conteo | ✓ | ✓ | ✓ | — | `INVENTORY_ADJUST` |
| Inventario | Arqueo de turno | ✓ | ✓ | ✓ | ✓ (D-PINV-12) | Permiso nuevo para contar sin ajustar (D-PINV-12, PENDIENTE) |
| Inventario | Inventarios | ✓ | ✓ | ✓ | — | `INVENTORY_VIEW` / `INVENTORY_ADJUST` |
| Inventario | Exportar | ✓ | ✓ | ✓ | — | `INVENTORY_VIEW` (D-PINV-04 B) |
| Inventario | Actividad | ✓ | ✓ | ✓ | — | `AUDIT_VIEW_OWN` / `AUDIT_VIEW_ALL` |


Los roles por pestaña reflejan las constantes que ya existen en `AppShell.tsx:78-82` (`SELLING`, `MANAGERS`, `STOCK`, `PHOTO_VIEWERS`). La API sigue autorizando cada llamada; el menú solo evita ofrecer una pantalla que respondería «sin acceso».

El Gestor de stock ve Ofertas y no puede crearlas: la pantalla ya oculta el formulario a quien no tiene el permiso (`mercaderia_.ofertas.tsx:82`, `:106`). Es el comportamiento de hoy.

## 7. Contexto del dominio y DDD

El corte separa **secciones del menú**, que son una decisión de navegación, de **bounded contexts**, que son una decisión de dominio. Este SSD cambia lo primero y deja lo segundo igual.

| Capacidad | Bounded context dueño | Código | SSD dueño de las reglas | Sección del menú (TO-BE) |
|---|---|---|---|---|
| Alta, edición y baja de productos; presentaciones | Catálogo | `catalog/catalog.controller.ts`, `presentations.*` | SSD-CAT-001, SSD-CAT-ALTA-001 | Productos |
| Categorías (jerarquía de 4 niveles) | Catálogo | `catalog/catalog-hierarchy.controller.ts` | SSD-CAT-001 | Productos |
| Fotos | Catálogo | `catalog/photo-*.ts`, `product-photos.*` | SSD-CAT-FOTO-001 | Productos |
| QR, códigos y etiquetas | Catálogo | `catalog/product-identification.*`, `label-print.service.ts` | SSD-INV-QR-001 | Productos |
| Precios (actualización masiva, sugerido) | Catálogo | `catalog/catalog-prices.controller.ts`, `bulk-pricing.ts` | SSD-CAT-001 | Productos (D-PINV-01 B) |
| Ofertas | Catálogo (módulo `offers`) | `offers/offers.controller.ts` | SSD-CAT-001 | Productos (D-PINV-01 B) |
| Importar y exportar productos | Catálogo | `catalog/import/*` | SSD-CAT-001 (CAT-V07) | Productos o Inventario (D-PINV-04) |
| Stock, lotes, ajustes, alertas, carga inicial, conteo | Inventario | `inventory/inventory.controller.ts`, `inventory.service.ts`, `stock-entries.service.ts` | SSD-INV-001 | Inventario |
| Inventario por escaneo (sesiones, diferencias, aprobación) | Inventario | `inventory/inventory-sessions.*` | SSD-INV-QR-001 | Inventario |
| Actividad (auditoría filtrada) | Auditoría (transversal) | `auditoria/audit-catalog.ts` | OR-B4-041 | Una por sección (D-PINV-05) |

Regla de diseño: **el menú ubica, el dominio decide** (BR-PINV-002). Con D-PINV-01 B, sección y dominio coinciden para Precios y Ofertas. Con D-PINV-04 B también coinciden para Importar de productos, que queda en Productos.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph Panel["Panel del negocio (wapsell-remix)"]
    NP["Sección Productos"]
    NI["Sección Inventario"]
  end
  subgraph API["API (apps/api)"]
    CAT["Catálogo<br/>catalog/"]
    OFF["Ofertas<br/>offers/"]
    INV["Inventario<br/>inventory/"]
    AUD["Auditoría<br/>auditoria/"]
    USO["Registro de uso<br/>platform-admin/usage/"]
  end
  NP -->|"productos, categorías, fotos, QR, importar"| CAT
  NI -->|"stock, conteo, inventarios"| INV
  NP -->|"precios (D-PINV-01 B)"| CAT
  NP -->|"ofertas (D-PINV-01 B)"| OFF
  NP -->|"Actividad tema precios"| AUD
  NI -->|"Actividad tema stock"| AUD
  INV -->|"producto, unidad, stock mínimo"| CAT
  CAT -.->|"pantallas por módulo y ruta"| USO
  INV -.-> USO
```

Relaciones entre contextos (EXISTENTE, sin cambios): Inventario es cliente de Catálogo (lee el producto, su unidad base, `stockMinimo` y `controlaVencimiento`); Catálogo no escribe stock; QR resuelve códigos en Catálogo y la sesión de inventario los usa (SSD-INV-QR-001 §8).

## 9. Dependencias con otros dominios

| Dependencia | Qué usa este cambio | Estado |
|---|---|---|
| AppShell (`components/panel/AppShell.tsx`) | `allGroups`, `navGroups`, `activeNav` | EXISTENTE; se modifica en fase 1 |
| PageHeader (`components/panel/PageParts.tsx`) | eyebrow, título, lead, tabs | EXISTENTE; sin cambios de API del componente |
| Registro de uso (`platform-admin/usage/feature-registry.ts`) | módulo `inventario` con 10 funciones por ruta; el spec exige que toda ruta del menú sea una función (`feature-registry.spec.ts:32-39`) | EXISTENTE; se modifica en fases 1 y 2 |
| Conteo de visitas (`UsoPantallaDiario.pantalla`) | clave por ruta | EXISTENTE; afectado por la fase 2 (D-PINV-07) |
| Auditoría (`auditoria/audit-catalog.ts`) | temas `precios` y `stock` | EXISTENTE; sin cambios, salvo la acción nueva `STOCK_EXPORTADO` (EXISTENTE, D-PINV-04) |
| Buscador único (SSD-SRC-001 §7.2) | filtros propios por pestaña | EXISTENTE; solo cambia el nombre de la sección |
| SSD que nombran «Gestión de Inventario ›» | SSD-CAT-ALTA-001 (14, 165, 170, 427), SSD-INV-QR-001 (14, 500), SSD-CAT-FOTO-001 (14, 459), SSD-SRC-001 §7.2, PLAN-PLT-USO-002 | Se actualizan en la fase 0 |
| Skill `panel-layout` | §6.2 (tabla de tabs), `conformidad.md`, DL-08, DL-13 | Se actualiza en la fase 0 |
| Caja (SPEC-CASH-001) | CASH-P05 arqueo y cambio de turno; `ArqueoCaja` con `usuarioId` (saliente) y `usuarioEntranteId` (entrante); arqueo sin relevo (D-CASH-22) | EXISTENTE; el arqueo de stock se dispara desde el relevo de caja (D-PINV-09) |
| Conteo diario sugerido (`inventory/daily-count.ts`) | 5 productos por día según compras, diferencias y antigüedad (`DAILY_COUNT = 5`) | EXISTENTE; candidato para elegir qué se arquea (D-PINV-06 B) |

## 10. Glosario

| Término | Significado acá |
|---|---|
| Sección | Entrada de la barra lateral (`NavGroup`). Hoy «Gestión de Inventario»; TO-BE «Productos» e «Inventario» |
| Pestaña | Pantalla interna de una sección (`NavItem`), dibujada por `PageHeader` |
| Dominio o bounded context | Dueño de las reglas y los datos (Catálogo, Inventario). No cambia con el menú |
| Conteo físico | P-INV-07: planilla para contar y dejar el stock como se contó (INV-V05, `/panel/inventario/conteo`) |
| Inventario por escaneo | SSD-INV-QR-001: sesión que cuenta con QR o pistola, muestra diferencias y aplica el ajuste al aprobar (QR-V04..V06) |
| Arqueo de inventario (de turno) | Definición del Owner (2026-12-31 15:11 UTC): un conteo de stock que se hace **todos los días, en cada cambio de turno**, como el arqueo de caja. No existe en el código. Distinto del inventario por escaneo (sesión general que se hace cuando se decide) y del conteo físico (planilla libre) |
| Carga inicial | OR-B4-046 D8: el stock que el negocio ya tiene, cargado sin inventar una compra (INV-V04) |
| Tema de auditoría | Agrupación de acciones en `audit-catalog.ts` (`precios` = «Productos y precios», `stock` = «Stock») |
| Registro de uso | Mapa módulo → función → subfunción de PLAN-PLT-USO-002 |

## 11. Procesos AS-IS

### 11.1 Menú actual (EXISTENTE, `AppShell.tsx:136-152`)

| Orden | Pestaña | Ruta | Roles | Vista |
|---|---|---|---|---|
| 1 | Productos | `/panel/mercaderia` | Todos | CAT-V01 |
| 2 | Stock | `/panel/inventario` | Todos | INV-V01 (+ V02, V03) |
| 3 | Etiquetas y QR | `/panel/inventario/etiquetas` | STOCK | QR-V01 |
| 4 | Inventarios | `/panel/inventario/sesiones` | STOCK | QR-V04 |
| 5 | Categorías | `/panel/mercaderia/categorias` | STOCK | CAT-V02 |
| 6 | Ofertas | `/panel/mercaderia/ofertas` | Todos | CAT-V04 |
| 7 | Precios | `/panel/mercaderia/precios` | MANAGERS | CAT-V03 |
| 8 | Importar | `/panel/mercaderia/importar` | MANAGERS | CAT-V07 |
| 9 | Fotos | `/panel/mercaderia/fotos` | PHOTO_VIEWERS | FOTO-V01 |
| 10 | Actividad | `/panel/mercaderia/actividad` | STOCK | CAT-V11 |

Pantallas sin pestaña que se abren desde otras (EXISTENTE): alta de producto (`/mercaderia/nuevo`), catálogo base, propuestas y actualizaciones (`/mercaderia/catalogo-base`, `/propuestas`, `/actualizaciones`), presentaciones (endpoint de `/mercaderia/presentaciones`), detalle y ajustes de foto (`/mercaderia/fotos/:p/:f/ajuste` y `/fondo`), identificación e impresión (`/inventario/etiquetas/:productoId`, `/imprimir/:trabajoId`), escaneo y diferencias (`/inventario/sesiones/:id`, `/diferencias`), carga inicial y conteo (`/inventario/carga-inicial`, `/conteo`), exportar (`/mercaderia/exportar`, descarga), y la redirección `/panel/productos` → `/panel/mercaderia` (`_business.panel.productos.tsx`, 301, por OR-B4-046).

`activeNav` elige la pestaña más específica por prefijo (`AppShell.tsx`, `matches` y `activeNav`). Por eso `/panel/inventario/conteo` hoy marca «Stock» y `/panel/mercaderia/nuevo` marca «Productos» (`nav-roles.test.ts:76-78`).

### 11.2 Mapa de navegación AS-IS

```mermaid
flowchart TB
  GI["Gestión de Inventario"] --> P["Productos<br/>/mercaderia"]
  GI --> S["Stock<br/>/inventario"]
  GI --> E["Etiquetas y QR<br/>/inventario/etiquetas"]
  GI --> I["Inventarios<br/>/inventario/sesiones"]
  GI --> C["Categorías<br/>/mercaderia/categorias"]
  GI --> O["Ofertas<br/>/mercaderia/ofertas"]
  GI --> PR["Precios<br/>/mercaderia/precios"]
  GI --> IM["Importar<br/>/mercaderia/importar"]
  GI --> F["Fotos<br/>/mercaderia/fotos"]
  GI --> A["Actividad (tema precios)<br/>/mercaderia/actividad"]
  S --> CO["Conteo físico<br/>/inventario/conteo"]
  S --> CI["Carga inicial<br/>/inventario/carga-inicial"]
  P --> N["Nuevo producto<br/>/mercaderia/nuevo"]
  P --> X["Exportar (descarga)<br/>/mercaderia/exportar"]
  I --> D["Diferencias<br/>/inventario/sesiones/:id/diferencias"]
```

## 12. Procesos TO-BE

### 12.1 Menú propuesto (PROPUESTO)

| Sección | Orden | Pestaña | Ruta fase 1 (sin mover) | Ruta fase 2 (D-PINV-02) | Roles | Vista | Decisión |
|---|---|---|---|---|---|---|---|
| Productos | 1 | Productos | `/panel/mercaderia` | igual | Todos | CAT-V01 | D-PINV-03 (nombre) |
| Productos | 2 | Etiquetas y QR | `/panel/inventario/etiquetas` | `/panel/mercaderia/etiquetas` | STOCK | QR-V01..V03 | — |
| Productos | 3 | Categorías | `/panel/mercaderia/categorias` | igual | STOCK | CAT-V02 | — |
| Productos | 4 | Ofertas | `/panel/mercaderia/ofertas` | igual | Todos | CAT-V04 | D-PINV-01 B (APROBADA) |
| Productos | 5 | Precios | `/panel/mercaderia/precios` | igual | MANAGERS | CAT-V03 | D-PINV-01 B (APROBADA) |
| Productos | 6 | Fotos | `/panel/mercaderia/fotos` | igual | PHOTO_VIEWERS | FOTO-V01..V05 | — |
| Productos | 7 | Importar | `/panel/mercaderia/importar` | igual | MANAGERS | CAT-V07 | D-PINV-04 |
| Productos | 8 | Actividad | — | `/panel/mercaderia/actividad` (tema `precios`) | STOCK | CAT-V11 | D-PINV-05 |
| Inventario | 1 | Stock | `/panel/inventario` | igual | Todos | INV-V01..V03 | — |
| Inventario | 2 | Conteo | `/panel/inventario/conteo` | igual | STOCK | INV-V05 | — |
| Inventario | 3 | Arqueo de turno | — | `/panel/inventario/arqueo` | Todos (D-PINV-12) | INV-V09 (nueva) | D-PINV-06, 09..12 |
| Inventario | 4 | Inventarios | `/panel/inventario/sesiones` | igual | STOCK | QR-V04..V06 | — |
| Inventario | 5 | Importar stock | — | `/panel/inventario/importar` | STOCK | INV-V08 | D-PINV-04 B (APROBADA) |
| Inventario | 6 | Exportar | — | `/panel/inventario/exportar` | STOCK | INV-V07 | D-PINV-04 |
| Inventario | 7 | Actividad | `/panel/mercaderia/actividad` | `/panel/inventario/actividad` (tema `stock`) | STOCK | INV-V06 | D-PINV-05 |

Esta tabla aplica las decisiones aprobadas D-PINV-01 B, 03 A, 04 B y 05 B. Las pestañas de Inventario que dependen de decisiones abiertas son Arqueo de turno (D-PINV-06, 09..12).

En la fase 1 la pestaña Actividad del menú sigue siendo una sola (`/panel/mercaderia/actividad`), en la sección Productos; la de Inventario aparece en la fase 3 con INV-V06 (implementada).

Carga inicial (INV-V04) no tiene pestaña: se abre desde Stock, como hoy. La pantalla de alta (`/mercaderia/nuevo`) y la del catálogo base siguen colgando de Productos.

### 12.2 Mapa de navegación TO-BE

```mermaid
flowchart TB
  subgraph SP["Sección Productos"]
    P["Productos<br/>CAT-V01"] --> N["Nuevo producto<br/>CAT-V14 / ALTA"]
    P --> CB["Catálogo base<br/>CAT-V08..V10"]
    E["Etiquetas y QR<br/>QR-V01"] --> E2["Identificación<br/>QR-V02"] --> E3["Imprimir<br/>QR-V03"]
    C["Categorías<br/>CAT-V02"]
    O["Ofertas<br/>CAT-V04"]
    PR["Precios<br/>CAT-V03"]
    IMP["Importar productos<br/>CAT-V07"]
    F["Fotos<br/>FOTO-V01"] --> F2["Ajuste y fondo<br/>FOTO-V03, V04"]
    AP["Actividad<br/>CAT-V11, tema precios"]
  end
  subgraph SI["Sección Inventario"]
    S["Stock<br/>INV-V01"] --> S2["Detalle: lotes y movimientos<br/>INV-V02"]
    S --> CI["Carga inicial<br/>INV-V04"]
    CO["Conteo<br/>INV-V05"]
    I["Inventarios<br/>QR-V04"] --> I2["Escanear<br/>QR-V05"] --> I3["Diferencias y aprobación<br/>QR-V06"]
    IM["Importar stock<br/>INV-V08 (D-PINV-04)"]
    X["Exportar<br/>INV-V07"]
    AI["Actividad<br/>INV-V06, tema stock"]
  end
  E2 -.->|"Etiquetas del producto"| P
  I2 -.->|"código desconocido: asociar"| E2
```

### 12.3 Flujo entre secciones

Un producto nace en Productos y vive en Inventario. El flujo de punta a punta (BPMN en §40):

```mermaid
flowchart LR
  A["Productos: alta"] --> B["Productos: categoría y fotos"] --> C["Productos: QR y etiqueta"]
  C --> D["Inventario: carga inicial o compra"]
  D --> E["Inventario: conteo o inventario por escaneo"]
  E --> F{"¿Diferencias?"}
  F -- "Sí" --> G["Inventario: aprobar ajuste"] --> H["Inventario: Actividad"]
  F -- "No" --> H
```

### 12.4 Arqueo de inventario en cada cambio de turno (PROPUESTO)

Pedido del Owner: un arqueo de stock todos los días, en cada cambio de turno. El modelo es el arqueo de caja que ya existe (CASH-P05): cuando una persona entrega el turno y otra lo recibe, cuentan juntas, queda registrada la diferencia y una diferencia grande necesita que alguien la autorice.

```mermaid
flowchart LR
  A["Caja: arqueo de cambio de turno<br/>(saliente + entrante)"] --> B["INV-V09: lista del arqueo de stock<br/>(D-PINV-06)"]
  B --> C["Saliente y entrante cuentan"]
  C --> D{"¿Diferencias?"}
  D -- "No" --> E["Arqueo cerrado: turno recibido"]
  D -- "Sí, bajo el umbral" --> F["Diferencia registrada con motivo"] --> G["Ajuste al aprobar (D-PINV-11)"]
  D -- "Sí, sobre el umbral" --> H["Autoriza Owner, Admin o Gestor"] --> G
  G --> E
```

Diferencias con lo que ya existe:

| | Conteo físico (INV-V05) | Inventario por escaneo (QR-V04..V06) | Arqueo de turno (INV-V09) |
|---|---|---|---|
| Cuándo | Cuando alguien quiere | Cuando se decide hacer un inventario | Todos los días, en cada cambio de turno |
| Qué productos | Los que se elijan | Los que se escaneen | Una lista definida (D-PINV-06) |
| Quién cuenta | Quien tiene `INVENTORY_ADJUST` | Quien tiene `INVENTORY_ADJUST` | Saliente y entrante del turno (D-PINV-12) |
| Ajusta el stock | Al confirmar | Al aprobar la sesión | Al aprobar la diferencia (D-PINV-11) |
| Liga con caja | No | No | Sí, con el relevo de caja (D-PINV-09) |

## 13. Catálogo de procesos y subprocesos

Procesos nuevos de este SSD (PROPUESTO):

| ID | Proceso | Actor | Vista | Endpoint |
|---|---|---|---|---|
| P-PINV-01 | Navegar a una pestaña de Productos | Todos según rol | Sección Productos | — |
| P-PINV-02 | Navegar a una pestaña de Inventario | Todos según rol | Sección Inventario | — |
| P-PINV-03 | Abrir una URL vieja y llegar a la nueva | Cualquier usuario del panel | Redirección 301 | — |
| P-PINV-04 | Consultar la actividad de stock | Owner, Admin, Gestor | INV-V06 | `GET /auditoria/inventario` (EXISTENTE, `ActivitySearchService`) |
| P-PINV-05 | Exportar el stock a Excel | Owner, Admin, Gestor | INV-V07 | `GET /inventario/stock/exportar` (EXISTENTE) |
| P-PINV-06 | Importar stock desde Excel (carga inicial en lote) | Owner, Admin, Gestor | INV-V08 | `POST /inventario/carga-inicial/importaciones` (PENDIENTE, D-PINV-04) |
| P-PINV-07 | Arqueo de stock en cada cambio de turno | Saliente y entrante; autoriza Owner, Admin o Gestor | INV-V09 | `POST /inventario/arqueos-turno` y hermanos (PROPUESTO, §24.3) |

Procesos que solo cambian de sección (EXISTENTE; reglas en su SSD):

| Proceso | SSD | Sección AS-IS | Sección TO-BE |
|---|---|---|---|
| P-CAT-01 crear y editar producto; P-CAT-02 publicar; P-CAT-04 presentaciones | SSD-CAT-001 | Gestión de Inventario | Productos |
| P-CAT-05 aplicar o descartar precio sugerido | SSD-CAT-001 | Gestión de Inventario | Productos (en la ficha) |
| P-CAT-06 actualización masiva de precios | SSD-CAT-001 | Gestión de Inventario | Productos (D-PINV-01 B) |
| P-CAT-07, 08 crear y terminar ofertas | SSD-CAT-001 | Gestión de Inventario | Productos (D-PINV-01 B) |
| P-QR-01, 02 identificar e imprimir | SSD-INV-QR-001 | Gestión de Inventario | Productos |
| P-QR-03, 04 inventario por escaneo y aprobación | SSD-INV-QR-001 | Gestión de Inventario | Inventario |
| P-INV-05, 06, 07 ajuste, carga inicial, conteo | SSD-INV-001 | Gestión de Inventario | Inventario |

## 14. Casos de uso y escenarios

| ID | Caso de uso | Escenario principal | Excepciones |
|---|---|---|---|
| UC-PINV-01 | El Gestor cuenta el depósito | Entra a Inventario › Conteo, filtra por categoría, carga lo contado, confirma | Sin `INVENTORY_ADJUST`: la pestaña no aparece |
| UC-PINV-02 | El Gestor etiqueta productos nuevos | Productos › Etiquetas y QR, elige productos, imprime | Producto inactivo: no se lista (BR-QR de SSD-INV-QR-001) |
| UC-PINV-03 | El Vendedor busca si un producto está en oferta | Productos › Ofertas, lee la oferta vigente | No puede crearla: no ve el formulario |
| UC-PINV-04 | El Gestor abre un enlace guardado a `/panel/inventario/etiquetas?q=yerba` después de la fase 2 | Recibe 301 a `/panel/mercaderia/etiquetas?q=yerba` | Rol sin `CATALOG_VIEW`: la pantalla responde lo mismo que hoy |
| UC-PINV-05 | El Owner revisa quién ajustó stock ayer | Inventario › Actividad, ve las acciones de tema `stock` | Admin: ve solo las suyas (OR-B4-041) |
| UC-PINV-06 | El Admin baja el stock para revisarlo en Excel | Inventario › Exportar, elige filtros, descarga | Vendedor: no ve la pestaña; sin costo para quien no tiene `PURCHASES_VIEW` |
| UC-PINV-07 | Cambio de turno de la tarde | La vendedora de la mañana y el de la tarde hacen el arqueo de caja; el panel los lleva a INV-V09; cuentan la lista; no hay diferencias; el turno queda recibido | Diferencia sobre el umbral: el arqueo queda «por autorizar» y el Owner lo ve en INV-V09 y en Inventario › Actividad |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios de aceptación |
|---|---|---|
| US-PINV-01 | Como Gestor quiero que las pantallas de depósito estén juntas, para no pasar por las de catálogo | La sección Inventario muestra Stock, Conteo, Inventarios, Exportar y Actividad a mi rol; no muestra Productos, Categorías, Ofertas ni Precios |
| US-PINV-02 | Como Owner quiero que lo que define un producto esté en una sección propia | La sección Productos muestra Productos, Etiquetas y QR, Categorías, Ofertas, Precios, Fotos e Importar y Actividad |
| US-PINV-03 | Como cualquier usuario quiero que mis enlaces guardados sigan funcionando | Toda URL de §36.3 responde 301 con la query intacta; ningún 404 |
| US-PINV-04 | Como Owner quiero ver los movimientos de stock en una Actividad | INV-V06 lista solo acciones de tema `stock`, paginadas, con el mismo criterio de alcance que Auditoría |
| US-PINV-05 | Como Admin quiero exportar el stock | INV-V07 baja un .xlsx con una fila por producto (y, si se elige, por lote); respeta los filtros y oculta el costo a quien no lo puede ver |
| US-PINV-06 | Como Owner quiero que cada pantalla diga en qué sección estoy | Eyebrow = etiqueta de la sección (DL-07 A); en detalle, «Sección · identificador» |
| US-PINV-07 | Como Owner quiero que en cada cambio de turno se cuente el stock, para saber en qué turno faltó mercadería | Cada relevo de caja del día tiene su arqueo de stock; cada arqueo guarda saliente, entrante, productos, cantidad del sistema, cantidad contada y diferencia; las diferencias quedan en Actividad |

## 16. Reglas de negocio

| ID | Regla | Clasificación | Vincula |
|---|---|---|---|
| BR-PINV-001 | Cada pestaña pertenece a una sola sección del menú | PROPUESTO | §12, `AppShell.tsx` |
| BR-PINV-002 | El menú ubica, el dominio decide: mover una pestaña de sección no mueve su código, su permiso ni su tema de auditoría | PROPUESTO | §7 |
| BR-PINV-003 | Una pestaña solo se muestra a los roles cuyo permiso la API acepta (los `roles` del ítem reflejan la matriz) | EXISTENTE (criterio de `AppShell.tsx:64-65`) | §6.2, `nav-roles.test.ts` |
| BR-PINV-004 | Una pantalla sin pestaña pertenece a la sección de la pestaña de prefijo más específico | EXISTENTE (`activeNav`) | §11.1 |
| BR-PINV-005 | Una URL que se mueve deja una redirección 301 que conserva la query | PROPUESTO (precedente `_business.panel.productos.tsx`) | §36.3 |
| BR-PINV-006 | Toda pestaña del menú es una función del registro de uso, una sola vez | EXISTENTE (`feature-registry.spec.ts:32-39`) | §23 |
| BR-PINV-007 | La Actividad de cada sección filtra por el tema de auditoría de su dominio | EXISTENTE (D-PINV-05) | INV-V06, CAT-V11 |
| BR-PINV-008 | La exportación de stock respeta el negocio activo, `INVENTORY_VIEW` y la visibilidad del costo (`PURCHASES_VIEW`, D-SRC-05 A) | EXISTENTE | INV-V07 |
| BR-PINV-009 | Toda exportación de stock queda auditada (`STOCK_EXPORTADO`, tema `stock`), como `AUDITORIA_EXPORTADA` | EXISTENTE (D-PINV-04) | INV-V07, §31 |
| BR-PINV-010 | Importar stock no inventa una compra: entra como carga inicial (OR-B4-046 D8), con costo, por `StockEntriesService` | PENDIENTE (D-PINV-04) | INV-V08 |
| BR-PINV-011 | El eyebrow de una vista es la etiqueta de su sección, escrito en minúscula normal | PENDIENTE (DL-07 de `panel-layout`) | §27 |
| BR-PINV-012 | Cada cambio de turno con relevo de caja abre un arqueo de stock del día | PROPUESTO (D-PINV-09) | P-PINV-07, INV-V09 |
| BR-PINV-013 | En el arqueo de stock cuentan dos personas distintas, saliente y entrante, como BR-CASH-017; con arqueo de caja sin relevo (D-CASH-22) cuenta una | PROPUESTO | P-PINV-07 |
| BR-PINV-014 | Contar en el arqueo no cambia el stock: guarda la cantidad del sistema al momento de contar y la contada | PROPUESTO (como SSD-INV-QR-001: «mientras contás, el stock no cambia») | INV-V09 |
| BR-PINV-015 | Una diferencia se ajusta solo al aprobarla quien tiene `INVENTORY_ADJUST`, por `StockEntriesService`, con motivo «arqueo de turno» | PROPUESTO (D-PINV-11) | INV-V09 |
| BR-PINV-016 | Una diferencia sobre el umbral del negocio necesita autorización antes del ajuste, como D-CASH-02 en caja | PENDIENTE (D-PINV-11) | INV-V09 |
| BR-PINV-017 | Contar en el arqueo no da permiso para ajustar stock fuera de él | PROPUESTO (D-PINV-12) | §6 |

## 17. Validaciones y excepciones

| Caso | Validación | Respuesta |
|---|---|---|
| Rol abre por URL una pestaña que el menú no le ofrece | La API autoriza con `@CanonicalPermission` | La misma respuesta de hoy (la pantalla muestra el error de permiso) |
| URL vieja con query (`/panel/inventario/etiquetas?q=yerba&pagina=2`) | Loader de redirección lee `search` | 301 a la nueva con `?q=yerba&pagina=2` |
| URL vieja con parámetro de ruta (`/panel/inventario/etiquetas/:productoId`) | Loader conserva el parámetro | 301 a `/panel/mercaderia/etiquetas/:productoId` |
| Exportar con más de 10.000 filas | Límite en la API (`MAX_EXPORT_ROWS`); la pantalla lo avisa antes y deshabilita el botón | 422 con texto claro, sin archivo parcial |
| Exportar sin productos | La pantalla no ofrece la descarga | Aviso «No hay productos que coincidan»; la API, si se la llama igual, da el archivo con los encabezados |
| Importar stock con un código inexistente (INV-V08) | Igual que la importación de productos: análisis previo por fila | Fila marcada, nada se aplica hasta confirmar |

## 18. Modelo de dominio y agregados

No hay agregados nuevos. Los agregados de cada sección son los de sus SSD:

| Agregado | Raíz | Dominio | Sección TO-BE |
|---|---|---|---|
| Producto | `Producto` (+ `Presentacion`, `ProductoFoto`, `IdentificadorProducto`) | Catálogo | Productos |
| Jerarquía | `Familia` → `Subfamilia` → `Tipo` → `Subtipo` | Catálogo | Productos |
| Oferta | `Oferta` (+ `OfertaProducto`) | Catálogo | Productos |
| Trabajo de impresión | `TrabajoImpresion` (+ ítems) | Catálogo | Productos |
| Lote y movimientos | `Lote`, `MovimientoStock` | Inventario | Inventario |
| Sesión de inventario | `SesionInventario` (+ `ConteoInventario`, `LecturaInventario`) | Inventario | Inventario |

Modelo del frontend que sí cambia (EXISTENTE en estructura, PROPUESTO en contenido):

```mermaid
classDiagram
  class NavGroup {
    +string key
    +string label
    +LucideIcon icon
    +boolean footer
    +NavItem[] tabs
  }
  class NavItem {
    +string to
    +string label
    +LucideIcon icon
    +boolean end
    +string[] roles
  }
  class Modulo {
    +string clave
    +string nombre
    +Funcion[] funciones
  }
  class Funcion {
    +string clave
    +string nombre
    +string ruta
    +Subfuncion[] subfunciones
  }
  NavGroup "1" --> "*" NavItem : tabs
  Modulo "1" --> "*" Funcion : funciones
  NavItem "1" ..> "1" Funcion : ruta = to sin /panel
```

`NavGroup` y `NavItem` están en `AppShell.tsx:58-76`; `Modulo` y `Funcion` en `feature-registry.ts`. La relación punteada la verifica `feature-registry.spec.ts`.

## 19. Modelo de datos conceptual y lógico

**Separar el menú no cambia el esquema.** Ninguna tabla se crea, se borra ni cambia de dueño en las fases 1 y 2.

**El arqueo de turno (fase 3) sí necesita guardar algo nuevo**: de qué turno es cada arqueo, quiénes contaron y la diferencia por producto. Opciones en D-PINV-10; la sugerida reutiliza `SesionInventario` y `ConteoInventario` con una migración aditiva:

| Cambio | Clasificación |
|---|---|
| `SesionInventario.tipo` (enum nuevo `TipoSesionInventario`: `INVENTARIO`, `ARQUEO_TURNO`, por defecto `INVENTARIO`) | PROPUESTO (D-PINV-10 A) |
| `SesionInventario.arqueoCajaId` (nullable, FK a `ArqueoCaja` con `businessId`) | PROPUESTO (D-PINV-10 A) |
| `SesionInventario.usuarioEntranteId` (nullable) | PROPUESTO (D-PINV-10 A) |
| Lista de productos del arqueo en `Empresa.configuracion.inventario.productosArqueo` (como `diasAvisoVencimiento`, `inventory-settings.ts`), sin columna nueva | PROPUESTO (D-PINV-06 A) |

| Entidad | Clasificación | Nota |
|---|---|---|
| `Producto` | EXISTENTE | `stockMinimo` y `controlaVencimiento` son parámetros de inventario que viven en el producto; se siguen editando en la ficha (CAT-V01) y se leen en Stock |
| `Lote`, `MovimientoStock` | EXISTENTE | El stock es la suma de lotes |
| `SesionInventario`, `ConteoInventario` | EXISTENTE | Estados `ABIERTA`, `CERRADA`, `APROBADA`, `ANULADA` |
| `Oferta`, `OfertaProducto` | EXISTENTE | — |
| `IdentificadorProducto`, `TrabajoImpresion` | EXISTENTE | — |
| `AuditLog` | EXISTENTE | Filtrado por tema en la capa de auditoría |
| `UsoPantallaDiario` | EXISTENTE | Clave `pantalla` = ruta del registro. La fase 2 cambia rutas: ver D-PINV-07 |

## 20. ERD y diccionario de datos

ERD de las entidades que tocan las dos secciones (EXISTENTE; solo los campos que importan para el corte):

```mermaid
erDiagram
  Producto ||--o{ Lote : "tiene"
  Producto ||--o{ MovimientoStock : "registra"
  Lote ||--o{ MovimientoStock : "mueve"
  Producto ||--o{ ProductoFoto : "muestra"
  Producto ||--o{ IdentificadorProducto : "se identifica con"
  Producto ||--o{ OfertaProducto : "entra en"
  Oferta ||--o{ OfertaProducto : "incluye"
  SesionInventario ||--o{ ConteoInventario : "cuenta"
  Producto ||--o{ ConteoInventario : "es contado en"
  Producto {
    string id PK
    string businessId FK
    string nombre
    string codigoInterno
    decimal precioMinorista
    decimal stockMinimo
    boolean controlaVencimiento
    boolean activo
    boolean publicado
  }
  Lote {
    string id PK
    string productoId FK
    decimal cantidad
    datetime vencimiento
    string ubicacionId FK
  }
  MovimientoStock {
    string id PK
    string productoId FK
    string loteId FK
    string tipoMovimiento
    decimal cantidad
    decimal costoUnitario
    string motivo
  }
  ProductoFoto {
    string id PK
    string productoId FK
    int orden
    string storageKey
  }
  IdentificadorProducto {
    string id PK
    string productoId FK
    string tipo
    string valor
    boolean activo
  }
  Oferta {
    string id PK
    string tipo
    datetime desde
    datetime hasta
    boolean soloTienda
  }
  OfertaProducto {
    string ofertaId FK
    string productoId FK
  }
  SesionInventario {
    string id PK
    string estado
    string ubicacionId FK
    datetime aprobadaAt
  }
  ConteoInventario {
    string id PK
    string sesionId FK
    string productoId FK
    decimal cantidadContada
    decimal cantidadTeorica
  }
```

Dueño por entidad (diccionario de ownership):

| Entidad | Dueño | Lo escribe | Lo lee la sección |
|---|---|---|---|
| `Producto` | Catálogo | `catalog/` | Productos (edita), Inventario (lee) |
| `ProductoFoto`, `IdentificadorProducto` | Catálogo | `catalog/` | Productos |
| `Oferta`, `OfertaProducto` | Catálogo (`offers/`) | `offers/` | Productos |
| `Lote`, `MovimientoStock` | Inventario | `inventory/` (y hoy compras, devoluciones y pedidos: hueco D-INV-01) | Inventario |
| `SesionInventario`, `ConteoInventario` | Inventario | `inventory/inventory-sessions.*` | Inventario |

## 21. Estados y transiciones

El corte no agrega estados de negocio. Sí agrega el ciclo de vida de una ruta que se mueve:

```mermaid
stateDiagram-v2
  [*] --> Activa
  Activa --> Redirigida : fase 2 mueve la ruta (deploy)
  Redirigida --> Retirada : D-PINV-02, plazo cumplido y sin visitas
  Redirigida --> Activa : rollback del PR
  Retirada --> [*]
```

| Transición | Actor | Condición | Efecto |
|---|---|---|---|
| Activa → Redirigida | Equipo de desarrollo, con merge del Owner | PR de fase 2 mergeado | La ruta vieja responde 301; la nueva sirve la pantalla |
| Redirigida → Retirada | Owner | D-PINV-02 fija el plazo (sugerido: no retirar en el MVP) | La ruta vieja deja de existir |
| Redirigida → Activa | Owner | Revertir el PR | La ruta vieja vuelve a servir |

Ciclo del arqueo de turno (PROPUESTO, si D-PINV-10 = A reutiliza los estados de `EstadoSesionInventario`):

```mermaid
stateDiagram-v2
  [*] --> ABIERTA : relevo de caja (D-PINV-09)
  ABIERTA --> CERRADA : saliente y entrante terminan de contar
  CERRADA --> APROBADA : sin diferencias, o diferencia aprobada (BR-PINV-015, 016)
  CERRADA --> ABIERTA : se pide volver a contar
  ABIERTA --> ANULADA : arqueo anulado con motivo
  APROBADA --> [*]
  ANULADA --> [*]
```

| Transición | Actor | Condición | Efecto | Evento |
|---|---|---|---|---|
| → ABIERTA | Sistema, al registrar el arqueo de caja con relevo | D-PINV-09 | Sesión `ARQUEO_TURNO` con la lista del día y la cantidad del sistema | `INVENTARIO_ARQUEO_TURNO_INICIADO` |
| ABIERTA → CERRADA | Saliente o entrante | Todos los productos de la lista contados | Diferencias calculadas | `INVENTARIO_ARQUEO_TURNO_CERRADO` |
| CERRADA → APROBADA | Con diferencia: quien tiene `INVENTORY_ADJUST` y, sobre el umbral, autoriza (D-PINV-11) | Sin diferencias, aprueba solo | Ajuste por `StockEntriesService` | `INVENTARIO_ARQUEO_TURNO_APROBADO` |
| CERRADA → ABIERTA | Quien aprueba | Pide recontar | Conteos editables | `INVENTARIO_SESION_REABIERTA` (existente) |
| ABIERTA → ANULADA | Owner o Admin | Motivo obligatorio | Sin ajuste | `INVENTARIO_SESION_ANULADA` (existente) |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Contexto: panel del negocio y sus dos secciones
  Person(owner, "Owner o Admin", "Define productos, precios y ofertas")
  Person(gestor, "Gestor de stock", "Cuenta, etiqueta y ajusta")
  Person(vendedor, "Vendedor", "Consulta productos, stock y ofertas")
  System(panel, "Panel de Wapsell", "Remix, secciones Productos e Inventario")
  System(api, "API de Wapsell", "NestJS")
  Rel(owner, panel, "Usa")
  Rel(gestor, panel, "Usa")
  Rel(vendedor, panel, "Usa")
  Rel(panel, api, "HTTPS, token")
```

```mermaid
C4Container
  title Contenedores
  Container(remix, "wapsell-remix", "Remix", "AppShell, rutas _business.panel.*")
  Container(api, "apps/api", "NestJS", "catalog, inventory, offers, auditoria, platform-admin/usage")
  ContainerDb(db, "PostgreSQL", "Prisma", "Producto, Lote, MovimientoStock, Oferta, SesionInventario, AuditLog, UsoPantallaDiario")
  Rel(remix, api, "apiRequest con X-Wapsell-Pantalla")
  Rel(api, db, "Prisma, aislado por businessId")
```

```mermaid
C4Component
  title Componentes del panel que cambian
  Component(shell, "AppShell.allGroups", "TSX", "Grupos productos e inventario")
  Component(header, "PageHeader", "TSX", "Eyebrow, título, tabs")
  Component(routesP, "Rutas de Productos", "TSX", "mercaderia, etiquetas, categorias, fotos")
  Component(routesI, "Rutas de Inventario", "TSX", "inventario, conteo, sesiones, ofertas, precios, importar, exportar, actividad")
  Component(redirect, "Rutas de redirección", "TSX", "loader con redirect 301")
  Component(registry, "feature-registry", "TS (API)", "Módulos y funciones por ruta")
  Rel(shell, header, "Pasa las tabs de la sección")
  Rel(routesP, header, "Usa")
  Rel(routesI, header, "Usa")
  Rel(redirect, routesI, "301 a")
  Rel(registry, shell, "El spec lee las rutas del menú")
```

## 23. Arquitectura backend

**Sin cambios de endpoints en las fases 1 y 2.** Los controladores, servicios y permisos de `catalog/`, `inventory/` y `offers/` quedan como están.

Cambios de backend por fase:

| Fase | Archivo | Cambio | Clasificación |
|---|---|---|---|
| 1 | `platform-admin/usage/feature-registry.ts` | Partir el módulo `inventario` («Gestión de Inventario») en `productos` e `inventario`; agregar la función Conteo (`/inventario/conteo`) porque pasa a ser pestaña | PROPUESTO |
| 2 | `platform-admin/usage/feature-registry.ts` | Actualizar `ruta` de las funciones que se mueven y la señal `screen('/mercaderia/actividad')` | PROPUESTO |
| 2 | Conteo de visitas | Aceptar la ruta vieja como alias de la nueva durante la transición (D-PINV-07 A) | PENDIENTE |
| 3 | `inventory/inventory.controller.ts` | `GET /inventario/stock/exportar` y `…/vista-previa` (INV-V07) | EXISTENTE |
| 3 | `auditoria/audit-catalog.ts` | Acción `STOCK_EXPORTADO` (tema `stock`) y su lugar en el registro | EXISTENTE |
| 3 | `inventory/` | `POST /inventario/carga-inicial/importaciones` y `/:id/confirmar` (INV-V08) | PENDIENTE (D-PINV-04) |

## 24. APIs, DTOs y contratos

### 24.1 Endpoints por sección (EXISTENTE, sin cambios)

| Sección TO-BE | Pestaña | Endpoints | Permiso |
|---|---|---|---|
| Productos | Productos | `GET /catalogo/productos/buscar`, `GET/POST/PATCH /catalogo/productos[/:id]`, `POST /catalogo/productos/publicacion`, `POST /catalogo/productos/alta-rapida`, `/catalogo/productos/:id/presentaciones` | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Etiquetas y QR | `GET /catalogo/identificacion[/:productoId]`, `POST /catalogo/productos/:id/qr`, `…/identificadores`, `POST/GET /catalogo/etiquetas/impresiones[/:id]` | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Categorías | `GET /catalogo/jerarquia`, `POST/PATCH …/categorias`, `…/subcategorias`, `…/mover-productos`, `…/orden` | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Productos | Fotos | `GET /catalogo/fotos`, `POST /catalogo/fotos/etiquetas`, `/catalogo/productos/:id/fotos*` | `CATALOG_VIEW` / `CATALOG_MANAGE` |
| Inventario | Stock | `GET /inventario/stock`, `GET /inventario/productos/:id/lotes`, `…/movimientos`, `POST /inventario/ajustes`, `GET /inventario/alertas`, `GET/PUT /inventario/configuracion`, `GET/POST /inventario/carga-inicial` | `INVENTORY_VIEW` / `INVENTORY_ADJUST` |
| Inventario | Conteo | `GET /inventario/conteo`, `GET /inventario/conteo/sugerido`, `POST /inventario/conteos` | `INVENTORY_VIEW` / `INVENTORY_ADJUST` |
| Inventario | Inventarios | `/inventario/sesiones*` (crear, lecturas, conteos, cerrar, reabrir, anular, diferencias, aprobar) | `INVENTORY_VIEW` / `INVENTORY_ADJUST` |
| Productos | Ofertas | `GET /ofertas`, `POST /ofertas`, `POST /ofertas/:id/terminar` | `CATALOG_VIEW` / `PROMOTIONS_MANAGE` |
| Productos | Precios | `POST /catalogo/precios/vista-previa`, `POST /catalogo/precios/actualizacion` | `PRICING_CHANGE` |
| Productos (D-PINV-04) | Importar | `GET /catalogo/importaciones/plantilla`, `GET …/exportar`, `POST /catalogo/importaciones`, `POST …/:id/confirmar` | `CATALOG_MANAGE` + `PRICING_CHANGE` |

### 24.2 Contrato: exportar stock (INV-V07, EXISTENTE)

```
GET /inventario/stock/exportar?<filtros de GET /inventario/stock/buscar>&porLote=true|(nada)
Permiso: INVENTORY_VIEW
Respuesta: 200 application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
  Content-Disposition: attachment; filename="stock-AAAA-MM-DD.xlsx"
Columnas (porLote=false): codigo_interno, nombre, categoria, subcategoria, unidad_base,
  stock, reservado, disponible, stock_minimo, estado, [costo_promedio, valor_stock]*
Columnas (porLote=true): + numero_lote, vencimiento, ubicacion, cantidad_lote; valor_lote en lugar de valor_stock
  * solo si canSeeCost(rol) (cost-visibility.ts); si no, las columnas no aparecen
Errores: 403 sin permiso; 422 si supera las 10.000 filas
Efecto: AuditLog STOCK_EXPORTADO (tema stock) con filtros y cantidad de filas, sin datos
```

Los filtros son los mismos de `GET /inventario/stock/buscar` (SSD-SRC-001) y los resuelve el mismo servicio (`ProductSearchService.view`), para que el archivo coincida con la tabla que el usuario ve. `valor_stock` es costo promedio × disponible; si el producto todavía no tiene costo promedio, usa el último costo (ADR-DAT-009, `valuationCost`). Con una fila por lote, `valor_lote` es costo promedio × cantidad del lote, porque el valor del producto se repetiría en cada fila.

```
GET /inventario/stock/exportar/vista-previa?<los mismos filtros>
Permiso: INVENTORY_VIEW
Respuesta: 200 { total, opciones, sugerencias, porLote, tarjetas, diasAnticipacion,
                 columnas, filasArchivo, maximo, filas (las primeras 20 del archivo) }
Efecto: ninguno; mirar no se audita
```

### 24.3 Contrato propuesto: arqueo de turno (INV-V09, PROPUESTO, D-PINV-10 A)

```
POST /inventario/arqueos-turno                 { arqueoCajaId }            → 201 sesión ARQUEO_TURNO (idempotente por arqueoCajaId)
GET  /inventario/arqueos-turno?dia=AAAA-MM-DD                              → arqueos del día con estado y diferencias
GET  /inventario/arqueos-turno/:id                                         → lista, cantidad del sistema, contada, diferencia
PATCH /inventario/arqueos-turno/:id/conteos/:productoId { cantidad }       → guarda la cantidad contada (no mueve stock)
POST /inventario/arqueos-turno/:id/cerrar                                  → calcula diferencias
POST /inventario/arqueos-turno/:id/aprobar     { motivo?, autorizacionId? } → ajusta stock (INVENTORY_ADJUST)
GET/PUT /inventario/configuracion              { productosArqueo: string[] } (extiende el existente)
Permisos: contar con el permiso de D-PINV-12; aprobar con INVENTORY_ADJUST; configurar con INVENTORY_ADJUST
Errores: 409 si el arqueo de caja ya tiene arqueo de stock; 422 si falta contar algún producto al cerrar
```

Reutiliza el servicio de sesiones (`inventory-sessions.service.ts`) y su aprobación, que ya ajusta por `StockEntriesService`.

## 25. Eventos de dominio e integración

El corte de menú no emite eventos. Las vistas nuevas sí:

| Evento | Tipo | Emisor | Estado |
|---|---|---|---|
| `STOCK_EXPORTADO` | Acción de auditoría (tema `stock`) | `GET /inventario/stock/exportar` | EXISTENTE |
| `InventoryStockExported` | Evento de proceso (outbox D2, D-INV-07 A) | ídem | PROPUESTO, cuando exista el outbox |
| `STOCK_CARGA_INICIAL` | Acción de auditoría | Importar stock (INV-V08) reutiliza la acción existente, con `motivo` «importación» | PENDIENTE (D-PINV-04) |
| Visita de pantalla | Señal de uso (`X-Wapsell-Pantalla`) | Loader de cada vista | EXISTENTE (hoy solo `mercaderia_.actividad.tsx:20` la manda en esta sección) |
| `INVENTARIO_ARQUEO_TURNO_INICIADO`, `_CERRADO`, `_APROBADO` | Acciones de auditoría (tema `stock`) | P-PINV-07 | PROPUESTO |
| `InventoryShiftCountClosed` | Evento de proceso (outbox D2), con `correlation_id` = id del arqueo de caja | P-PINV-07 | PROPUESTO, cuando exista el outbox |

## 26. Arquitectura frontend

- **Shell:** `AppShell.allGroups` pasa de un grupo `inventario` a dos: `productos` (icono `Package`) e `inventario` (icono `Warehouse`). La barra inferior del celular muestra una entrada por sección, así que suma una (§33).
- **Rutas:** archivos planos de Remix bajo `app/routes/`. Mover una ruta es renombrar el archivo (`_business.panel.mercaderia_.precios.tsx` → `_business.panel.inventario_.precios.tsx`) y dejar en el nombre viejo un archivo con solo un `loader` que redirige, como `_business.panel.productos.tsx`.
- **Encabezado:** cada vista usa `PageHeader` con `handle = { pageHeader: true }`. El eyebrow pasa a la etiqueta de la sección (DL-07 A, N-07). Si N-07 se implementa antes, `PageHeader` lo toma solo de `activeNav` y las rutas no lo escriben.
- **Componentes:** uno nuevo, `ActivityList`, que comparten CAT-V11 e INV-V06. INV-V07 reutiliza `ListSearch`, `KpiCards`, `.ws-table` y `.ws-workspace`.
- **Helpers:** INV-V07 usa el helper común de cantidades cuando exista (N-13); hasta entonces, el de `utils/inventory.ts`.

## 27. Especificación de vistas y navegación

### 27.1 Catálogo de vistas

| ID | Vista | Sección TO-BE | Ruta TO-BE (fase 2) | Estado | SSD dueño |
|---|---|---|---|---|---|
| CAT-V01 | Productos (lista y editor) | Productos | `/panel/mercaderia` | EXISTENTE, cambia eyebrow | SSD-CAT-001 |
| CAT-V14 | Alta rápida | Productos | `/panel/mercaderia/nuevo` | EXISTENTE (exención §9) | SSD-CAT-ALTA-001 |
| CAT-V08..V10 | Catálogo base, actualizaciones, propuestas | Productos | `/panel/mercaderia/catalogo-base` y hermanas | EXISTENTE | SSD-CAT-001 |
| QR-V01..V03 | Etiquetas y QR, identificación, imprimir | Productos | `/panel/mercaderia/etiquetas*` | EXISTENTE, se mueve | SSD-INV-QR-001 |
| CAT-V02 | Categorías | Productos | `/panel/mercaderia/categorias` | EXISTENTE | SSD-CAT-001 |
| FOTO-V01..V05 | Fotos | Productos | `/panel/mercaderia/fotos*` | EXISTENTE | SSD-CAT-FOTO-001 |
| CAT-V11 | Actividad de productos | Productos | `/panel/mercaderia/actividad` | EXISTENTE (D-PINV-05) | SSD-CAT-001 |
| INV-V01..V03 | Stock, detalle, alertas | Inventario | `/panel/inventario` | EXISTENTE, cambia eyebrow | SSD-INV-001 |
| INV-V04 | Carga inicial | Inventario | `/panel/inventario/carga-inicial` | EXISTENTE | SSD-INV-001 |
| INV-V05 | Conteo | Inventario | `/panel/inventario/conteo` | EXISTENTE, pasa a pestaña | SSD-INV-001 |
| QR-V04..V06 | Inventarios, escanear, diferencias | Inventario | `/panel/inventario/sesiones*` | EXISTENTE | SSD-INV-QR-001 |
| CAT-V04 | Ofertas | Productos (D-PINV-01 B) | `/panel/mercaderia/ofertas` | EXISTENTE, cambia eyebrow | SSD-CAT-001 |
| CAT-V03 | Precios | Productos (D-PINV-01 B) | `/panel/mercaderia/precios` | EXISTENTE, cambia eyebrow | SSD-CAT-001 |
| CAT-V07 | Importar productos | Productos (D-PINV-04 B) | `/panel/mercaderia/importar` | EXISTENTE | SSD-CAT-001 |
| INV-V06 | Actividad de inventario | Inventario | `/panel/inventario/actividad` | EXISTENTE | este SSD |
| INV-V07 | Exportar stock | Inventario | `/panel/inventario/exportar` | EXISTENTE | este SSD |
| INV-V08 | Importar stock | Inventario | `/panel/inventario/importar` | PROPUESTO (D-PINV-04 B), falta especificar | este SSD |
| INV-V09 | Arqueo de turno | Inventario | `/panel/inventario/arqueo` (+ `/:id`) | PROPUESTO (D-PINV-06, 09..12) | este SSD |

Las vistas EXISTENTES conservan su ID y su especificación en el SSD dueño. Este SSD solo especifica lo que cambia en ellas (§27.3) y las vistas nuevas completas (§27.2).

### 27.2 Vistas nuevas

#### INV-V06 — Actividad de inventario

| Campo | Especificación |
|---|---|
| Objetivo | Ver qué pasó con el stock y quién lo hizo: ajustes, carga inicial, conteos, QR, etiquetas e inventarios por escaneo |
| Proceso | P-PINV-04 |
| Actor y permisos | Owner (`AUDIT_VIEW_ALL`, todo el equipo); Admin y Gestor (`AUDIT_VIEW_OWN`, lo suyo). Roles de la pestaña: STOCK |
| Entrada | Pestaña Inventario › Actividad |
| Layout (panel-layout) | `.ws-page.ws-page--wide`; `PageHeader` eyebrow «Inventario», título «Actividad», lead de una línea según el alcance del rol; tarjetas Todos, Hoy, 7 días y 30 días (filtran el período); `ListSearch`; lista; paginación, igual que CAT-V11 |
| Componentes | `ActivityList` (compartido con CAT-V11): `PageHeader`, `KpiCards`, `ListSearch`, `Pagination` |
| Datos | Fecha y hora, persona, acción (nombre de `audit-catalog.ts`), entidad, motivo |
| Acciones | Buscar por producto o motivo; filtrar por persona, acción y período; paginar; abrir el detalle; abrir Auditoría completa (enlace a Reportes › Auditoría con `tema=stock`) |
| Validaciones | El tema lo fija el endpoint, nunca la URL |
| Estados | Carga: `useNavigation` (L14, N-18). Vacío: `.ws-empty` «Todavía no hay movimientos de stock.» y qué los genera. Error: `settle()` + `.ws-alert` «No pudimos cargar la actividad. Puede que tu rol no tenga permiso para verla.» |
| Endpoints | `GET /auditoria/inventario`; CAT-V11 usa `GET /auditoria/mercaderia`. Los dos son `ActivitySearchService` con su tema. Un enlace viejo a `/panel/mercaderia/actividad?tema=stock` lleva a esta pantalla |
| Eventos de negocio | Ninguno |
| Eventos PI | Visita de pantalla `/inventario/actividad` |
| Responsive y accesibilidad | Una columna; `Pagination` con nombre accesible |
| Criterios de aceptación | AC-1 solo acciones de tema `stock`; AC-2 el Owner ve todo el equipo y el Admin solo lo suyo; AC-3 L1–L20 en ✅ o N/A |

Flujo: `Abrir pestaña → (sin validación) → GET auditoría tema stock → regla de alcance OR-B4-041 → lectura → lista paginada → render → visita de pantalla`.

#### INV-V07 — Exportar stock

| Campo | Especificación |
|---|---|
| Objetivo | Bajar el stock a Excel con los mismos filtros de Stock |
| Proceso | P-PINV-05 |
| Actor y permisos | Owner, Admin, Gestor (`INVENTORY_VIEW`). El costo solo con `PURCHASES_VIEW` |
| Entrada | Pestaña Inventario › Exportar; botón «Exportar» de INV-V01 lleva acá con los filtros puestos |
| Layout (panel-layout) | `.ws-page.ws-page--wide`; `PageHeader` eyebrow «Inventario», título «Exportar stock», lead «Bajá el stock a Excel con los filtros que elijas.»; `KpiCards` con 4 tarjetas (§27.2.1); `.ws-workspace`: a la izquierda la vista previa (`ListSearch` y las primeras 20 filas en `.ws-table`), a la derecha el resumen y el botón |
| Componentes | `PageHeader`, `KpiCards`, `ListSearch`, `.ws-table` en `.ws-table-wrap`, `.ws-check` («Una fila por lote»), `.ws-button--primary` |
| Campos | Los de Stock (SSD-SRC-001 §7.2) y «Una fila por lote» |
| Acciones | «Descargar Excel» (descarga directa, sin modal) |
| Validaciones | Filtros válidos según SSD-SRC-001; límite de filas (§17) |
| Estados | Carga: `aria-busy` en la tarjeta. Vacío: `.ws-empty` «No hay productos que coincidan.» y el botón deshabilitado. Error: `.ws-alert`. Éxito: la descarga; sin `ResultNote` |
| Endpoints | `GET /inventario/stock/exportar/vista-previa?…` y `GET /inventario/stock/exportar?…` (EXISTENTES, §24.2) |
| Eventos de negocio | `STOCK_EXPORTADO` |
| Eventos PI | Visita `/inventario/exportar`; `InventoryStockExported` cuando exista el outbox |
| Responsive y accesibilidad | < 1280 px una columna; el botón queda al pie del resumen; la casilla con `<label>` |
| Criterios de aceptación | AC-1 el archivo tiene las mismas filas que la tabla con esos filtros; AC-2 sin columnas de costo para el Vendedor u otro rol sin `PURCHASES_VIEW`; AC-3 cada descarga deja `STOCK_EXPORTADO`; AC-4 L1–L20 |

##### 27.2.1 KPIs de INV-V07

| Tarjeta | Valor | Tono (§3.4) |
|---|---|---|
| Productos en el archivo | conteo con los filtros | `blue` |
| Bajo mínimo | conteo, con la misma regla que Stock | `red` |
| Lotes por vencer | lotes que vencen en el plazo del negocio | `yellow` |
| Valor del stock | suma de costo promedio × disponible (solo con `PURCHASES_VIEW`; si no, la tarjeta no se muestra y quedan 3) | `neutral` |

Flujo: `Elegir filtros → ListSearch → GET vista previa → reglas de SRC-001 → lectura → tabla y KPIs → clic en Descargar → GET exportar → BR-PINV-008, 009 → AuditLog → archivo → descarga → visita y evento`.

#### INV-V08 — Importar stock (PROPUESTO, D-PINV-04 B)

Aprobada en alcance con D-PINV-04 B; falta su especificación completa. Es la pestaña Importar stock de Inventario, con el mismo flujo de CAT-V07: bajar plantilla → subir → análisis por fila → confirmar. La planilla tiene `codigo_interno`, `cantidad`, `costo`, `numero_lote`, `vencimiento` (solo para productos que controlan vencimiento). Confirmar escribe por `StockEntriesService` como carga inicial (BR-PINV-010). Su especificación completa se hace en la fase 3, extendiendo SSD-INV-001.

#### INV-V09 — Arqueo de turno

| Campo | Especificación |
|---|---|
| Objetivo | Contar, en cada cambio de turno, los productos de la lista del arqueo y dejar registrado quién entregó, quién recibió y qué faltó o sobró |
| Proceso | P-PINV-07 |
| Actor y permisos | Saliente y entrante del turno (permiso de D-PINV-12); aprueban Owner, Admin o Gestor (`INVENTORY_ADJUST`); configuran la lista Owner, Admin o Gestor |
| Entrada | Al terminar el arqueo de caja con relevo (`/panel/caja/arqueo`), el panel lleva a INV-V09 (D-PINV-09); también desde la pestaña Inventario › Arqueo de turno |
| Layout (panel-layout) | `.ws-page.ws-page--wide`; `PageHeader` eyebrow «Inventario», título «Arqueo de turno», lead «Contá con quien recibe el turno los productos de la lista. El stock no cambia hasta que se apruebe.»; `KpiCards` (4); sub-tabs de estado con chips de filtro (Hoy, Por aprobar, Aprobados); `.ws-workspace`: a la izquierda los arqueos del día (tabla con turno, saliente, entrante, estado, diferencias), a la derecha el arqueo elegido con la planilla de conteo. Modelo de referencia: Caja (`CashParts.tsx`) e Inventario por escaneo (`inventario_.sesiones*.tsx`), los ejemplos de `panel-layout` §5 |
| Componentes | `PageHeader`, `KpiCards`, `.ws-chip` como `Link` con `aria-current`, `.ws-table` en `.ws-table-wrap` con `.is-num`, `StatusPill`, `.ws-field` numérico por producto, `ResultNote`, `.ws-button--primary` |
| Campos | Por producto: nombre, código, unidad, cantidad del sistema al abrir, cantidad contada (decimal según unidad, D-INV-05), diferencia. Arriba: turno (caja y hora), saliente, entrante |
| Acciones | Guardar conteo de un producto; «Terminar arqueo» (cierra); «Aprobar» (quien tiene `INVENTORY_ADJUST`); «Volver a contar»; «Anular» con motivo (Owner, Admin) |
| Validaciones | Cantidad ≥ 0 y con los decimales que admite la unidad; no se puede cerrar con productos sin contar; motivo obligatorio para anular y para aprobar sobre el umbral |
| Estados | Carga: `aria-busy` y `useNavigation`. Vacío: `.ws-empty` «Hoy todavía no hubo cambios de turno.» o, sin lista configurada, «Elegí qué productos se cuentan en cada turno.» con enlace a la configuración. Error: `settle()` + `.ws-alert`. Éxito: `ResultNote` («Arqueo terminado: 2 diferencias por aprobar.») |
| Habilitado y deshabilitado | «Terminar arqueo» deshabilitado hasta contar todo; «Aprobar» solo con `INVENTORY_ADJUST` y estado CERRADA; la planilla no se edita en CERRADA ni APROBADA |
| Confirmaciones | Aprobar muestra cuánto se ajusta por producto antes de confirmar; anular pide motivo |
| Endpoints | §24.3 |
| Eventos de negocio | `INVENTARIO_ARQUEO_TURNO_INICIADO`, `_CERRADO`, `_APROBADO` |
| Eventos PI | Visita `/inventario/arqueo`; `InventoryShiftCountClosed` con `correlation_id` del arqueo de caja |
| Responsive y accesibilidad | < 1280 px una columna (lista arriba, planilla abajo); en celular la planilla es una lista con campo numérico grande; cada campo con `<label>` del producto; sin `role="status"` |
| Criterios de aceptación | AC-1 cada relevo de caja tiene a lo sumo un arqueo de stock; AC-2 contar no cambia el stock; AC-3 aprobar ajusta exactamente la diferencia y deja `INVENTARIO_ARQUEO_TURNO_APROBADO`; AC-4 sobre el umbral no se aprueba sin autorización; AC-5 L1–L20 |

##### KPIs de INV-V09

| Tarjeta | Valor | Tono (§3.4) |
|---|---|---|
| Arqueos de hoy | cantidad de relevos con arqueo | `blue` |
| Por aprobar | arqueos CERRADA con diferencia | `orange` |
| Con faltante | productos con diferencia negativa hoy | `red` |
| Sin diferencias | arqueos de hoy que coincidieron | `green` |

Flujo: `Relevo de caja → POST arqueos-turno (idempotente) → lista del día con la cantidad del sistema → contar producto → PATCH conteo → terminar → POST cerrar → diferencias → aprobar → BR-PINV-015, 016 → StockEntriesService → AuditLog → planilla en APROBADA → evento`.

### 27.3 Cambios en las vistas existentes

| Vista | Qué cambia | Qué no cambia |
|---|---|---|
| Todas las de la sección | Eyebrow a «Productos» o «Inventario» (BR-PINV-011); en detalle, «Sección · identificador» | Loaders, actions, reglas, contratos |
| QR-V01..V03 | Ruta a `/panel/mercaderia/etiquetas*` (fase 2); enlaces internos (`inventario_.sesiones.tsx`, `mercaderia_.nuevo.tsx`) | — |
| CAT-V03, CAT-V04 | Solo el eyebrow: quedan en Productos con su ruta (D-PINV-01 B) | Ruta, permisos y API |
| CAT-V07 | Solo el eyebrow: queda en Productos con su ruta (D-PINV-04 B) | Ruta, permisos y API |
| CAT-V11 | Queda en Productos con el tema «Productos y precios» (D-PINV-05 B). Implementado | El servicio `ActivitySearchService` |
| INV-V01 | Botón «Exportar» que lleva a INV-V07 con los filtros. Implementado | La tabla y los KPIs |
| INV-V05 | Pasa a ser pestaña | La pantalla |

### 27.4 Conformidad con panel-layout (base `conformidad.md`, medida en `bc24a4f`; rutas revisadas en `423404e`)

| Vista | L2 encabezado | Eyebrow hoy → TO-BE | L5 KPIs | L7 filtros | L8 listado+detalle | L10 paginación | L18 estados | L17 ancho | Pendiente de `normalizaciones.md` |
|---|---|---|---|---|---|---|---|---|---|
| CAT-V01 `/mercaderia` | ✅ | negocio → Productos | ✅ | — | exención §9 | ❌ N-04 | chip → pill (N-06) | wide | N-04, N-06, N-07 |
| CAT-V14 `/mercaderia/nuevo` | ❌ propio (N-08) | — → «Productos · Nuevo» | — | — | exención | — | pill | normal | N-08 |
| QR-V01 `/…/etiquetas` | ✅ | negocio → Productos | ✅ 4 | ✅ | ✅ | ✅ | ✅ pill | wide | N-07, N-13 (fechas) |
| QR-V02, V03 | ✅ | «Etiquetas y QR» → «Productos · {producto}» | — | — | ✅ | — | ✅ | wide | N-07 |
| CAT-V02 `/categorias` | ✅ | negocio → Productos | — | — | — | ❌ N-04 | chip (N-06) | wide | N-04, N-06, N-07 |
| FOTO-V01 `/fotos` | ✅ | «Gestión de Inventario» → Productos | ✅ 4 | `ListSearch` (SSD-SRC-001), no `FilterBar` | ✅ | ✅ | — | wide | Cerrar DL-13 (ya tiene pantalla, `mercaderia_.fotos.tsx:154`) |
| CAT-V11 `/actividad` | ✅ | «MERCADERÍA» → Productos | — | — | — | ❌ propia (N-04) | — | wide | N-04, N-07 |
| INV-V01 `/inventario` | ✅ | negocio → Inventario | ✅ | ✅ | ✅ | ✅ | chip (N-06) | wide | N-06, N-07 |
| INV-V04 `/carga-inicial` | ✅ | negocio → «Inventario · Carga inicial» | — | — | — | — | — | wide | N-07, N-13 |
| INV-V05 `/conteo` | ✅ | negocio → Inventario | — | — | — | — | chip (N-06) | wide | N-06, N-07, N-13 |
| QR-V04 `/sesiones` | ✅ | negocio → Inventario | ✅ | ✅ | ✅ | ✅ | ✅ pill | wide | N-07 |
| QR-V05, V06 | ✅ | «Inventario por escaneo» → «Inventario · {sesión}» | ✅ | — | ✅ | — | ✅ | wide | N-07, N-13 |
| CAT-V04 `/ofertas` | ✅ | negocio → Productos | ❌ sin KPIs | — | — | ❌ N-04 | chip (N-06) | wide | N-04, N-06, N-07 |
| CAT-V03 `/precios` | ✅ | negocio → Productos | ❌ sin KPIs | — | — | ❌ N-04 | — | wide | N-04, N-07 |
| CAT-V07 `/importar` | ✅ | negocio → Productos (D-PINV-04 B) | — | — | — | — | — | wide | N-07 |
| INV-V06 (nueva) | ✅ | Inventario | ✅ 4 | — | — | ✅ | — | wide | — |
| INV-V07 (nueva) | ✅ | Inventario | ✅ 3–4 | ✅ | ✅ | N/A (vista previa) | ✅ | wide | — |
| INV-V09 (nueva) | ✅ | Inventario | ✅ 4 | chips de estado (L6) | ✅ | N/A (pocos por día) | ✅ pill | wide | — |

FOTO-V01 la medí en `423404e` (`mercaderia_.fotos.tsx:205-276`): `conformidad.md` (medida en `bc24a4f`) la registra sin pantalla (DL-13); no verifiqué si fue un error de la medición o si la pantalla se agregó después. Su fila se agrega a `conformidad.md` en la fase 0. Este SSD no corrige normalizaciones globales (N-xx): las registra para cada vista, como pide `panel-layout` §9.

### 27.5 Tabs y encabezado (panel-layout §6.2)

| Sección | Tabs TO-BE | DL-08 |
|---|---|---|
| Productos | Productos · Etiquetas y QR · Categorías · Ofertas · Precios · Fotos · Importar · Actividad | La primera tab repite el nombre de la sección: cumple con A y con B |
| Inventario | Stock · Conteo · Arqueo de turno · Inventarios · (Importar stock) · Exportar · Actividad | La primera tab es la entidad principal (Stock): cumple con A |

Con D-PINV-01 B, Productos tiene hasta 8 pestañas (el Owner, el Admin) y el Gestor ve 6; Inventario tiene 5 o 6. `panel-layout` no fija un máximo, pero las tabs miden 1200 px aunque la página sea `--wide` (N-19): con 8 etiquetas cortas entran en 1200 px a 14 px de letra. Se verifica con capturas en 1280, 1024 y 390 px (L13).

### 27.6 Diagramas de frontend

User journey del Gestor (TO-BE):

```mermaid
journey
  title Un día del Gestor de stock
  section Llega mercadería nueva
    Alta del producto en Productos: 3: Gestor
    Imprimir la etiqueta en Productos › Etiquetas y QR: 4: Gestor
  section Control del depósito
    Abrir Inventario › Inventarios y escanear: 4: Gestor
    Revisar diferencias y aprobar: 3: Gestor
    Ver el ajuste en Inventario › Actividad: 5: Gestor
```

Wireflow de exportar (INV-V07):

```mermaid
flowchart LR
  A["INV-V01 Stock<br/>filtros puestos"] -->|"Exportar"| B["INV-V07<br/>KPIs + ListSearch"]
  B -->|"cambia filtros"| B
  B -->|"Descargar Excel"| C["Archivo .xlsx"]
  B -->|"0 filas"| D["Vacío: botón deshabilitado"]
```

Estados de pantalla (INV-V06 e INV-V07):

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> ConDatos : loader ok, filas > 0
  Cargando --> Vacio : loader ok, 0 filas
  Cargando --> Error : settle() sin datos
  ConDatos --> Cargando : cambia filtro o página
  Vacio --> Cargando : cambia filtro
  ConDatos --> Descargando : Descargar (solo INV-V07)
  Descargando --> ConDatos : archivo listo
```

Secuencia de redirección (fase 2):

```mermaid
sequenceDiagram
  participant U as Navegador
  participant R as Remix (ruta vieja)
  participant N as Remix (ruta nueva)
  participant A as API
  U->>R: GET /panel/inventario/etiquetas?q=yerba
  R-->>U: 301 Location /panel/mercaderia/etiquetas?q=yerba
  U->>N: GET /panel/mercaderia/etiquetas?q=yerba
  N->>A: GET /catalogo/identificacion?... (igual que hoy)
  A-->>N: 200
  N-->>U: Pantalla QR-V01 en la sección Productos
```

## 28. Integración con Process Intelligence & Data Mining

**A. Captura.** El corte no cambia ningún proceso de negocio, así que no agrega eventos de dominio. Agrega dos señales: `STOCK_EXPORTADO` (auditoría) y la visita de cada pantalla nueva. El patrón de captura es el del dominio dueño: Inventario aún no tiene event log en `process-intelligence/` (hoy existen los de caja, pedidos, pagos, compras y ventas), y SSD-INV-001 lo resuelve con el outbox de D2 (D-INV-07 A).

**B. Contrato canónico.** Cuando exista el outbox, `InventoryStockExported` lleva `tenant_id` (= `businessId`), `event_id`, `entity_type` = `StockExport`, `entity_id` = id de la exportación, `actor_id`, `occurred_at`, `recorded_at`, `correlation_id` (id de la request), `result` (`ok` o `error`), `source` = `panel`. No lleva `process_instance_id`: exportar no es una instancia de proceso.

**C. Casos de análisis.** El corte habilita una pregunta nueva de uso, no de proceso: qué sección y qué pestaña usa cada rol, antes y después del corte (registro de uso, PLAN-PLT-USO-002). Para que la comparación sea válida, la serie de visitas de cada ruta tiene que seguir siendo una sola aunque la ruta cambie (D-PINV-07).

**D. Data Mining.** No aplica a este cambio. No se propone ningún modelo.

**E. Process Mining.** No aplica: el ciclo de mercadería (§40) es un BPMN conceptual que ordena las pantallas; la reconstrucción de los procesos de inventario es tarea de SSD-INV-001 y SSD-INV-QR-001.

**F. Visualización.** Las vistas de las dos secciones no muestran métricas de PI. El uso por sección se ve en la consola de plataforma (PLAN-PLT-USO-002), no en el panel del negocio.

**G. Gobierno de datos.** Aislamiento por `businessId` (sin cambios); el conteo de visitas guarda negocio, pantalla y día, nunca personas (D-PLT-USO-05 B); `STOCK_EXPORTADO` guarda filtros y cantidad de filas, nunca el contenido del archivo.

## 29. Seguridad y aislamiento multi-tenant

- El menú no autoriza: la API decide en cada llamada con `@CanonicalPermission` y el negocio activo. Ocultar una pestaña no es un control de seguridad (BR-PINV-003).
- La redirección 301 no agrega parámetros ni cambia de host; solo reescribe el path y conserva `search`.
- INV-V07 respeta `canSeeCost` (D-SRC-05 A): el costo y el valor del stock no salen en el archivo para quien no tiene `PURCHASES_VIEW`.
- INV-V07 exporta solo el negocio de la sesión; el endpoint usa el mismo servicio de lectura que `GET /inventario/stock`.

## 30. Integridad transaccional y concurrencia

Fases 1 y 2: no escriben datos. Fase 3: INV-V07 solo lee (una lectura consistente por request); INV-V08, si se aprueba, escribe por `StockEntriesService` en una transacción por importación, como la carga inicial (D-INV-01 A).

## 31. Auditoría y trazabilidad

| Acción | Tema | Estado |
|---|---|---|
| Todas las de productos, precios, ofertas, categorías y presentaciones | `precios` | EXISTENTE (`audit-catalog.ts:174-201`) |
| `STOCK_AJUSTE`, `STOCK_CARGA_INICIAL`, `STOCK_CONTEO`, `PRODUCTO_QR_GENERADO`, `PRODUCTO_IDENTIFICADOR_*`, `ETIQUETAS_IMPRESION`, `INVENTARIO_SESION_*` | `stock` | EXISTENTE (`audit-catalog.ts:202-216`) |
| `STOCK_EXPORTADO` | `stock` | EXISTENTE; en el registro de uso, función «Exportar» de Inventario |
| `INVENTARIO_ARQUEO_TURNO_INICIADO`, `_CERRADO`, `_APROBADO` | `stock` | PROPUESTO; van al registro de uso como subfunción de la función Arqueo de turno |

Nota: QR y etiquetas son de Catálogo en la API y se auditan con el tema `stock`. Con D-PINV-05 B, sus acciones se ven en la Actividad de Inventario y no en la de Productos. Es coherente con el uso (se etiqueta para contar), pero conviene que el Owner lo sepa.

## 32. Observabilidad y métricas

| Métrica | Fuente | Para qué |
|---|---|---|
| Visitas por pantalla y día | `UsoPantallaDiario` | Comparar el uso antes y después del corte |
| Respuestas 301 por ruta vieja | Logs de nginx o de Remix | Saber cuándo se puede retirar una redirección (D-PINV-02) |
| Exportaciones por día y filas | `AuditLog` `STOCK_EXPORTADO` | Detectar exportaciones grandes o repetidas |
| Errores 422 de exportar | Logs de la API | Ajustar el límite de filas |

## 33. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-PINV-01 | Sin regresión de rendimiento: el menú se arma en memoria, igual que hoy |
| RNF-PINV-02 | La barra inferior del celular (< 1024 px) tiene una entrada más. Se verifica en 390 px que entren todas sin scroll horizontal de la página (L13). No lo verifiqué todavía |
| RNF-PINV-03 | La redirección responde en una sola vuelta (sin cadenas 301 → 301) |
| RNF-PINV-04 | INV-V07 genera el archivo en menos de 10 s en el límite de 10.000 filas. Medido el 2027-01-02 en una base local: 5.000 productos, 0,6 s; 10.000 filas por lote, 0,8 s |
| RNF-PINV-05 | Textos en español rioplatense, cortos y en voz activa (L15) |

## 34. Testing y estrategia QA

| Nivel | Qué | Dónde |
|---|---|---|
| Unitario | Pestañas por rol y sección; `activeNav` para cada ruta de §12.1, incluidas las que no tienen pestaña | `apps/wapsell-remix/tests/nav-roles.test.ts` (hoy fija «Gestión de Inventario» en las líneas 53 y 76-78, y el total de 45 pestañas en la 49) |
| Unitario | Cada ruta del menú es una función del registro, una sola vez | `apps/api/src/platform-admin/usage/feature-registry.spec.ts` |
| Unitario | Redirecciones: ruta vieja → 301 con query y parámetros | Tests nuevos por ruta, como los de `_business.panel.productos.tsx` |
| Unitario | Rutas que se mueven | `tests/bulk-prices-route.test.ts`, `tests/identification.test.ts` |
| Unitario | INV-V07: columnas de costo según rol; mismas filas que la tabla | Tests nuevos en `apps/api/src/inventory/` |
| E2E | Navegar por las dos secciones con cada rol | `tests/e2e/` (hoy `products.spec.ts` abre `/panel/mercaderia`, que no se mueve) |
| Visual | Capturas en 1280, 1024 y 390 px de cada vista de §27.4 | `panel-layout` §10.4 |

Comando de la skill: `npx vitest run --pool=vmThreads` en `apps/wapsell-remix`, y los tests de la API con `jest` en `apps/api`.

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-PINV-01 | Con rol Gestor, la barra lateral muestra «Productos» e «Inventario» y no «Gestión de Inventario» |
| UAT-PINV-02 | Con rol Vendedor, Productos muestra Productos, Ofertas y Fotos; Inventario muestra Stock |
| UAT-PINV-03 | Abrir `/panel/inventario/conteo` marca la pestaña Conteo de Inventario |
| UAT-PINV-04 | Abrir un enlace viejo de cada ruta movida lleva a la nueva con los mismos filtros |
| UAT-PINV-05 | Inventario › Actividad muestra un ajuste de stock hecho en el momento |
| UAT-PINV-06 | Exportar con un filtro baja un Excel con las mismas filas que la tabla |
| UAT-PINV-07 | El Excel de un Gestor tiene costo; el permiso del Vendedor no llega a la pestaña |
| UAT-PINV-08 | En el celular (390 px) se llega a las dos secciones desde la barra inferior |
| UAT-PINV-09 | Hacer un arqueo de caja con relevo abre el arqueo de stock de ese turno, con la lista configurada |
| UAT-PINV-10 | Contar una diferencia no cambia el stock hasta que alguien con `INVENTORY_ADJUST` la aprueba |
| UAT-PINV-11 | Una diferencia sobre el umbral no se puede aprobar sin autorización |

## 36. Migración y compatibilidad

### 36.1 Base de datos

**Fases 0, 1 y 2: sin migración de esquema.** INV-V08 (si se aprueba) usa tablas que ya existen. **Fase 3, arqueo de turno: migración aditiva** (§19, D-PINV-10 A): una columna con valor por defecto y dos columnas nullables en `SesionInventario`. Es la clase de migración que el backlog pide con OK y backup del día (`01-SSD-BACKLOG-ROADMAP.md`). La única duda de datos es la serie de visitas de `UsoPantallaDiario` cuando cambia una ruta (D-PINV-07); la opción sugerida no toca datos.

### 36.2 Plan por fases

Cada fase en su PR desde `origin/main`. **Mergear a `main` despliega a producción en Hetzner**, así que el merge es del Owner (`panel-layout` §10.6). Wapsell sale el 2027-01-01: las fases 1 a 3 quedan para después (D-PINV-08).

| Fase | Qué | Archivos | Tests | Riesgo |
|---|---|---|---|---|
| **0 · Docs** | Este SSD aprobado; navegación actualizada en SSD-CAT-ALTA-001, SSD-INV-QR-001, SSD-CAT-FOTO-001, SSD-SRC-001 §7.2 y PLAN-PLT-USO-002; en `panel-layout`: §6.2 (tabla de tabs), `conformidad.md` (columna Sección) y DL-13 cerrada | Solo `docs/` y `.claude/skills/panel-layout/` | Ninguno | Nulo (no despliega código) |
| **1 · Menú en dos** (implementada, PR #887) | `allGroups` con los grupos `productos` e `inventario`; pestaña Conteo; eyebrows (BR-PINV-011, si DL-07 = A); registro de uso con los dos módulos y la función Conteo | `components/panel/AppShell.tsx`, las rutas de las dos secciones (solo el eyebrow), `platform-admin/usage/feature-registry.ts` | `nav-roles.test.ts`, `feature-registry.spec.ts` | Bajo: sin cambio de URLs ni de API |
| **2 · URLs** | Mover Etiquetas a `/mercaderia/etiquetas*` ; rutas viejas con 301; enlaces internos; registro de uso con rutas nuevas | Archivos de `app/routes/` (renombre + redirección), `inventario_.sesiones.tsx`, `mercaderia.tsx`, `mercaderia_.nuevo.tsx`, `feature-registry.ts` | `identification`, `nav-roles`, `feature-registry.spec`, tests de redirección | Bajo a medio: con D-PINV-01 B se mueven 3 rutas, todas de Etiquetas |
| **3 · Vistas nuevas** | INV-V06; INV-V07 con su endpoint y `STOCK_EXPORTADO`; INV-V08 si se aprueba; **INV-V09 arqueo de turno** con su migración aditiva (D-PINV-10) y el permiso de D-PINV-12; cada una especificada antes en SSD-INV-001 | Rutas nuevas, `inventory/`, `audit-catalog.ts`, `feature-registry.ts`, `schema.prisma` y una migración (arqueo), `canonical-permissions.ts` (D-PINV-12) | Tests nuevos de §34 | Medio a alto: endpoints nuevos, migración y permiso |

### 36.3 Tabla de redirecciones (fase 2, con D-PINV-01 B)

| URL vieja | URL nueva | Archivo que queda como redirección |
|---|---|---|
| `/panel/inventario/etiquetas` | `/panel/mercaderia/etiquetas` | `_business.panel.inventario_.etiquetas.tsx` |
| `/panel/inventario/etiquetas/:productoId` | `/panel/mercaderia/etiquetas/:productoId` | `_business.panel.inventario_.etiquetas_.$productoId.tsx` |
| `/panel/inventario/etiquetas/imprimir/:trabajoId` | `/panel/mercaderia/etiquetas/imprimir/:trabajoId` | `_business.panel.inventario_.etiquetas_.imprimir.$trabajoId.tsx` |

Ofertas y Precios no se mueven: con D-PINV-01 B ya viven bajo `/panel/mercaderia`, el prefijo de Productos. Importar de productos tampoco se mueve (D-PINV-04 B).

### 36.4 Rollback

Fase 1: revertir el PR deja el menú como hoy. Fase 2: revertir el PR devuelve las rutas viejas; las nuevas dejan de existir, así que un enlace nuevo guardado en ese intervalo daría 404 (riesgo bajo y acotado al intervalo).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Fase | Tratamiento |
|---|---|---|
| Un merge a `main` despliega a producción el día del lanzamiento | 1–3 | D-PINV-08: nada de código antes del 1/1 |
| Enlaces guardados, el manual y los avisos apuntan a URLs viejas | 2 | 301 con query (BR-PINV-005); enlaces internos actualizados |
| La serie de visitas se corta al cambiar la ruta | 2 | D-PINV-07 |
| La barra inferior del celular no entra con una sección más | 1 | Capturas en 390 px antes del merge (RNF-PINV-02) |
| Los SSD quedan con la navegación vieja y el próximo trabajo se apoya en ellos | 0 | Fase 0 antes del código |
| QR y etiquetas en Productos, pero sus acciones auditadas en el tema `stock` | 1 | Informado en §31: con D-PINV-05 B se ven en la Actividad de Inventario |
| Exportar sin límite cargue la base | 3 | Límite de filas y 422 (§17) |

| Riesgo del arqueo de turno | Tratamiento |
|---|---|
| Contar todo el stock en cada turno no es posible en un comercio con cientos de productos | Lista corta configurable (D-PINV-06 A) |
| El arqueo de stock demora el relevo de caja y la gente lo saltea | No bloqueante con aviso (D-PINV-09 A); el Owner ve en INV-V09 qué turnos no lo hicieron |
| Dar a los vendedores un permiso de ajuste | Permiso solo para contar (D-PINV-12 A); el ajuste sigue en `INVENTORY_ADJUST` (BR-PINV-017) |
| Ventas durante el conteo cambian el stock | Se guarda la cantidad del sistema al abrir; la diferencia se calcula contra esa foto, como en las sesiones de SSD-INV-QR-001 |

### 37.2 Decisiones

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PINV-01 | ¿En qué sección van Precios y Ofertas? | Inventario, como en el pedido inicial | Productos | Sección propia «Precios y ofertas» | **B APROBADA** por el Owner el 2026-12-31 15:08 UTC («van en producto»). Son del dominio Catálogo, piden `PRICING_CHANGE` y `PROMOTIONS_MANAGE` y se auditan como «Productos y precios» |
| D-PINV-02 | ¿Las URLs se mueven para coincidir con la sección? | No: solo el menú (fase 1) | Sí, en un PR aparte, con 301 que no se retira en el MVP | Todo bajo `/panel/productos/*` e `/panel/inventario/*`, revirtiendo el nombre de ruta «mercadería» de OR-B4-046 | **B**: primero el menú con riesgo bajo, después las URLs. C toca muchas más pantallas y la redirección de OR-B4-046 |
| D-PINV-03 | ¿Cómo se llama la sección de productos? | Productos | Mercadería | Catálogo | **A APROBADA** (APROBADA por el Owner el 2027-01-02 00:03 UTC («Aprobar las tres», sobre D-PINV-03, 04 y 05)). Es la palabra del Owner y el título de la pestaña. C choca con OR-B4-046, que llama Catálogo a lo que muestra la tienda. Con A, el comentario de `_business.panel.productos.tsx` («se llama Mercadería desde OR-B4-046») queda para actualizar |
| D-PINV-04 | ¿Qué hacen Importar y Exportar en Inventario? | Mover la importación y exportación de productos tal como están | La de productos queda en Productos; Inventario suma Exportar stock (INV-V07) y después Importar stock (INV-V08) | Una pestaña Importar en Inventario con las dos tarjetas (productos y stock), y Exportar stock | **B APROBADA** (APROBADA por el Owner el 2027-01-02 00:03 UTC («Aprobar las tres», sobre D-PINV-03, 04 y 05)). La planilla actual crea y edita productos y precios; no trae cantidades de stock, solo `stock_minimo` y `controla_vencimiento` (`product-import.ts:11-30`). En Inventario quedaría una importación que no carga stock |
| D-PINV-05 | ¿Qué muestra Actividad? | Una sola, en Inventario, con los dos temas | Una por sección: Productos con «Productos y precios», Inventario con «Stock» | Como hoy, solo «Productos y precios» | **B APROBADA** (APROBADA por el Owner el 2027-01-02 00:03 UTC («Aprobar las tres», sobre D-PINV-03, 04 y 05)). Los temas ya existen; es elegir el filtro. Hoy los movimientos de stock no se ven en ninguna Actividad |
| D-PINV-06 | ¿Qué productos se cuentan en el arqueo de turno? (El Owner definió el 2026-12-31 15:11 UTC que el arqueo es diario, en cada cambio de turno) | Una lista de control que elige el negocio (alto valor o alta rotación), guardada en `Empresa.configuracion.inventario` | La lista del conteo diario sugerido (`daily-count.ts`, 5 por día) más los vendidos en el turno | Todo el stock | **A**: contar todo en cada turno no es posible; una lista fija hace comparables los turnos. B cambia la lista cada día y no deja comparar |
| D-PINV-07 | ¿Qué pasa con la serie de visitas cuando cambia una ruta? | El registro acepta la ruta vieja como alias de la nueva y las suma | Migración de datos que reescribe `UsoPantallaDiario.pantalla` | Empezar la serie de cero con la ruta nueva | **A**: no toca datos de producción y conserva la serie |
| D-PINV-08 | ¿Cuándo se hace? | Fase 0 ahora; fases 1 a 3 después del lanzamiento | Fase 1 antes del 1/1 | Todo junto después de especificar la fase 3 | **A**: la fase 0 no despliega nada; la fase 1 antes del 1/1 cambia el menú de todos el día del lanzamiento |
| D-PINV-09 | ¿Cómo se liga el arqueo de stock al cambio de turno? | Al terminar el arqueo de caja con relevo, el panel lleva al arqueo de stock; no bloquea el relevo, pero queda «sin hacer» a la vista del Owner | Bloqueante: no se puede recibir la caja sin el arqueo de stock | Independiente de caja: un recordatorio por turno | **A**: no frena la caja el día que hay cola; deja el control visible |
| D-PINV-10 | ¿Dónde se guarda el arqueo? | Reutilizar `SesionInventario` y `ConteoInventario` con `tipo = ARQUEO_TURNO`, `arqueoCajaId` y `usuarioEntranteId` (migración aditiva) | Tabla nueva `ArqueoStock` con sus líneas | Reutilizar el conteo físico (`POST /inventario/conteos`) sin vínculo al turno, sin migración | **A**: reutiliza la aprobación y el ajuste que ya existen. C no permite saber de qué turno es cada diferencia, que es lo que pediste |
| D-PINV-11 | ¿Qué pasa con una diferencia? | Queda registrada; se ajusta al aprobarla quien tiene `INVENTORY_ADJUST`; sobre un umbral del negocio necesita autorización, como D-CASH-02 | Se ajusta sola al cerrar el arqueo | Solo se registra; el ajuste lo hace después un conteo o un inventario | **A**: es el mismo control que caja y que las sesiones de inventario |
| D-PINV-12 | ¿Quién cuenta en el arqueo, si los vendedores no tienen permisos de inventario? | Un permiso nuevo para contar sin ajustar (por ejemplo `INVENTORY_COUNT`) para Vendedor y Gestor; cambia la especificación de autorización | Usar `INVENTORY_MOVE`, hoy sin uso pero reservado para transferencias (D-INV-09 A) | Solo cuentan Owner, Admin o Gestor | **A**: quienes se pasan el turno son los que venden; C deja afuera el caso más común |

Decisiones de `panel-layout` que este SSD usa sin resolver: DL-07 (eyebrow, para BR-PINV-011), DL-08 (nombre de la primera tab) y DL-13 (que ya no aplica: Fotos tiene pantalla).

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-PINV-001, 002 | Pedido del Owner 2026-12-31; D-PROC-02 | P-PINV-01, 02 | — | Todas (§27.1) | `nav-roles.test.ts` |
| BR-PINV-003 | `AppShell.tsx:64-65` | P-PINV-01, 02 | Todos (§24.1) | Todas | `nav-roles.test.ts` por rol |
| BR-PINV-004 | `activeNav` | P-PINV-01, 02 | — | Pantallas sin pestaña | `nav-roles.test.ts` («picks the most specific screen») |
| BR-PINV-005 | `_business.panel.productos.tsx` | P-PINV-03 | — | Rutas de §36.3 | Tests de redirección (nuevos) |
| BR-PINV-006 | PLAN-PLT-USO-002 | — | — | Todas | `feature-registry.spec.ts` |
| BR-PINV-007 | OR-B4-041; D-PINV-05 | P-PINV-04 | `GET /auditoria/mercaderia` y `/auditoria/inventario` | INV-V06, CAT-V11 | `inventory-export-activity.test.tsx`; `ssd-src-001-buscar-productos` |
| BR-PINV-008 | D-SRC-05 A | P-PINV-05 | `GET /inventario/stock/exportar` | INV-V07 | `stock-export.spec.ts`; `ssd-src-001-buscar-productos` |
| BR-PINV-009 | `AUDITORIA_EXPORTADA` (precedente) | P-PINV-05 | ídem | INV-V07 | `stock-export.spec.ts`; `ssd-src-001-buscar-productos`; `feature-registry.spec.ts` |
| BR-PINV-010 | OR-B4-046 D8; D-INV-01 A | P-PINV-06 | `POST /inventario/carga-inicial/importaciones` | INV-V08 | Pendiente |
| BR-PINV-011 | DL-07 A de `panel-layout` | — | — | Todas | Revisión L2 |
| BR-PINV-012..017 | Pedido del Owner 2026-12-31 15:11 UTC; BR-CASH-017; D-CASH-02 | P-PINV-07 | §24.3 | INV-V09 | Nuevos (API y panel) |

## 39. Diagramas de secuencia

Navegación con el menú partido (fase 1):

```mermaid
sequenceDiagram
  participant U as Gestor
  participant S as AppShell
  participant H as PageHeader
  participant R as Ruta /panel/inventario/conteo
  U->>S: Abre /panel/inventario/conteo
  S->>S: navGroups(rol) filtra pestañas por roles
  S->>S: activeNav elige sección Inventario, pestaña Conteo
  S->>H: tabs de la sección Inventario
  R->>H: eyebrow «Inventario», título «Conteo físico»
  H-->>U: Encabezado, tabs y planilla
```

Exportar stock (fase 3):

```mermaid
sequenceDiagram
  participant U as Admin
  participant V as INV-V07
  participant A as API inventory
  participant AU as Auditoría
  U->>V: Elige filtros
  V->>A: GET /inventario/stock?filtros (vista previa)
  A-->>V: filas y totales
  U->>V: Descargar Excel
  V->>A: GET /inventario/stock/exportar?filtros
  A->>A: INVENTORY_VIEW, businessId, canSeeCost(rol)
  A->>AU: STOCK_EXPORTADO (filtros, filas)
  A-->>V: archivo .xlsx
  V-->>U: Descarga
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Qué modela | Tipo |
|---|---|---|
| [`SSD-PINV-001-bpmn/PINV-ciclo-mercaderia.bpmn`](SSD-PINV-001-bpmn/PINV-ciclo-mercaderia.bpmn) | El ciclo de un producto entre las dos secciones: alta, categoría y fotos, QR y etiqueta (Productos); entrada de stock, conteo o inventario por escaneo, diferencias, aprobación y actividad (Inventario) | Conceptual, no ejecutable. Dos carriles (Productos, Inventario), con DI para abrir en un visor |
| [`SSD-PINV-001-bpmn/PINV-arqueo-turno.bpmn`](SSD-PINV-001-bpmn/PINV-arqueo-turno.bpmn) | El arqueo de stock en cada cambio de turno: relevo de caja, conteo de saliente y entrante, diferencias, aprobación o autorización y ajuste | Conceptual, no ejecutable. Tres carriles (Turno saliente y entrante, Aprobación, Sistema), con DI |

Los procesos ejecutables de cada paso siguen en sus SSD: `SSD-CAT-001-bpmn/`, `SSD-INV-001-bpmn/`, `SSD-INV-QR-001-bpmn/` y `SSD-CAT-ALTA-001-bpmn/`.
