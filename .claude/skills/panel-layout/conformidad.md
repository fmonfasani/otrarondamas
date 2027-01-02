# Conformidad del panel con `panel-layout` v1.2

**Base medida:** `main` en `bc24a4f` (2026-12-30). **Método:** lectura estática del código de cada ruta `_business.panel.*.tsx` con pantalla (65 de 92 archivos; el resto son endpoints, descargas o redirecciones) y de los componentes que usa (`PurchasesPage`, `CashParts`). No se abrió el navegador: alturas reales, contraste, responsive y estados en tiempo de ejecución siguen sin verificar.

## Resumen

| Punto | Cumplen | No cumplen o a revisar |
|---|---|---|
| Encabezado con `PageHeader` (L2) | 60 de 65 | `mercaderia/nuevo` y `ventas/$id` con encabezado propio; `mensajes` y `entregas` exentos; `negocios` con Tailwind suelto |
| Eyebrow según §6.1 (DL-07) | 39 usan la sección (23 en la medición; 16 más en Productos e Inventario con SSD-PINV-001 fase 1) | 7 usan el nombre del negocio, 6 la entidad, 8 otros textos, 5 sin eyebrow |
| KPIs con `KpiCards` (L5) | 27 vistas los tienen, casi todas con 4 o 5 | Caja muestra 6 cuando el turno tiene ventas; tonos distintos para «Ticket promedio» (N-05) |
| Filtros con `FilterBar` (L7) | 9 | 7 con filtros propios: `auditoria`, `caja/cierres`, `cobros/movimientos`, `cobros/reembolsos`, `reportes`, `ventas`, `ventas/historial` (N-03) |
| Listado + detalle en `.ws-workspace` (L8) | 10 (Caja e Inventario) | 11 con `.ws-columns`, 8 con contenedores propios (`.ws-catalog`, `.ws-team`, `.ws-pos`, `.ws-inbox`) (N-11) |
| Paginación con `Pagination` (L10) | 13 | 2 con paginador propio (`.ws-audit-pager`); listados sin paginar a revisar (N-04) |
| Estados con `StatusPill` (L18) | 18 solo con pills | 16 solo con `.ws-chip--*` y 14 mezclan los dos (N-06) |
| Ancho de página (L17) | 44 `--wide` y 17 normales, coherentes con §3.2 | 4 sin `.ws-page`: `roles`, `pedidos-wapsell`, `entregas` (exenta), `negocios` |
| Sin `role="status"` (L20) | Todas las rutas | 7 componentes lo usan: `AppShell`, `BrandAi`, `ColorMixer`, `LocationEditor`, `OrderHistory`, `PriceHistory`, `SupplierDocumentLoader` (N-02) |
| Sin hex (L11) | Todas las rutas y `panel.css` | `ProductPhotos.tsx` (canvas, permitido) |
| Error de carga (L14) | — | El layout `_business.tsx` no tiene `ErrorBoundary` (sí lo tienen `_platform`, `_customer` y `$lang`) (N-01) |
| Indicador de carga (L14) | 43 rutas usan `useNavigation` o `useFetcher` | 22 no tienen ninguna señal de carga y `AppShell` no muestra una global (N-18) |
| Tabs que abren pantalla (L4) | Todas salvo una | «Fotos» → `/panel/mercaderia/fotos` solo tenía `action`; al 2027-01-01 ya tiene pantalla (SSD-CAT-FOTO-001) (DL-13) |

## Matriz por ruta

Leyenda: **Eyebrow** `sección` = la etiqueta de la sidebar o del módulo; `negocio` = nombre del negocio; `entidad` = la caja, el pedido o el registro; `otro` = texto propio. **Listado+detalle** `específico` = contenedor propio del módulo. **Estados** `pill` = `StatusPill`/`.ws-pill--*`; `chip` = `.ws-chip--*`.

