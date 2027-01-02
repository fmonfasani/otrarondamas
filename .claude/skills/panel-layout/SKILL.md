---
name: panel-layout
description: Marco estándar de layout del panel admin de Wapsell (Admin Web v1.3, lámina «Vista Caja» + lo que ya implementa el frontend). Usar al crear, rediseñar, revisar o auditar cualquier pantalla de un módulo del panel (`apps/wapsell-remix/app/routes/_business.panel.*`): header global, sidebar, encabezado del módulo, tabs, KPIs, sub-tabs de estado, filtros, espacio de trabajo listado+detalle, tablas, estados, colores, tokens, tipografía y responsive. También con «/panel-layout <módulo>», «normalizá la vista de X», «¿cumple el marco?».
---

# Marco estándar — Vista de módulo del panel admin (v1.3)

**Qué cambió respecto de v1.1 (2026-12-17):** v1.2 (2026-12-30) incorpora lo que el frontend ya resolvió en `main` (`bc24a4f`): el catálogo real de componentes y clases, los tokens del Design System 2.0, la semántica de colores de KPIs y estados, los anchos de página y las reglas de estados de carga, vacío y error. Donde la lámina y el código no coincidían, la diferencia se planteó como **decisión de layout (DL-xx)**.

**v1.3 (2027-01-01):** el Owner aceptó las 13 decisiones DL-01…DL-13 con la opción sugerida. Las medidas, anchos, breakpoints y reglas de esta skill ya son la norma vigente; donde contradicen la lámina, manda esta skill. El detalle de cada decisión está en [normalizaciones.md](normalizaciones.md).

Archivos de esta skill:

| Archivo | Para qué |
|---|---|
| [marco-estandar-caja-v1.1.png](marco-estandar-caja-v1.1.png) | Lámina de referencia (módulo Caja). Sigue siendo la norma de **estructura y jerarquía**; las medidas que valen son las de §3.1 |
| [conformidad.md](conformidad.md) | Matriz de conformidad por módulo y ruta, medida sobre `main` |
| [normalizaciones.md](normalizaciones.md) | Decisiones de layout resueltas (DL-01…DL-13) y backlog de normalizaciones (N-01…N-20) |

Jerarquía de fuentes cuando algo no coincide:
1. Una decisión del Owner registrada (DL-xx, D-xx de un SSD).
2. Esta skill, para medidas, anchos, breakpoints, colores y componentes.
3. La lámina, para estructura, orden y jerarquía (§1, §2).
4. Los tokens de `app/styles/wapsell.css` (`:root`), para valores de color, radio, espacio y tipografía.
5. El código existente, como evidencia AS-IS. Nunca es norma solo por existir.

## Modos de uso

| Modo | Disparador | Qué hacés |
|---|---|---|
| **Construir** | «hacé la vista de X», pantalla nueva | Armás la ruta con el esqueleto de §4 y los componentes de §5 |
| **Normalizar** | «normalizá X», «pasá X al marco» | Auditás (§8) y corregís solo lo que viola el marco, sin cambiar lógica |
| **Auditar** | «¿cumple el marco?», revisión de PR | Solo informás el checklist §8 con evidencia (archivo:línea); no editás |

Argumento: nombre del módulo o ruta (`caja`, `ventas`, `_business.panel.pedidos.tsx`). Si falta, preguntá cuál.

---

## 1. Anatomía de la vista (de arriba hacia abajo)

