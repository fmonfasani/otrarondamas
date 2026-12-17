---
name: panel-layout
description: Marco estándar de layout del panel admin de Wapsell (Admin Web v1.1, lámina «Vista Caja»). Usar al crear, rediseñar, revisar o auditar cualquier pantalla de un módulo del panel (`apps/wapsell-remix/app/routes/_business.panel.*`): header global, sidebar, encabezado del módulo, tabs, KPIs, sub-tabs de estado, filtros, espacio de trabajo listado+detalle, grilla de 12 columnas, medidas, tokens y responsive. También con «/panel-layout <módulo>», «normalizá la vista de X», «¿cumple el marco?».
---

# Marco estándar — Vista de módulo del panel admin (v1.1)

Referencia visual oficial: [marco-estandar-caja-v1.1.png](marco-estandar-caja-v1.1.png) (aplicada al módulo Caja). Esta lámina es **la norma**. Si el código existente la contradice, se reporta la diferencia; no se cambia la norma para que coincida con el código.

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
┌──────────────────────────── Header global (fijo, 68–72 px, #FFFFFF) ───────────────────────────┐
│ «  [logo] wapsell.        TIENDA / Módulo ▾                      🔔  [Rol]  (Avatar)          │
├──────────┬──────────────────────────────────────────────────────────────────────────────────────┤
│ Sidebar  │ ① Encabezado del módulo (104–120 px): icono · EYEBROW · Título · descripción │ selectores │
│ fijo     │ ② Tabs del módulo (48–52 px)                                                          │
│ 248 px   │ ③ KPIs: 4–5 tarjetas de igual altura (88–104 px)                                       │
│ (64–72   │ ④ Sub-tabs / franja de estado (opcional, 48 px)                                        │
│ colapsa- │ ⑤ Espacio de trabajo                                                                   │
│ do)      │    ┌── Listado / tabla ≈58–62 % (7 col) ──┐ 16px ┌── Detalle / contexto ≈38–42 % (5 col) ┐│
│ #FAF8F5  │    │ título · barra de filtros (44–48 px)  │      │ título ··· · datos · totales · acciones ││
│          │    │ tabla (filas 52–60 px) · paginación   │      │                                          ││
│          │    └───────────────────────────────────────┘      └──────────────────────────────────────────┘│
└──────────┴──────────────────────────────────────────────────────────────────────────────────────┘
   padding del contenido: 24 px desktop / 16 px tablet · contenido principal flex, mínimo 960 px
```

## 2. Las 10 reglas de normalización (obligatorias)

1. **Header global único y fijo en toda la app** (68–72 px, fondo `#FFFFFF`):
   - a la izquierda, colapsar/expandir y el logo;
   - en el centro, el selector de tienda y módulo (`TIENDA / Módulo ▾`);
   - a la derecha, notificaciones, el rol (pill) y el avatar.
2. **Sidebar fija debajo del header**: 248 px expandida, 64–72 px colapsada, fondo `#FAF8F5`. La navegación es la misma en todos los módulos; el ítem activo va resaltado con fondo naranja suave y texto en acento.
3. **El encabezado del módulo va antes de las tabs**: icono del módulo, eyebrow (nombre en mayúsculas), título, descripción de una línea y, a la derecha, los selectores contextuales (Local, Caja, Fecha…).
4. **Las tabs del módulo van siempre antes de las tarjetas de KPIs.**
5. **KPIs**: entre 4 y 5 tarjetas de igual altura (88–104 px), con el resumen clave del módulo. Cada tarjeta lleva un icono en contenedor de color, el valor grande y una etiqueta corta.
6. **Los filtros van después de los KPIs**, y después de las sub-tabs de estado cuando existan.
7. **Tabla o listado y detalle dentro de un mismo marco**, con proporción ≈ 58–62 % / 38–42 %.
8. **No duplicar la navegación global como tabs.** Las tabs solo representan secciones internas del módulo.
9. **No mover el navbar ni la estructura según el módulo.** La estructura y la jerarquía se mantienen en todas las vistas.
10. **Inicio queda fuera de esta plantilla**: tiene su propio diseño y widgets.

## 3. Medidas, grilla y tokens

### 3.1 Medidas

| Elemento | Medida | Elemento | Medida |
|---|---|---|---|
| Header global (fijo) | 68–72 px | Filtros / controles | 44–48 px de alto |
| Sidebar expandida | 248 px | Filas de tabla | 52–60 px |
| Sidebar colapsada | 64–72 px | Padding principal | 24 px desktop / 16 px tablet |
| Encabezado del módulo | 104–120 px | Radio de borde | 12 px tarjetas / 8 px controles |
| Tabs (altura) | 48–52 px | Borde | 1 px, `#E9E3DB` aprox. |
| Tarjetas KPI (altura) | 88–104 px | Gutter entre columnas | 16 px |
| Sub-tabs de estado | 48 px (opcional) | Contenido principal | flex, mínimo 960 px |

### 3.2 Grilla de 12 columnas

- Contenedor: 12 columnas, gutter de 16 px.
- Listado o tabla: **7 columnas** (≈ 58–62 %).
- Detalle o contexto: **5 columnas** (≈ 38–42 %).
- KPIs: una fila de 4 o 5 tarjetas que ocupan las 12 columnas, todas del mismo ancho.
- Un módulo sin panel de detalle usa las 12 columnas para el listado; no inventa un panel vacío.

### 3.3 Colores y tokens

Usá **siempre** los tokens del Design System 2.0 (registro DSM). No escribas hex sueltos en componentes.

| Uso | Token existente (verificar en `app/styles/panel.css` / `wapsell.css`) |
|---|---|
| Fondo del lienzo / sidebar | `--background-canvas`, `--background-subtle` |
| Superficie de tarjetas y header | `--background-default` |
| Bordes | `--border-subtle`, `--border-default` |
| Acento / acción primaria | `--action-primary`, `--action-primary-hover`, `--button-primary-*` |
| Ítem de nav activo | `--nav-active-bg` |
| Estados (Ingreso/Egreso/Abierta…) | `--badge-success-*`, `--badge-danger-*`, `--badge-warning-*`, `--badge-info-*`, `--badge-muted-*` |
| KPIs | `--metric-card-*`, `--icon-container-*` |
| Layout | `--panel-toolbar-h`, `--panel-rail-w`, `--panel-rail-closed-w` |
| Tipografía | `--font-sans` |

Montos: positivos en verde con `+ $`, negativos en rojo con `- $`, alineados a la derecha, con separador de miles argentino (`$ 1.482.900`).

## 4. Esqueleto de una ruta de módulo

```tsx
// apps/wapsell-remix/app/routes/_business.panel.<modulo>.tsx
export const handle = { pageHeader: true }; // AppShell no dibuja las tabs por segunda vez

export default function ModuloPage() {
  return (
    <>
      <PageHeader                         // ① encabezado + ② tabs (las coloca debajo)
        eyebrow="CAJA"
        title="Caja"
        lead="Controlá la apertura, movimientos y cierre de caja de tu negocio."
        selectors={<>{/* Local ▾  Caja ▾  Fecha ▾ */}</>}
      />
      <KpiCards label="Resumen de caja" items={kpis} />   {/* ③ 4–5 tarjetas */}
      {/* ④ franja o sub-tabs de estado (opcional), p. ej. «Caja abierta» */}
      <div className="ws-workspace">                     {/* ⑤ 7 + 5 columnas */}
        <section className="ws-card ws-workspace__list">
          <h2 className="ws-card__title">Movimientos de caja (Hoy)</h2>
          <FilterBar /* búsqueda, fecha, canal, más filtros */ />
          <table>{/* con <thead>; filas 52–60 px; acciones «…» al final */}</table>
          <Pagination page={page} noun="movimientos" />
        </section>
        <aside className="ws-card ws-workspace__detail">
          {/* título + menú «…», datos clave, totales, acciones al pie */}
        </aside>
      </div>
    </>
  );
}
```

## 5. Componentes que se reutilizan (no crear duplicados)

| Pieza | Componente existente |
|---|---|
| Header global + sidebar + tabs de sección | `components/panel/AppShell.tsx` (`navItems`) |
| Encabezado del módulo + tabs | `PageHeader` y `SectionTabs` en `components/panel/PageParts.tsx` |
| KPIs | `KpiCards`, `MetricCard`, `IconContainer` (`PageParts.tsx`) |
| Filtros | `FilterBar` (`PageParts.tsx`) |
| Paginación | `Pagination` (`PageParts.tsx`) |
| Estados | `StatusPill` (`PageParts.tsx`), clases `ws-pill--*` |
| Tarjetas | `.ws-card`, `.ws-card__head`, `.ws-card__title` |
| Ejemplo de referencia | Caja: `components/panel/CashParts.tsx` (`ShiftKpis`, `ShiftStatusCard`, `MovementsTable`, `ShiftSummaryCard`) |

Antes de usarlos, leé sus props actuales. Si falta una pieza, por ejemplo el contenedor 7+5 `ws-workspace`, verificá primero que no exista con otro nombre (`grep -n "grid-template-columns" app/styles/panel.css`). Recién después agregala **una sola vez** en `panel.css` y en `PageParts.tsx`, nunca dentro de una ruta.

## 6. Tabs por módulo

- Las tabs son **secciones internas** del módulo: cada una es una ruta hermana (`_business.panel.caja_.movimientos.tsx`) y no un estado local. Así el link se puede compartir y el botón Atrás funciona.
- Ejemplos de la lámina:

| Módulo | Tabs |
|---|---|
| Caja | Caja · Movimientos · Arqueo · Cierres · Historial |
| Ventas | Ventas · Historial · Devoluciones · Local · Online · Delivery |
| Pedidos | Pedidos · En vivo · Entregas |

- La primera tab lleva el nombre del módulo y es su vista principal (`end: true` en `navItems`).
- Cada tab se oculta según los roles que la pueden ver (`roles` en `navItems`). Una tab vacía para un rol no se muestra.
- Nunca repitas como tab un ítem de la sidebar (regla 8).

## 7. Responsive

| Ancho | Comportamiento |
|---|---|
| **Desktop ≥ 1280 px** | Vista completa: listado y detalle lado a lado (7+5), sidebar expandida |
| **Tablet ≥ 768 y < 1280 px** | El detalle se apila debajo del listado; padding de 16 px; KPIs en 2–3 columnas |
| **Mobile < 768 px** | La navbar colapsa a una barra de iconos (≈ 72 px) o a un drawer; el contenido va en una sola columna; las tablas pasan a tarjetas o a scroll horizontal dentro de su contenedor; la página nunca hace scroll horizontal |

Accesibilidad mínima:
- las tabs usan `role="tablist"` o `<nav>` con `aria-current="page"`;
- los botones de solo icono llevan `aria-label`;
- el foco se ve con `--border-focus`;
- el contraste es AA.

No uses `role="status"`, porque rompe el gate de Sonar.

## 8. Checklist de conformidad (auditar / normalizar)

Informá cada punto como ✅ / ❌ / N/A, con la evidencia (`archivo:línea`):

| # | Punto | Cómo se verifica |
|---|---|---|
| L1 | Usa el `AppShell` sin alterar header ni sidebar | La ruta cuelga de `_business.panel` y no redefine la navegación |
| L2 | Encabezado del módulo con icono, eyebrow, título, descripción y selectores | Usa `PageHeader` y exporta `handle.pageHeader` |
| L3 | Las tabs van justo debajo del encabezado y antes de los KPIs | El orden en el JSX |
| L4 | Las tabs son secciones internas, sin duplicar la sidebar | Se compara con `navItems` |
| L5 | Tiene 4–5 KPIs de igual altura | `KpiCards` con 4 o 5 ítems |
| L6 | La franja o sub-tabs de estado, si existe, va entre los KPIs y los filtros | El orden en el JSX |
| L7 | Los filtros van después de los KPIs y del estado, con altura de 44–48 px | `FilterBar` en esa posición |
| L8 | Listado y detalle en un mismo marco, en proporción 7/5 | Contenedor de grilla 7+5 |
| L9 | Las tablas tienen `<thead>`, filas de 52–60 px, montos a la derecha y acciones «…» | El marcado |
| L10 | Paginación con «Mostrando X–Y de N» | Usa `Pagination` |
| L11 | Solo tokens, sin hex ni px mágicos fuera de las medidas del §3 | `grep -nE "#[0-9a-fA-F]{3,6}"` en la ruta y en sus componentes |
| L12 | Radios de 12 px en tarjetas y 8 px en controles; borde de 1 px | CSS |
| L13 | Responsive de §7 (desktop, tablet, mobile) | Prueba con el navegador en 1280, 1024 y 390 px |
| L14 | Estados de carga, vacío, error y éxito presentes | Se revisan el loader, el action y los vacíos |
| L15 | Textos en español rioplatense, cortos y en voz activa | Lectura |
| L16 | Inicio no se fuerza a esta plantilla | Solo si el módulo es Inicio |

## 9. Diferencias conocidas entre el marco y el código (verificar antes de tocar)

Esto es lo que había al 2026-12-17. **No lo corrijas en silencio**: si tu tarea lo toca, informalo y pedí decisión, porque cambia todas las pantallas a la vez.

| Tema | Marco v1.1 | Código hoy | Dónde |
|---|---|---|---|
| Altura del header global | 68–72 px | `--panel-toolbar-h: 64px` | `app/styles/panel.css:16` |
| Breakpoints | 768 / 1280 px | Media queries en 640 / 1024 / 1280 px | `app/styles/panel.css` (`@media`) |
| Contenedor listado+detalle 7/5 | Obligatorio | No hay una clase común; cada módulo arma la suya | buscar `grid-template-columns` |
| Sidebar colapsada | 64–72 px | `--panel-rail-closed-w: 64px` | ✅ dentro del rango |
| Sidebar expandida | 248 px | `--panel-rail-w: 248px` | ✅ |

## 10. Flujo de trabajo

1. **Inspeccioná**:
   - la ruta del módulo, sus tabs (rutas hermanas) y su entrada en `navItems`;
   - los componentes de `PageParts.tsx` que ya usa;
   - la lámina, para comparar.
2. **Auditá** con el checklist del §8 y armá la lista de diferencias.
3. Si el modo es construir o normalizar:
   - corregí solo el layout, sin tocar loaders, actions, reglas de negocio ni contratos;
   - lo que falte en común va a `PageParts.tsx` o a `panel.css`, una sola vez.
4. **Verificá**:
   - `npx vitest run --pool=vmThreads` en `apps/wapsell-remix`;
   - el build, que se corre desde la unidad `D:` en mayúscula;
   - capturas en 1280, 1024 y 390 px con el navegador.
5. **Reportá**:
   - el checklist antes y después;
   - los archivos tocados;
   - las capturas;
   - las diferencias del §9 que quedan pendientes de decisión.
6. Commit, push o PR **solo con autorización explícita** del Owner. Cada PR sale de `origin/main`. No uses «Update branch» en GitHub.

## 11. Qué no hacer

- Inventar un header o una sidebar propios en un módulo.
- Poner los KPIs antes de las tabs, o los filtros antes de los KPIs.
- Usar tabs para cosas que ya están en la sidebar.
- Hacer tarjetas KPI de alturas distintas, o tener más de 5 en una fila.
- Escribir colores en hex, sombras o radios fuera de los tokens.
- Dejar un panel de detalle vacío solo por cumplir la grilla.
- Aplicar la plantilla a Inicio.
- Cambiar los valores globales del §9 dentro de una tarea de un solo módulo.
