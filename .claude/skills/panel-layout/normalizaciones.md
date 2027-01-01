# Normalizaciones del panel — decisiones y backlog

**Base:** `main` en `bc24a4f` (2026-12-30), relevada para `panel-layout` v1.2; decisiones resueltas en v1.3 (2027-01-01). La evidencia por ruta está en [conformidad.md](conformidad.md).

Salvo DL-12, que va en un PR de código aparte, nada de esto cambia código todavía. Wapsell sale el 1/1, así que todo lo que toca pantallas queda propuesto para **después del lanzamiento**, salvo que el Owner pida adelantar algo.

## 1. Decisiones de layout (DL) — resueltas

Cada una cambia varias pantallas a la vez, por eso las decidió el Owner. **El 2027-01-01 el Owner aceptó las 13 con la opción sugerida** («Todas como sugeriste»). La columna **Resuelta** es la norma vigente; `SKILL.md` ya la incorpora.

| ID | Tema | Lámina v1.1 | Código en `main` | Opciones | Resuelta (2027-01-01) |
|---|---|---|---|---|---|
| DL-01 | Radios | 12 px tarjetas / 8 px controles | `--radius-card` 14 px / `--radius-control` 10 px, aplicados en 61 reglas | A. Pasar la norma a 14 / 10. B. Cambiar los tokens a 12 / 8 | **A**: los tokens son del DS 2.0 y del registro DSM; cambiarlos toca todo el panel y la tienda |
| DL-02 | Alto del header | 68–72 px | 64 px en < 1024; 72 px en ≥ 1024 | A. Aceptar 64 / 72. B. 72 en todos los anchos | **A**: en móvil la navegación está abajo y 64 px deja más lugar al contenido |
| DL-03 | Padding del contenido | 24 desktop / 16 tablet | 24 · 16 en < 1024; 32 · 40 en ≥ 1024 | A. Aceptar el código. B. Bajar a 24 en desktop | **A**: con `ws-page--wide` de 1440 px el aire de 40 px no recorta contenido |
| DL-04 | Breakpoints | 768 / 1280 | Shell: 640 / 1024 / 1280. Sueltos: 768, 900, 1100 | A. Canónicos 640 / 1024 / 1280 y migrar los sueltos. B. Agregar 768 a los canónicos | **A**: el shell ya cambia en 1024 y la grilla 7+5 en 1280 |
| DL-05 | Alto de filas de tabla | 52–60 px | ≈ 44 px (padding 12 + texto 13) | A. Norma 44–48 px para tablas densas. B. Llevar `.ws-table` a 52 px | **A**: Stock, Movimientos y Cobros son tablas largas de trabajo; 52 px suma scroll. Con B, conviene una variante `.ws-table--touch` solo para el POS |
| DL-06 | Icono del módulo en el encabezado | Obligatorio | `PageHeader` no tiene icono; ninguna vista lo muestra | A. Sacarlo de la norma. B. Agregar `icon` a `PageHeader`, tomado de `NavGroup.icon` | **A**: la sidebar y las tabs ya muestran el icono. B es un cambio chico si lo querés por marca |
| DL-07 | Eyebrow | Nombre del módulo | 5 criterios: sección (23), negocio (19), entidad (6), otros (12), ninguno (5) | A. Sección de la sidebar; en detalle, «Sección · identificador». B. Nombre del negocio en todas | **A** (§6.1 de la skill): el negocio ya está en el header global |
| DL-08 | Nombre de la primera tab | El nombre del módulo | Productos, Cobros, Equipo y Creadores no repiten el nombre de la sección | A. Permitir la entidad principal. B. Renombrar para que coincidan | **A**: «Productos» dice más que «Gestión de Inventario» |
| DL-09 | Dos sistemas de badges | — | `.ws-pill--*` (DS 2.0, con punto) y `.ws-chip--*` (anterior, con fondos saturados) | A. Estados solo con `StatusPill`; `.ws-chip` solo para filtros y el rol. B. Unificar todo en `.ws-chip` | **A**: `StatusPill` usa los tokens `--badge-*` del registro |
| DL-10 | Ancho de página | Contenido flex, mínimo 960 | `--wide` (1440) en vistas de trabajo; normal (1200) en formularios y detalle | A. Confirmar como norma. B. Todo `--wide` | **A**: ya es lo que hacen 61 de 65 vistas |
| DL-11 | Contenedores de dos columnas | Solo 7/5 | `.ws-workspace`, `.ws-columns` (2fr/1fr), `.ws-catalog--two` (1fr/400 px), `.ws-team` (360 px/1fr), `.ws-pos`, `.ws-brand` | A. Migrar `.ws-columns` y `.ws-catalog--two` a `.ws-workspace`; dejar exentos POS, Mensajería y el editor de Productos. B. Migrar todo | **A** |
| DL-12 | `/panel/negocios` | — | Pantalla de prueba con Tailwind y colores sueltos, sin entrada en la sidebar | A. Borrar la ruta. B. Rehacerla con el marco | **A**: no la enlaza nada |
| DL-13 | Tab «Fotos» de Gestión de Inventario | — | Apunta a `/panel/mercaderia/fotos`, que solo tiene `action` (subida de fotos). Al abrir la tab, la ruta no tiene pantalla | A. Sacar la tab. B. Apuntarla a Productos con el filtro que ya existe, `/panel/mercaderia?tienda=falta-foto` (`mercaderia.tsx:445`). C. Hacer la pantalla | **Resuelta sin cambio de código:** al 2027-01-01 la ruta ya tiene pantalla en `main` (SSD-CAT-FOTO-001, `PhotosPage`), que equivale a la opción C. La tab queda como está |