```
┌──────────── Header global (fijo; 64 px en < 1024, 72 px en ≥ 1024; --surface-card) ────────────┐
│ «  [logo] wapsell.        Negocio / Sección                         🔔  [Rol]  (Avatar)         │
├──────────┬──────────────────────────────────────────────────────────────────────────────────────┤
│ Sidebar  │ ① Encabezado del módulo: EYEBROW · Título · descripción │ selectores · acción principal│
│ (≥ 1024) │ ② Tabs del módulo (≈ 48 px, indicador abajo)                                           │
│ 248 px   │ ③ KPIs: 4–5 tarjetas de igual altura (88 px con los tokens actuales)                   │
│ 64 px    │ ④ Sub-tabs / franja de estado (opcional)                                               │
│ cerrada  │ ⑤ Espacio de trabajo `.ws-workspace`                                                   │
│ --bg-    │    ┌── Listado / tabla 7fr ──────────────┐ 16px ┌── Detalle / contexto 5fr ────────────┐│
│ default  │    │ título · FilterBar                   │      │ título ··· · datos · totales · acciones││
│          │    │ tabla · Pagination                   │      │                                        ││
│          │    └──────────────────────────────────────┘      └────────────────────────────────────────┘│
└──────────┴──────────────────────────────────────────────────────────────────────────────────────┘
  < 1024 px: la sidebar pasa a una barra inferior fija de iconos y el contenido va en una columna.
  Contenido: `.ws-page` (máx. 1200 px) o `.ws-page.ws-page--wide` (máx. 1440 px), 24 px entre bloques.
```

## 2. Las 10 reglas de normalización (obligatorias)

1. **Header global único y fijo en toda la app** (`AppShell`): a la izquierda, colapsar/expandir y el logo; en el centro, negocio y sección; a la derecha, avisos, el rol (pill) y el avatar. Ningún módulo dibuja su propio header global.
2. **Sidebar fija debajo del header** en ≥ 1024 px: 248 px abierta, 64 px cerrada, fondo `--background-default`. La navegación es la misma en todos los módulos; el ítem activo usa `--nav-active-bg` y el icono en `--action-primary`. En < 1024 px es una barra inferior de iconos.
3. **El encabezado del módulo va antes de las tabs**, siempre con `PageHeader`: eyebrow, título, descripción de una línea y, a la derecha, los selectores contextuales (Local, Caja, Fecha…) y la acción principal. El encabezado no lleva icono: el icono del módulo ya está en la sidebar y en las tabs (DL-06).
4. **Las tabs del módulo van siempre antes de las tarjetas de KPIs.** Las coloca `PageHeader`; la ruta no las dibuja.
5. **KPIs**: entre 4 y 5 tarjetas de igual altura con `KpiCards`. Cada tarjeta lleva un `IconContainer` con tono, el valor grande y una etiqueta corta. El tono sigue la semántica de §3.4.
6. **Los filtros van después de los KPIs**, y después de las sub-tabs de estado cuando existan. Se usa `FilterBar`.
7. **Tabla o listado y detalle dentro de un mismo marco**: `.ws-workspace`, 7fr / 5fr desde 1280 px.
8. **No duplicar la navegación global como tabs.** Las tabs solo representan secciones internas del módulo.
9. **No mover el navbar ni la estructura según el módulo.** La estructura y la jerarquía se mantienen en todas las vistas.
10. **Inicio queda fuera de esta plantilla**: tiene su propio diseño y widgets. Mensajería, el POS de Ventas y la pantalla del repartidor también son exenciones de estructura (§9).

## 3. Medidas, grilla, tokens y colores

### 3.1 Medidas

Estas son las medidas vigentes. En código nuevo usá siempre el token o la clase común de la columna **Construí con**, nunca el número suelto: si un valor cambia, cambia el token y todas las pantallas lo siguen.

| Elemento | Norma | Construí con | Dónde está | Origen |
|---|---|---|---|---|
| Header global | 64 px en < 1024; 72 px en ≥ 1024 | `--panel-toolbar-h` | `panel.css:16`, `:190` | DL-02 |
| Sidebar abierta / cerrada | 248 / 64 px | `--panel-rail-w`, `--panel-rail-closed-w` | `panel.css:17-18` | Lámina |
| Padding del contenido | 24 · 16 px en < 1024; 32 · 40 px en ≥ 1024 | `.ws-panel__main` (no lo redefinas) | `panel.css:128`, `:225` | DL-03 |
| Ancho máximo del contenido | 1200 px (`.ws-page`) o 1440 px (`.ws-page--wide`), según §3.2 | `.ws-page`, `.ws-page--wide` | `panel.css:264`, `:589` | DL-10 |
| Separación entre bloques | 24 px | `.ws-page` | `panel.css:264` | Código |
| Tabs (altura) | ≈ 48 px | `--tabs-*` | `panel.css:161-187` | Lámina |
| Tarjeta KPI | 88 px | `--metric-card-*` | `wapsell.css` | Lámina |
| Filtros y controles | 48 px | `FilterBar`, `.ws-button` (`--button-min-height`) | `wapsell.css` | Lámina |
| Filas de tabla | 44–48 px (tablas densas) | `.ws-table` | `panel.css:361` | DL-05 |
| Radio de tarjetas / controles | 14 / 10 px | `--radius-card`, `--radius-control` | `wapsell.css` | DL-01 |
| Borde | 1 px | `--border-default` | `wapsell.css` | Lámina |
| Gutter entre columnas | 16 px | `.ws-workspace`, `.ws-kpis` | `panel.css` | Lámina |

