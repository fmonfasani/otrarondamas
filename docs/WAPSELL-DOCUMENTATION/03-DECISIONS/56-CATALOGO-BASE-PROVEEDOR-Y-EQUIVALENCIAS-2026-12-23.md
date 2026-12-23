# Catálogo base: proveedor del producto y equivalencia de categorías

**ID:** D-CATB-01 .. D-CATB-03
**Fecha:** 2026-12-23
**Decide:** Owner (respuestas en sesión del 2026-12-23)
**Dominio:** Catálogo (F1e, catálogos base) · relación con Compras (`Proveedor`, `ProductoProveedor`)
**Estado:** APROBADO por el Owner · implementado en `main` (PR #671, merge `e83376b`)

## Contexto (AS-IS verificado en código, `main` @ 0950453)

- `CatalogoBaseItem` (`apps/api/prisma/schema.prisma`) tiene una sola `categoria`/`subcategoria` de texto y **no** dice quién fabrica el producto.
- El proveedor del negocio existe por negocio: `Proveedor` + `ProductoProveedor` (`codigoProveedor`, `costoUnitario`, `habitual`). Adoptar un producto base no lo completa.
- La categoría del negocio es su propia jerarquía `Familia → Subfamilia → Tipo → Subtipo`.
- `BaseCatalogAdoptService.chainFor()` busca una `Familia`/`Subfamilia` con el **mismo nombre** que la categoría base y, si no hay, la **crea**. No recuerda ninguna elección.

El Owner pidió: que el catálogo base sea compatible con los productos actuales, que identifique al proveedor dentro del producto, que haya categorías propias del proveedor y categorías propias del owner, y que se puedan emparejar.

## Decisiones

### D-CATB-01 — Fabricante y distribuidor (opción «Ambos»)

- El **ítem base** guarda el **fabricante** (Arcor, Mondelez…) y el **código del fabricante** (su SKU). Es un dato de Wapsell, igual para todos los negocios.
- Al **adoptar**, el owner puede elegir **su distribuidor** entre sus `Proveedor`. Se crea el `ProductoProveedor` del producto nuevo (habitual), sin costo de proveedor (el costo lo pone el owner en la misma pantalla y queda en `Producto.costo`, como hoy).
- El `Producto` del negocio identifica al fabricante por su vínculo `catalogoBaseItemId` (ya existente). No se copia el fabricante a `Producto`.

### D-CATB-02 — Equivalencia en dos pasos (opción «En dos pasos»)

1. **Proveedor → Wapsell (central).** Cada ítem base guarda la **categoría propia del proveedor** (`categoriaProveedor`/`subcategoriaProveedor`, tal como la publica el fabricante) junto a la **categoría estándar de Wapsell** (`categoria`/`subcategoria`, ya existentes). Wapsell hace esta correspondencia una vez, al cargar el Excel del catálogo.
2. **Wapsell → owner (por negocio, recordada).** Una tabla nueva por negocio, `EquivalenciaCategoria`, guarda a qué `Familia` + `Subfamilia` del owner va cada categoría estándar de Wapsell. Al adoptar:
   - si hay equivalencia guardada, se usa;
   - si no, se busca por nombre como hoy (o se crea), **y se guarda la equivalencia** para la próxima vez;
   - el owner puede elegir otra Familia/Subfamilia y queda guardada.

### D-CATB-03 — Nivel de la equivalencia (opción «Familia y Subfamilia»)

La equivalencia apunta a **Familia + Subfamilia**. Tipo y Subtipo quedan en «General», como adoptar hoy; el owner los cambia después si quiere.

## Fuera de alcance (sin decidir)

- Tabla central de correspondencias proveedor → Wapsell reutilizable entre cargas (hoy la correspondencia viaja en cada fila del Excel).
- Copiar el fabricante a `Producto` o filtrar Mercadería por fabricante.
- Precios en el catálogo base (sigue la regla F1e: sin precio ni costo).

## Implementación (PR #671, commit `604b4e4`, merge `e83376b` en `main`)

Estado: mergeado a `main` el 2026-12-23 · CI en verde sobre `604b4e4` · **sin deploy** y sin catálogos cargados en producción (pendiente de autorización).

| Dimensión | Qué cambia |
|---|---|
| Datos (EXPAND) | `CatalogoBaseItem` + `fabricante`, `codigoFabricante`, `categoriaProveedor`, `subcategoriaProveedor` (nulables). Tabla nueva `EquivalenciaCategoria` por negocio: único `(businessId, categoria, subcategoria)`, FK compuestas a `Familia` y `Subfamilia` del mismo negocio, CHECK de clave en minúsculas. Migración `20261223200000_catalogo_base_proveedor_equivalencias`. Vuelta atrás: forward-fix; las columnas y la tabla nuevas no las lee código anterior |
| Tenant | RLS `negocio` en `EquivalenciaCategoria`; modelo agregado a `MODELS_WITH_BUSINESS_ID`. El distribuidor y la Familia/Subfamilia elegidos se buscan con el cliente del negocio (los de otro negocio dan «no encontrado») |
| API | `GET /catalogo/base/:id/productos` devuelve los campos nuevos y `categorias` (destino de cada categoría Wapsell de la página: `GUARDADA`, `POR_NOMBRE` o `NUEVA`); busca también por fabricante y código. `POST /catalogo/base/:id/adoptar` acepta `proveedorId` y `equivalencias[]`, ambos opcionales (sin ellos se comporta como antes, salvo que ahora guarda la equivalencia). Mismos permisos que antes |
| Excel | Columnas opcionales «Fabricante», «Código fabricante», «Categoría proveedor», «Subcategoría proveedor» |
| UI | Copiar desde catálogo base: «¿A quién se lo comprás?» y «¿Dónde van en tu Mercadería?»; muestra fabricante y categoría del proveedor |
| Auditoría | `PRODUCTO_CREADO` agrega el fabricante y el proveedor elegido |

Pruebas ejecutadas (Postgres 16 local, roles `wapsell_app`/`wapsell_system` de `db-roles/`, migraciones y `grants.sql` aplicados):

- Integración: `p45`–`p49-catalogo-base*` 17/17; `p18-10-rls-por-negocio`, `t12-4a-business-id-rls`, `tenant-isolation` 17/17. Nuevo: `p49-catalogo-base-proveedor-equivalencias.integration-spec.ts` (5 casos, incluidos los negativos de otro negocio y de RLS).
- Unitarias API: `src/catalog/base`, `company-scope.extension.spec.ts` 16/16. Build API OK. `prisma migrate diff --exit-code` 0.
- Web: typecheck OK, lint OK, `npm test` 875/875, build OK.
- CI sobre `604b4e4` (PR #671): B4 shadow y enforce 1–3/3, `api-verification` (ambos modos), `b3-tenant-isolation`, API Lint and Type Check, `test (22)`, Remix Quality Gates, CI Script Verification y SonarCloud en verde.
- No ejecutado: E2E de Playwright, verificación visual de la pantalla y verificación en el entorno desplegado.