## 2. Backlog de normalizaciones (N)

Prioridad: **P1** afecta errores, accesibilidad o navegación; **P2** consistencia visible; **P3** deuda interna. Todo es para después del 1/1 salvo que se indique.

| ID | Prioridad | Qué | Dónde (evidencia) | Propuesta | Esfuerzo |
|---|---|---|---|---|---|
| N-01 | P1 | Sin `ErrorBoundary` en el panel: un error del loader muestra la página de error por defecto, sin el shell | `routes/_business.tsx` (no exporta `ErrorBoundary`; sí lo hacen `_platform.tsx`, `_customer.tsx`, `$lang.tsx`) | `ErrorBoundary` en `_business.tsx` con `.ws-card` y `.ws-alert`, textos para 403, 404 y error general | Chico |
| N-02 | P1 | `role="status"` (rompe el gate de Sonar según la skill) | `AppShell.tsx:538`, `BrandAi.tsx:128`, `ColorMixer.tsx:50`, `LocationEditor.tsx:118`, `OrderHistory.tsx:28`, `PriceHistory.tsx:19`, `SupplierDocumentLoader.tsx:720` | `<output>` o `ResultNote`; los avisos de error como `.ws-alert` | Chico |
| N-03 | P2 | Filtros armados a mano | `auditoria.tsx:46`, `caja_.cierres.tsx:43`, `cobros_.movimientos.tsx:66`, `reportes.tsx:57`, `ventas_.historial.tsx:120`, `ventas.tsx:518` | Agregar a `FilterBar` un rango de fechas (`desde` / `hasta`), un campo de texto o número y «Limpiar»; migrar esas vistas (Ventas POS después del 1/1) | Medio |
| N-04 | P2 | Paginación | `AuditEntries.tsx:53` (`.ws-audit-pager`, usado por Auditoría y Actividad). Listados que cargan todo sin paginar, a revisar: Productos (`mercaderia.tsx:72`), Equipo, Categorías, Ofertas, Precios, Catálogos base | `Pagination` + `panel-list`; en Productos, paginar la lista del editor | Medio |
| N-05 | P2 | Tonos de KPI | «Ticket promedio»: `red` en `ventas.tsx:235`, `orange` en `reportes.tsx`. Caja con 6 KPIs cuando el turno tiene ventas (`CashParts.tsx:68-79`) | Aplicar la tabla de §3.4 (promedio → `blue`); en Caja, juntar «Ventas del turno» con otra tarjeta o pasar «Movimientos» a la tabla | Chico |
| N-06 | P2 | Estados con `.ws-chip--*` y chips usados como «seleccionado» | 30 vistas; por ejemplo `mercaderia.tsx:563`, `:645-651`, `inventario.tsx:292-298`, `cobros.tsx:42`, `equipo`, `mi-legajo`, `plan`, `PurchasesPage`, `NonCashSummary`; filtros en `mercaderia.tsx:434-458`; el rol en `AppShell` usa `ws-chip--success` | Estados → `StatusPill` con el tono de §3.4. Filtros → `.ws-chip` con `aria-current` y un estilo de activo propio (puede usar `--filter-on-bg` / `--filter-on-ink`, que ya existen en `wapsell.css`). Rol → `.ws-pill--muted` o un estilo neutro | Medio |
| N-07 | P2 | Eyebrow (según DL-07) | Ver columna Eyebrow de la matriz | Opción A: `PageHeader` toma por defecto la etiqueta de la sección activa (`activeNav`) y la ruta solo la pisa en detalle | Chico |
| N-08 | P2 | Pantallas fuera del marco de página | `roles.tsx` y `pedidos-wapsell.tsx` sin `.ws-page`; `mercaderia_.nuevo.tsx:416` y `ventas_.$id.tsx:122` con encabezado propio | Envolver en `.ws-page`; pasar a `PageHeader` (el comprobante de Ventas después del 1/1) | Chico |
| N-09 | P1 | Foco visible con cuatro criterios distintos | `a.ws-kpi` usa `--text-primary` (`panel.css:1255`), `.ws-inicio__card` usa `--action-primary` (`wapsell.css:853`), otros `--border-focus`; tabs, nav, paginador y chips quedan con el foco del navegador | Una regla común `:focus-visible { outline: 2px solid var(--border-focus); outline-offset: 2px }` para enlaces y botones del panel | Chico |
| N-10 | P3 | Tipografía sin tokens | 10 tamaños de letra sueltos en `panel.css` (10, 11, 12, 13, 14, 15, 16, 24, 28, 32 px) | Tokens `--font-size-{2xs,xs,sm,md,lg,xl,2xl}` en `wapsell.css` (+ snapshot DSM) y migración gradual; eliminar 10, 15 y 28 px | Medio |
| N-11 | P3 | Contenedores de dos columnas (según DL-11) | `.ws-columns` en 11 vistas, `.ws-catalog--two` en Clientes y Creadores | Migrar a `.ws-workspace` y borrar las reglas que queden sin uso | Medio |
| N-12 | P3 | Radios y espacios con números sueltos | `border-radius` en px: 12 (5), 8 (3), 6 (4), 16 (2), 10 (2), 999 (9). `gap` fuera de la escala: 2, 3, 6, 10, 14, 20 px | Pasar a `--radius-*` y `--space-*`; si 6 px hace falta, agregar `--space-6` al registro | Chico |
| N-13 | P3 | Helpers de formato duplicados | `qty()` en 5 rutas de inventario (`inventario.tsx:122`, `inventario_.conteo.tsx:77`, `inventario_.carga-inicial.tsx:58`, `inventario_.sesiones_.$sesionId.tsx:132`, `…_.diferencias.tsx:47`); `pesos()` en `creadores.tsx:88`; fechas con `toLocaleString` en Etiquetas e Inventarios | `formatQty` y `formatDate` en `~/utils/format`; `formatMoney` en Creadores | Chico |
| N-14 | P3 | `--nav-active-bg` mezcla en `srgb`; el resto del registro usa `oklch` | `panel.css:19` | Pasar a `oklch` (verificar contraste) | Chico |
| N-15 | P3 | `style` en línea | `reportes.tsx:225`, `_index.tsx:205`, `ColorMixer.tsx:51` | Están bien: son valores que salen de datos. Queda como regla en §3.3 | — |
| N-16 | P3 | Breakpoints sueltos (según DL-04) | `@media` en 768, 900 y 1100 px (`.ws-pos`, `.ws-team`, `.ws-brand`, `.ws-columns:has(.ws-table--list)`, `.ws-return-lines`) | Llevarlos a 1024 o 1280 | Chico |
| N-17 | P3 | `/panel/negocios` (según DL-12) | `routes/_business.panel.negocios.tsx` | Borrar la ruta | Chico |
| N-18 | P1 | Sin señal de carga en 22 vistas y sin indicador global | Ver L14 en la matriz; `AppShell.tsx` no usa `useNavigation` | Una barra de progreso fina bajo el header en `AppShell` mientras `navigation.state !== 'idle'`; cubre todas las vistas de una vez | Chico |
| N-19 | P3 | Las tabs de sección miden 1200 px aunque la página sea `--wide` (1440 px) | `.ws-sectabs { max-width: 1200px }` (`panel.css:164`) | Que las tabs tomen el ancho de su `.ws-page` | Chico |
| N-20 | P3 | Etiqueta de tab larga | «Configuración · Mercado Pago y CUIT» (`AppShell.tsx`) | «Configuración» o «Mercado Pago» | Chico |

## 3. Orden sugerido después del 1/1

1. N-01, N-18 y N-02: errores, carga y Sonar, en un PR chico que no cambia el diseño.
2. DL-01 a DL-13: resueltas por el Owner el 2027-01-01 y pasadas a la skill (v1.3). Queda borrar `/panel/negocios` (DL-12).
3. N-09 y N-05: foco y tonos.
4. N-06 y N-07: estados y eyebrow, módulo por módulo junto con N-08.
5. N-03 y N-04: `FilterBar` con fechas y paginación.
6. N-10 a N-17 y N-19 a N-20: deuda de CSS y helpers.

Cada PR sale de `origin/main`, actualiza la fila del módulo en [conformidad.md](conformidad.md) y adjunta capturas en 1280, 1024 y 390 px.