### 3.2 Grilla y anchos de página

- **Listado + detalle** (DL-11): `.ws-workspace` (7 + 5), una sola columna debajo de 1280 px. Es la única clase de dos columnas para vistas nuevas. Los contenedores propios que existen (`.ws-columns`, `.ws-catalog--two`, `.ws-team`) se migran a `.ws-workspace` (N-11), salvo las exenciones de §9.
- **KPIs**: `.ws-kpis`, una fila de 4 o 5 tarjetas del mismo ancho (`auto-fit`, mínimo 210 px).
- Un módulo sin panel de detalle usa todo el ancho para el listado; no inventa un panel vacío.
- **Ancho de página** (DL-10):
  - `ws-page ws-page--wide` (1440 px) para vistas de trabajo: listados, tableros, tablas con detalle.
  - `ws-page` (1200 px) para formularios, ajustes, perfiles y el detalle de una entidad (pedido, venta, devolución, movimiento).
- Toda pantalla del panel envuelve su contenido en `.ws-page`. No uses un fragmento suelto: hoy fallan `roles` y `pedidos-wapsell` (N-08).

### 3.3 Tokens (Design System 2.0)

Fuente única: el `:root` de `app/styles/wapsell.css`. El registro DSM de la API (`apps/api/src/design-system/design-tokens.snapshot.ts`) es una copia generada. Si agregás o cambiás un token en `wapsell.css`, corré `node scripts/dsm-snapshot.mjs` desde `apps/api`, porque el test `DSM-AC-01` exige que sean iguales. Los tokens propios del panel (`--panel-*`, `--nav-active-bg`) viven en `.ws-panel` de `panel.css`.

| Uso | Token |
|---|---|
| Lienzo y sidebar | `--background-default` (`--background-canvas`), `--background-subtle` |
| Superficie de tarjetas, header y tablas | `--surface-card` (`--surface-default`) |
| Texto | `--text-primary`, `--text-secondary`, `--text-muted` |
| Bordes | `--border-default`, `--border-subtle`, `--border-strong`; foco `--border-focus` |
| Acento / acción primaria | `--action-primary`, `--action-primary-hover`, `--button-primary-*` |
| Acción secundaria / informativa | `--action-secondary`, `--button-secondary-*` |
| Ítem de nav activo | `--nav-active-bg` |
| Tabs | `--tabs-padding-*`, `--tabs-font-size`, `--tabs-indicator`, `--tabs-active-bg` |
| KPIs | `--metric-card-*`, `--icon-container-*`, `--tone-{blue,orange,green,red,yellow}-{bg,fg}` |
| Estados (pills) | `--badge-{success,warning,info,danger,muted}-{bg,fg}`, `--badge-dot-size` |
| Etiquetas que elige el usuario | `--label-{gris,rojo,naranja,amarillo,verde,celeste,azul,violeta}-{bg,ink,dot}` |
| Espacios | `--space-{0,4,8,12,16,24,32,48}` |
| Radios | `--radius-small` 6, `--radius-control` 10, `--radius-card` 14, `--radius-modal` 20, `--radius-pill` 28, `--radius-button` 999 |
| Layout | `--panel-toolbar-h`, `--panel-rail-w`, `--panel-rail-closed-w` |
| Tipografía | `--font-sans` (Inter) |