| Sección | Ruta | Encabezado | Eyebrow | KPIs | Filtros | Listado+detalle | Tabla | Paginación | Estados | Ancho |
|---|---|---|---|---|---|---|---|---|---|---|
| Ajustes | /panel/ajustes | PageHeader | sección | — | — | ws-columns | sí | — | — | normal |
| Ajustes | /panel/marca | PageHeader | otro («Ajustes · Tu marca») | — | — | específico | — | — | — | normal |
| Ajustes | /panel/marca/publicaciones | PageHeader | otro («Ajustes · Tu marca») | — | — | específico | — | — | — | normal |
| Ajustes | /panel/pedidos-wapsell | PageHeader | sección | — | — | — | — | — | chip | — |
| Ajustes | /panel/plan | PageHeader | otro («Wapsell») | — | — | — | — | — | chip | normal |
| Caja | /panel/caja | PageHeader | sección | sí | — | ws-workspace | sí | — | pill+chip | wide |
| Caja | /panel/caja/arqueo | PageHeader | entidad | sí | — | ws-workspace | sí | — | pill+chip | wide |
| Caja | /panel/caja/cierres | PageHeader | entidad | sí | propio | — | sí | Pagination | pill | wide |
| Caja | /panel/caja/movimientos | PageHeader | entidad | sí | FilterBar | ws-workspace | sí | Pagination | pill+chip | wide |
| Caja | /panel/caja/turnos/$id | PageHeader | otro («Turno de caja») | sí | — | — | sí | — | pill | wide |
| Clientes | /panel/clientes | PageHeader | sección | sí | FilterBar | específico | sí | Pagination | pill+chip | wide |
| Colaboradores | /panel/equipo | PageHeader | sección | sí | — | específico | sí | — | chip | wide |
| Colaboradores | /panel/mi-legajo | PageHeader | otro («Tus datos») | — | — | — | — | — | chip | normal |
| Colaboradores | /panel/roles | PageHeader | sección | — | — | — | sí | — | — | — |
| Compras | /panel/compras (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Compras | /panel/compras/a-pagar (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Compras | /panel/compras/comparar (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Compras | /panel/compras/documentos (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Compras | /panel/compras/listas | PageHeader | sección | — | — | — | sí | — | — | wide |
| Compras | /panel/compras/proveedores (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Compras | /panel/compras/sugerencia (PurchasesPage) | PageHeader | negocio | sí | — | ws-columns | sí | — | pill+chip | wide |
| Cuenta | /panel/perfil | PageHeader | otro («Mi cuenta») | — | — | ws-columns | — | — | — | normal |
| Inventario | /panel/inventario | PageHeader | sección | sí | FilterBar | ws-workspace | sí | Pagination | chip | wide |
| Inventario | /panel/inventario/carga-inicial | PageHeader | sección | — | — | — | sí | — | — | wide |
| Inventario | /panel/inventario/conteo | PageHeader | sección | — | — | — | sí | — | chip | wide |
| Productos | /panel/inventario/etiquetas | PageHeader | sección | sí | FilterBar | ws-workspace | sí | Pagination | pill | wide |
| Productos | /panel/inventario/etiquetas/$productoId | PageHeader | sección (+ «Etiquetas y QR») | — | — | ws-workspace | sí | — | pill | wide |
| Productos | /panel/inventario/etiquetas/imprimir/$trabajoId | PageHeader | sección (+ «Etiquetas y QR») | — | — | ws-workspace | — | — | pill | wide |
| Inventario | /panel/inventario/sesiones | PageHeader | sección | sí | FilterBar | ws-workspace | sí | Pagination | pill | wide |
| Inventario | /panel/inventario/sesiones/$sesionId | PageHeader | sección (+ «Escaneo») | sí | — | ws-workspace | sí | — | pill | wide |
| Inventario | /panel/inventario/sesiones/$sesionId/diferencias | PageHeader | sección (+ «Escaneo») | sí | — | ws-workspace | sí | — | pill | wide |
| Inventario | /panel/inventario/exportar | PageHeader | sección | sí | ListSearch | ws-workspace | sí | — | pill | wide |
| Inventario | /panel/inventario/actividad | PageHeader | sección | sí | ListSearch | — | sí | Pagination | — | wide |
| Productos | /panel/mercaderia | PageHeader | sección | sí | — | específico | sí | — | chip | wide |
| Productos | /panel/mercaderia/actividad | PageHeader | sección | sí | ListSearch | — | sí | Pagination | — | wide |
| Productos | /panel/mercaderia/actualizaciones | PageHeader | sección | — | — | — | — | — | — | wide |
| Productos | /panel/mercaderia/catalogo-base | PageHeader | sección | — | — | — | sí | — | chip | wide |
| Productos | /panel/mercaderia/categorias | PageHeader | sección | — | — | — | sí | — | chip | wide |
| Productos | /panel/mercaderia/importar | PageHeader | sección | — | — | — | sí | — | — | wide |
| Productos | /panel/mercaderia/nuevo | propio | — | — | — | — | — | — | pill | normal |
| Productos | /panel/mercaderia/ofertas | PageHeader | sección | — | — | — | sí | — | chip | wide |
| Productos | /panel/mercaderia/precios | PageHeader | sección | — | — | — | sí | — | — | wide |
| Productos | /panel/mercaderia/propuestas | PageHeader | sección | — | — | — | — | — | pill | wide |
| Inicio | /panel/ | PageHeader | negocio | sí | — | — | — | — | pill+chip | normal |
| Mensajería | /panel/mensajes | propio | — | — | — | específico | — | — | chip | normal |
| Mensajería | /panel/mensajes/persona | PageHeader | sección | — | — | — | — | — | chip | normal |
| Mis entregas (repartidor) | /panel/entregas | propio | — | — | — | — | — | — | — | — |
| Pasarelas de pago | /panel/cobros | PageHeader | otro («Pasarela de pagos») | — | — | — | — | — | chip | normal |
| Pasarelas de pago | /panel/cobros/movimientos | PageHeader | sección | — | propio | — | sí | Pagination | pill | wide |
| Pasarelas de pago | /panel/cobros/movimientos/$id | PageHeader | sección | — | — | — | — | — | pill | normal |
| Pasarelas de pago | /panel/cobros/reembolsos | PageHeader | sección | — | propio | — | sí | Pagination | pill+chip | wide |
| Pedidos | /panel/pedidos | PageHeader | sección | sí | FilterBar | — | sí | Pagination | pill | wide |
| Pedidos | /panel/pedidos/$id | PageHeader | entidad | — | — | ws-columns | sí | — | pill+chip | normal |
| Pedidos | /panel/pedidos/entregas | PageHeader | sección | sí | FilterBar | — | sí | Pagination | pill | wide |
| Pedidos | /panel/pedidos/transferencias | PageHeader | sección | — | — | — | — | — | — | wide |
| Pedidos | /panel/pedidos/vivo | PageHeader | sección | sí | — | — | sí | — | — | wide |
| Red | /panel/creadores | PageHeader | sección | sí | FilterBar | específico | sí | Pagination | pill | wide |
| Red | /panel/atribucion | PageHeader | sección | sí | FilterBar | workspace | sí | Pagination | pill | wide |
| Red | /panel/campanas | PageHeader | sección | sí | FilterBar | workspace | sí | Pagination | pill | wide |
| Red | /panel/campanas/:id | PageHeader | sección | sí | — | workspace | sí | — | pill | wide |
| Reportes | /panel/auditoria | PageHeader | sección | — | propio | — | — | propia | — | wide |
| Reportes | /panel/auditoria/$id | PageHeader | entidad | — | — | — | sí | — | — | normal |
| Reportes | /panel/reportes | PageHeader | sección | sí | propio | ws-columns | sí | — | chip | wide |
| Sin sección | /panel/negocios | Tailwind suelto | — | — | — | — | — | — | — | — |
| Ventas | /panel/devoluciones | PageHeader | sección | sí | FilterBar | — | sí | Pagination | pill | wide |
| Ventas | /panel/devoluciones/$id | PageHeader | entidad | — | — | ws-columns | — | — | pill | normal |
| Ventas | /panel/devoluciones/nueva | PageHeader | otro («NUEVA DEVOLUCIÓN») | — | — | — | — | — | chip | normal |
| Ventas | /panel/ventas | PageHeader | sección | sí | propio | específico | sí | — | pill+chip | wide |
| Ventas | /panel/ventas/$id | propio | — | — | — | — | sí | — | chip | normal |
| Ventas | /panel/ventas/historial | PageHeader | sección | — | propio | — | sí | Pagination | pill | wide |

## Notas por sección

- **Caja:** es la referencia del marco (`.ws-workspace`, `KpiCards`, `FilterBar`, `Pagination`). Pendiente: `caja/cierres` filtra con `.ws-audit-filters` y el turno con ventas muestra 6 KPIs.
- **Productos e Inventario:** eran una sola sección, «Gestión de Inventario», hasta SSD-PINV-001 fase 1. Stock, Etiquetas y QR e Inventarios ya siguen el marco completo. Productos (`mercaderia`) es un editor de 3 columnas exento de estructura, pero usa `.ws-chip` para estados y para filtros, y carga la lista sin paginar. El eyebrow de todas sus vistas ya es el nombre de la sección (DL-07).
- **Compras:** todas las tabs salen de `PurchasesPage`, con `.ws-columns` y eyebrow con el nombre del negocio. `compras/listas` usa eyebrow de sección.
- **Pedidos y Ventas:** encabezados y filtros alineados en Pedidos, Entregas y Devoluciones. El POS y el comprobante quedan congelados hasta después del 1/1.
- **Pasarelas de pago:** el eyebrow dice «Pasarela de pagos» en una tab y «Cobros» en otras, y la sección de la sidebar se llama «Pasarelas de pago». Movimientos arma a mano un filtro de 3 selects que `FilterBar` ya resuelve; Reembolsos usa la clase `.ws-filters` para dos links de filtro rápido, que son chips (§5).
- **Colaboradores:** Equipo usa `.ws-team` (columna fija de 360 px a la izquierda) y `.ws-chip` para estados; Roles no tiene `.ws-page`.
- **Reportes:** filtros propios (`.ws-report-filters`) y `.ws-columns`. Auditoría usa su propio paginador.
- **Ajustes:** el eyebrow varía entre «Ajustes», «Ajustes · Tu marca» y «Wapsell». `pedidos-wapsell` no tiene `.ws-page`.

## Cómo actualizar esta matriz

Después de normalizar un módulo, actualizá su fila y la tabla de resumen con la evidencia del PR (archivo:línea y capturas en 1280, 1024 y 390 px).