Reglas:
- **Sin hex ni rgb en rutas, componentes ni `panel.css`.** Hoy `panel.css` no tiene ninguno; mantenelo así. La única excepción son los valores que se pintan en un `<canvas>` (por ejemplo, `ProductPhotos.tsx`).
- **Las mezclas de color van con `color-mix(in oklch, …)`**, como el resto del registro.
- **`style={{…}}` solo para valores que salen de datos**: el alto de una barra, el ancho de un progreso, el color que eligió el usuario. Nunca para color, espacio o radio fijos.
- **No hay modo oscuro.** No agregues `prefers-color-scheme` en una pantalla suelta; si se decide, entra por tokens.
- **Nada de Tailwind en el panel.** El panel usa clases `ws-*`. El único caso, la pantalla de prueba `/panel/negocios`, se borra (DL-12).

### 3.4 Semántica de color (KPIs y estados)

El color nunca es la única señal: la etiqueta o el texto llevan el significado.

**Tonos de KPI** (`Kpi.tone`), tomados de lo que ya usan Caja, Pedidos, Inventario, Devoluciones y Entregas:

| Tono | Significa | Ejemplos en `main` |
|---|---|---|
| `blue` | Volumen o total del período; el dato principal | Pedidos hoy, Clientes, Productos activos, Monto inicial |
| `green` | Resultado bueno, ingreso, completado | Ingresos, Entregadas, Coinciden, Reembolsadas |
| `orange` | Pendiente o en curso; pide seguimiento | Por confirmar, Por cobrar, Por asignar, Contando ahora |
| `red` | Problema, egreso o pérdida | Egresos, Con inconveniente, Alertas de stock, Unidades que faltan |
| `yellow` | A revisar o a aprobar | Por aprobar, Efectivo esperado, Con vencimiento |
| `neutral` | Conteo informativo, sin juicio | Movimientos, Borradores, Sin publicar |

Un promedio o un indicador neutro no va en rojo ni en naranja. Hoy «Ticket promedio» es rojo en Ventas y naranja en Reportes (N-05).

**Estados** (`StatusPill`, tonos de `.ws-pill--*`). Todo estado de negocio usa `StatusPill`; `.ws-chip` queda solo para filtros rápidos y el rol (DL-09):

| Tono | Uso |
|---|---|
| `success` | Terminado bien: Entregado, Cobrado, Activo, OK, Aprobado |
| `warning` | Pendiente o con atención: Por confirmar, Stock bajo, Falta foto |
| `secondary` | Informativo o en curso: En preparación, En camino, Todo reservado |
| `danger` | Error, rechazo, suspensión, cancelado |
| `muted` | Inactivo, borrador, sin publicar, sin stock |

El mismo estado de negocio usa el mismo tono en todas las pantallas. Por ejemplo, «Sin publicar» es `muted` en Mercadería y en cualquier otra vista.

### 3.5 Tipografía

Familia única: `--font-sans`. Esta es la escala que ya usa el panel (todavía sin tokens, N-10):

| Rol | Tamaño | Peso | Clase |
|---|---|---|---|
| Título de página | 32 px, interlineado 1.1, tracking −1 px | 700 | `.ws-page__title` |
| Valor de KPI | `clamp(18px, 1.45vw, 24px)` | 700 | `.ws-kpi__value` |
| Título de tarjeta | 16 px | 600 | `.ws-card__title` |
| Texto base, tabs, filtros | 14 px | 400 / 600 | — |
| Celdas de tabla | 13 px | 400 | `.ws-table` |
| Etiqueta de KPI y pills | 12–14 px | 500–600 | `--metric-card-label-size`, `--badge-pill-font-size` |
| Eyebrow y encabezado de tabla | 11 px, tracking 0.5–1 px | 600 | `.ws-page__eyebrow`, `.ws-table thead th` |

No agregues tamaños nuevos (hoy también hay 10, 15 y 28 px sueltos). Si falta uno, se propone en N-10.

### 3.6 Montos, cantidades y fechas

- Montos con `formatMoney` (`~/utils/format`), con separador de miles argentino (`$ 1.482.900`), en celdas con `className="is-num"` (alineado a la derecha, sin corte). Cuando la columna mezcla signos, los positivos llevan `+ $` en verde y los negativos `- $` en rojo.
- Fechas y horas con `formatDateTime` y `formatTime`. No uses `toLocaleString` suelto en una ruta.
- Cantidades de stock con decimales: hoy cada ruta de inventario tiene su propio `qty()`, que va a un helper común (N-13).

## 4. Esqueleto de una ruta de módulo

```tsx
// apps/wapsell-remix/app/routes/_business.panel.<modulo>.tsx
export const handle = { pageHeader: true }; // AppShell no dibuja las tabs por segunda vez

export default function ModuloPage() {
  const navigation = useNavigation();
  return (
    <div className="ws-page ws-page--wide">              {/* §3.2: --wide para vistas de trabajo */}
      <PageHeader                                         // ① encabezado + ② tabs (las coloca debajo)
        eyebrow="Caja"                                    // §6.1: la etiqueta de la sección en la sidebar
        title="Caja"
        lead="Controlá la apertura, movimientos y cierre de caja de tu negocio."
        selectors={<>{/* Local ▾  Caja ▾  Fecha ▾ */}</>}
        action={<Link className="ws-button ws-button--primary" to="nuevo">Nuevo movimiento</Link>}
      />
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}
      <KpiCards label="Resumen de caja" items={kpis} />   {/* ③ 4–5 tarjetas, tonos de §3.4 */}
      {/* ④ franja o sub-tabs de estado (opcional) */}
      <div className="ws-workspace">                      {/* ⑤ 7 + 5 */}
        <section className="ws-card" aria-busy={navigation.state === 'loading'}>
          <h2 className="ws-card__title">Movimientos de caja (Hoy)</h2>
          <FilterBar search={search} selects={selects} />
          {page.total === 0 ? (
            <p className="ws-empty"><b>Todavía no hay movimientos.</b> Aparecen acá cuando registrás uno.</p>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table">{/* <thead>; montos en .is-num; estados con StatusPill */}</table>
            </div>
          )}
          <Pagination page={page} noun="movimientos" />
        </section>
        <aside className="ws-card">
          {/* título + menú «…», datos clave, totales, acciones al pie */}
        </aside>
      </div>
    </div>
  );
}
```

## 5. Componentes y clases que se reutilizan (no crear duplicados)

| Pieza | Usá | No uses |
|---|---|---|
| Header global, sidebar y tabs de sección | `components/panel/AppShell.tsx` (`navGroups`, `SectionTabsContext`) | Un header propio en la ruta |
| Encabezado del módulo + tabs | `PageHeader` (`PageParts.tsx`) con `handle.pageHeader`; `SectionTabs` solo si la ruta conserva su propio marcado | `ws-page__head` a mano (hoy: `mercaderia/nuevo`, `ventas/$id`) |
| KPIs | `KpiCards`, `MetricCard`, `IconContainer` | `.ws-stats` / `.ws-stat` en vistas nuevas |
| Filtros | `FilterBar` (búsqueda + selects) | `.ws-audit-filters`, `.ws-report-filters` o un `<Form className="ws-filters">` a mano. Si te falta un rango de fechas, se agrega a `FilterBar` (N-03) |
| Filtros rápidos tipo chip | `.ws-chip` como `Link`, con `aria-current` en el activo | `.ws-chip--secondary` como marca de «seleccionado» (N-06) |
| Paginación | `Pagination` + `~/utils/panel-list` | `.ws-audit-pager` (N-04) |
| Estados de negocio | `StatusPill` (`.ws-pill--*`) | `.ws-chip--*` para estados (N-06) |
| Etiquetas que elige el usuario | `.ws-label--{color}` | Pills de estado |
| Tarjeta o panel | `.ws-card`, `.ws-card__head`, `.ws-card__title` | Bordes y fondos propios |
| Listado + detalle | `.ws-workspace` | `.ws-columns`, `.ws-catalog--two`, `.ws-team` (N-11) |
| Tabla | `.ws-table` dentro de `.ws-table-wrap`; `.is-num`; `tr.is-selected` | Tablas sin `<thead>` |
| Botones | `.ws-button.ws-button--primary`, `--secondary`, `--outline`, `--auto`; `.ws-icon-button` con `aria-label` | Botones con estilos propios |
| Formularios | `.ws-field`, `.ws-field__control`, `.ws-settings-fields`, `.ws-checkbox`, `.ws-radio` | Inputs sin `<label>` |
| Resultado de una acción | `ResultNote` (éxito como `<output>`, error como `role="alert"`) | `role="status"`: rompe Sonar y hoy está en 7 componentes (N-02) |
| Vacío | `.ws-empty` con una línea en `<b>` y qué hacer | Tablas vacías sin texto |
| Error parcial de carga | `settle()` en el loader y `.ws-alert` en la tarjeta afectada | Tirar toda la página por un dato secundario |
| Ejemplos de referencia | Caja (`CashParts.tsx`) e Inventario por escaneo (`_business.panel.inventario_.sesiones*.tsx`) | — |

Antes de usarlos, leé sus props actuales. Si falta una pieza común, verificá primero que no exista con otro nombre (`grep -n "grid-template-columns" app/styles/panel.css`). Recién después agregala **una sola vez** en `panel.css` y en `PageParts.tsx`, nunca dentro de una ruta.

## 6. Encabezado y tabs por módulo

### 6.1 Eyebrow y título (DL-07)

Hoy conviven cinco criterios de eyebrow (ver [conformidad.md](conformidad.md)): el nombre de la sección, el nombre del negocio, la entidad, «Sección · Subsección» y textos sueltos. La regla es:

- **Vista principal o tab de un módulo:** el eyebrow es la etiqueta de la sección en la sidebar (`NavGroup.label`): «Pedidos», «Caja», «Productos», «Inventario», «Pasarelas de pago».
- **Detalle de una entidad:** el eyebrow es la sección más el identificador, por ejemplo «Pedidos · Nº 1234» o «Ventas · Devolución 0007». El título es el nombre de la entidad (cliente, producto).
- **El nombre del negocio no va en el eyebrow**, porque ya está en el header global.
- Escribilo en minúscula normal: `PageHeader` lo pasa a mayúsculas. No escribas «REPORTES» ni «MERCADERÍA» a mano.
- La descripción (`lead`) es una sola línea en voz activa que dice qué se hace en la vista.

### 6.2 Tabs

- Las tabs son **secciones internas** del módulo: cada una es una ruta hermana (`_business.panel.caja_.movimientos.tsx`), no un estado local. Así el link se puede compartir y el botón Atrás funciona.
- Estas son las tabs reales en `main` (`AppShell.tsx`, `allGroups`):

| Sección | Tabs |
|---|---|
| Pedidos | Pedidos · Pedidos en vivo · Entregas · Transferencias |
| Clientes | Clientes · Cuenta corriente |
| Ventas | Ventas · Historial · Devoluciones |
| Caja | Caja · Movimientos · Arqueo · Cierres |
| Productos | Productos · Etiquetas y QR · Categorías · Ofertas · Combos · Precios · Fotos · Importar · Actividad |
| Inventario | Stock · Conteo · Inventarios · Exportar · Actividad |
| Compras | Compras · Proveedores · Sugerencia · Comparar · A pagar · Facturas y remitos |
| Colaboradores | Equipo · Mi legajo · Roles y permisos |
| Pasarelas de pago | Cobros · Reembolsos · Configuración · Mercado Pago y CUIT |
| Red | Creadores · Favoritos · Atribución · Campañas |
| Reportes | Reportes · Auditoría |
| Ajustes | Ajustes · Tu marca · Tu plan · Pedidos a Wapsell |

- La primera tab es la vista principal del módulo (con `end: true` cuando otra tab comparte su prefijo). Su etiqueta puede ser el nombre del módulo o la entidad principal (Productos, Cobros, Equipo, Creadores) (DL-08).
- Las etiquetas son cortas, de 1 a 3 palabras. «Configuración · Mercado Pago y CUIT» es la que falta acortar (N-20).
- Cada tab se oculta según los roles que la pueden ver (`roles` en el ítem). Una sección sin tabs para el rol no se muestra.
- **Cada tab abre una pantalla.** Al relevar v1.2, «Fotos» apuntaba a una ruta sin pantalla; SSD-CAT-FOTO-001 ya le hizo su pantalla en `main` (`_business.panel.mercaderia_.fotos.tsx`, `PhotosPage`) (DL-13).
- Nunca repitas como tab un ítem de la sidebar (regla 8).
- Los filtros rápidos dentro de una vista (por ejemplo, «Activos / Inactivos» en Productos) no son tabs: van como chips de filtro (§5), no con `.ws-tabs` ni `.ws-sectabs`.

## 7. Responsive

Breakpoints oficiales: 640, 1024 y 1280 px (DL-04):

| Ancho | Comportamiento |
|---|---|
| **< 640 px** | Ajustes de móvil chico: columnas a una y textos más cortos |
| **< 1024 px** | Header de 64 px; navegación en barra inferior fija de iconos; contenido en una columna con padding de 16 px; KPIs que se acomodan solos (`auto-fit`, mínimo 210 px por tarjeta); tablas con scroll horizontal dentro de `.ws-table-wrap`. La página nunca hace scroll horizontal |
| **≥ 1024 px** | Header de 72 px; sidebar a la izquierda (248 / 64 px); padding del contenido de 32 · 40 px |
| **≥ 1280 px** | `.ws-workspace` en 7 + 5, con listado y detalle lado a lado |

No agregues otros breakpoints. Los sueltos que quedan (768, 900 y 1100 px) se llevan a 1024 o 1280 (N-16).

Accesibilidad mínima:
- las tabs son un `<nav>` con `aria-current="page"` (ya lo hace `AppShell`);
- los botones de solo icono llevan `aria-label`;
- el foco se ve con `outline: 2px solid var(--border-focus); outline-offset: 2px` (N-09);
- el contraste es AA (el registro DSM lo valida para los tokens editables);
- `KpiCards`, `FilterBar` y `Pagination` tienen nombre accesible (ya lo traen);
- no uses `role="status"`: el éxito va con `<output>` (`ResultNote`).

## 8. Checklist de conformidad (auditar / normalizar)

Informá cada punto como ✅ / ❌ / N/A, con la evidencia (`archivo:línea`):

| # | Punto | Cómo se verifica |
|---|---|---|
| L1 | Usa el `AppShell` sin alterar header ni sidebar | La ruta cuelga de `_business.panel` y no redefine la navegación |
| L2 | Encabezado con `PageHeader`, eyebrow según §6.1, título, descripción y, si hay, selectores y acción | Exporta `handle.pageHeader` |
| L3 | Las tabs van justo debajo del encabezado y antes de los KPIs | El orden en el JSX |
| L4 | Las tabs son secciones internas, no duplican la sidebar y cada una abre una pantalla | Se compara con `allGroups` |
| L5 | Tiene 4–5 KPIs de igual altura, con los tonos de §3.4 | `KpiCards` con 4 o 5 ítems |
| L6 | La franja o sub-tabs de estado, si existe, va entre los KPIs y los filtros | El orden en el JSX |
| L7 | Los filtros van después de los KPIs y del estado, con `FilterBar` | `FilterBar` en esa posición |
| L8 | Listado y detalle en `.ws-workspace` | La clase del contenedor |
| L9 | Las tablas tienen `<thead>`, montos en `.is-num`, acciones «…» al final, dentro de `.ws-table-wrap` | El marcado |
| L10 | Paginación con «Mostrando X–Y de N» | Usa `Pagination` |
| L11 | Solo tokens, sin hex ni medidas sueltas fuera de §3 | `grep -nE "#[0-9a-fA-F]{3,6}\|[0-9]+px"` en la ruta, sus componentes y su bloque de CSS |
| L12 | Radios y bordes con `--radius-card`, `--radius-control` y `--border-default` | CSS |
| L13 | Responsive de §7 | Prueba con el navegador en 1280, 1024 y 390 px |
| L14 | Estados de carga, vacío, error y éxito presentes | `useNavigation` / `useFetcher` o `aria-busy`; `.ws-empty`; `settle()` + `.ws-alert`; `ResultNote` |
| L15 | Textos en español rioplatense, cortos y en voz activa | Lectura |
| L16 | Inicio no se fuerza a esta plantilla | Solo si el módulo es Inicio |
| L17 | Envuelve el contenido en `.ws-page` con el ancho de §3.2 | La clase del contenedor raíz |
| L18 | Estados con `StatusPill` y el tono de §3.4; `.ws-chip` solo para filtros | `grep -n "ws-chip--"` |
| L19 | Montos y fechas con los helpers de `~/utils/format` | `grep -n "toLocaleString"` |
| L20 | Sin `role="status"`, sin `style` con valores fijos y sin Tailwind | `grep` |

## 9. Exenciones y diferencias conocidas

**Exenciones de estructura.** Estas pantallas no se fuerzan a la plantilla, pero sí usan tokens y componentes:

| Pantalla | Por qué | Qué sí cumple |
|---|---|---|
| Inicio (`_index`) | Regla 10 | Tokens, `KpiCards` |
| Mensajería (`mensajes`) | Bandeja de 3 columnas a pantalla completa | Tokens |
| POS de Ventas (`ventas`) y comprobante (`ventas/$id`) | Flujo de cobro; quedan congelados hasta después del lanzamiento del 1/1 | Tokens; en la normalización posterior, `PageHeader` en el comprobante |
| Repartidor (`entregas`) | Pantalla de calle del rol REPARTIDOR, con mapa a pantalla completa | Tokens |
| Alta rápida de producto (`mercaderia/nuevo`) | Flujo de escaneo y fotos en pasos | Tokens; `PageHeader` pendiente (N-08) |
| Editor de Productos (`mercaderia`) | Lista, editor y jerarquía en 3 columnas (`.ws-catalog`) | Tokens, `KpiCards`; `Pagination` pendiente (N-04) |

**Decisiones de layout:** las DL-01…DL-13 están resueltas (Owner, 2027-01-01) y ya son parte de esta norma. Si una tarea encuentra otra diferencia entre la lámina, esta skill y el código, **no la corrijas en silencio dentro de una tarea de un solo módulo**, porque cambia todas las pantallas a la vez: informala como una DL nueva en [normalizaciones.md](normalizaciones.md) y pedí decisión.

## 10. Flujo de trabajo

1. **Inspeccioná**:
   - la ruta del módulo, sus tabs (rutas hermanas) y su entrada en `allGroups`;
   - su fila en [conformidad.md](conformidad.md);
   - los componentes de `PageParts.tsx` que ya usa;
   - la lámina, para comparar.
2. **Auditá** con el checklist del §8 y armá la lista de diferencias.
3. Si el modo es construir o normalizar:
   - corregí solo el layout, sin tocar loaders, actions, reglas de negocio ni contratos;
   - lo que falte en común va a `PageParts.tsx` o a `panel.css`, una sola vez;
   - si tocás tokens de `wapsell.css`, regenerá el snapshot DSM (§3.3).
4. **Verificá**:
   - `npx vitest run --pool=vmThreads` en `apps/wapsell-remix`;
   - el build, que se corre desde la unidad `D:` en mayúscula;
   - capturas en 1280, 1024 y 390 px con el navegador.
5. **Reportá**:
   - el checklist antes y después;
   - los archivos tocados;
   - las capturas;
   - cualquier diferencia nueva como DL, y la fila actualizada de [conformidad.md](conformidad.md).
6. Commit, push o PR **solo con autorización explícita** del Owner. Cada PR sale de `origin/main`. No uses «Update branch» en GitHub. Mergear a `main` despliega a producción, así que el merge es del Owner.

## 11. Qué no hacer

- Inventar un header o una sidebar propios en un módulo.
- Poner los KPIs antes de las tabs, o los filtros antes de los KPIs.
- Usar tabs para cosas que ya están en la sidebar, o para filtros rápidos.
- Hacer tarjetas KPI de alturas distintas, o poner más de 5 en una fila.
- Escribir colores en hex, sombras, radios o tamaños de letra fuera de los tokens.
- Usar `.ws-chip--*` para un estado de negocio, o un tono que contradiga §3.4.
- Crear otro contenedor de dos columnas en vez de usar `.ws-workspace`.
- Dejar un panel de detalle vacío solo por cumplir la grilla.
- Usar `role="status"` o Tailwind en el panel.
- Aplicar la plantilla a Inicio, Mensajería, el POS o la pantalla del repartidor.
- Cambiar los valores globales de §3.1 dentro de una tarea de un solo módulo.
