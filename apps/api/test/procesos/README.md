# Tests por proceso (matriz de procesos v0.1)

La [matriz de procesos](../../../../docs/WAPSELL-DOCUMENTATION/10-TRACEABILITY/13-MATRIZ-PROCESOS-v0.1.md) lista, para cada uno de los 43 módulos del backlog, sus procesos (§13 del SPEC), sus casos (§14) y las variantes de cada caso. Este README dice cómo se escribe un test atado a una variante, cómo se marcan los datos que crea y cómo se junta la información de cada corrida.

## 1. Etiquetar el test con su variante

El título del `describe` o del `it` lleva la variante entre corchetes:

```ts
it('[UC-CASH-01.V1] ya hay una apertura vigente → 409', …)
```

| Etiqueta | Qué prueba |
|---|---|
| `[UC-CASH-01.V0]` | El escenario principal del caso |
| `[UC-CASH-01.V1]` … `[.Vn]` | El alternativo o la excepción n del caso, en el orden de §14 |
| `[UC-CASH-01.X04]` | Una variante transversal (X01 sin sesión, X02 sin permiso, X03 legajo, X04 otro negocio, X05 idempotencia, X06 concurrencia) |
| `[UC-CASH-08]` | Una regla del caso que §14 no lista: el título nombra la regla y dice «fuera de §14». Es una diferencia SPEC/código a anotar |

Los tests por proceso van en archivos `*.procesos.spec.ts`, junto al código que prueban. Así se corren solos (`npm run procesos:test`) y también con el resto (`npm test`, que ya corre todo `*.spec.ts`).

Después de agregar o cambiar etiquetas, se regenera la matriz para que marque las variantes con test:

```bash
npm run procesos:matriz
```

## 2. Marcar los datos de prueba

Los tests unitarios de esta tanda no tocan ninguna base: usan un Prisma de mentira. La marca hace falta cuando un test **crea** datos (integración, e2e, una demo). La convención está en `apps/api/src/common/datos-de-prueba.ts`:

| Qué | Cómo | Para qué |
|---|---|---|
| Negocio de prueba | `empresaDePrueba({ nombre, proceso })` → `configuracion.datosDePrueba = { corrida, proceso, creadoAt }` | **Es la marca que vale.** Todo lo que el test crea cuelga de ese negocio (`businessId`), así que queda marcado por herencia. Sin migración: `configuracion` ya es Json |
| Nombre visible | `[TEST] …` (`nombreDePrueba`) | Que una persona lo reconozca en pantalla |
| Slug | `test-…` | Idem, en las URLs |
| Correo | `persona+corrida@pruebas.wapsell.test` (`emailDePrueba`) | `.test` es un dominio reservado: no sale ningún correo |
| Corrida | `TEST_RUN_ID`, o `gh-<run>-<intento>` en Actions | Saber qué corrida creó qué, y borrar por corrida |

El nombre y el slug solos **no** marcan: un negocio real puede llamarse «Test». Para filtrar se usa la marca:

```sql
-- Negocios reales (deja afuera los de prueba; un negocio sin la clave nunca queda afuera)
SELECT * FROM "Empresa" WHERE NOT ("configuracion" ? 'datosDePrueba');
-- Lo que creó una corrida
SELECT id, nombre FROM "Empresa" WHERE "configuracion" -> 'datosDePrueba' ->> 'corrida' = 'gh-123-1';
```

Antes de crear datos, un test de integración llama a `exigirBaseDePrueba()`: corta si no es `NODE_ENV=test` o si la base no es local **y** con «test» en el nombre (como la de CI, `localhost/test_db`). Un túnel a producción también es «localhost», por eso no alcanza el host. Ningún test corre contra producción.

Un negocio es de prueba si su `configuracion` tiene la clave `datosDePrueba`, con cualquier valor. Desde el 2026-12-30 (Owner: «Filtrarlos ahora») quedan afuera de:

| Dónde | Código |
|---|---|
| Plataforma › Resumen (negocios, nuevos, personas, clientes, pedidos, recientes) | `PlatformAdminService.overview` |
| Plataforma › Salud, Actividad por mes y Uso de funciones | `PlatformInsightsService.health`, `.activity`, `.adoption` |
| Plataforma › Mapa de uso | `PlatformUsageService.businesses` |
| Directorio: Explorar y su buscador, «Comprá en tu negocio más cercano» | `ExplorerService.build`, `CompradorService.businesses` |
| Process Intelligence: control de integridad | `businessesToCheck` (`process-report.ts`) |

En código se usa `NEGOCIO_REAL` (Prisma) o `SIN_DATOS_DE_PRUEBA_SQL` (SQL crudo). Siguen viéndolo: su propio panel, su tienda por link y la lista de negocios de Plataforma (para encontrarlo y darlo de baja). Los reportes de cada negocio son de ese negocio solo, así que no mezclan nada. `test/integration/negocios-de-prueba.integration-spec.ts` prueba contra PostgreSQL que el de prueba no aparece y el real sí.

## 3. Juntar la información de cada corrida

```bash
npm run procesos:test
```

Corre los `*.procesos.spec.ts`, guarda el JSON de Jest y arma `test-results/procesos/<corrida>.json` y `.md`: tests etiquetados que pasan y fallan, variantes probadas por módulo y etiquetas que no existen en la matriz. Con `--history archivo.jsonl` suma una línea por corrida.

En GitHub Actions lo hace el workflow **Matriz de procesos** (`.github/workflows/process-matrix.yml`) en cada PR que toca la API, los SPEC o la matriz: deja el resumen en la corrida y sube el informe como artefacto (90 días). No es un check obligatorio ni toca el deploy.

## 4. Primera tanda (2026-12-30)

| Módulo | Archivo | Variantes |
|---|---|---|
| M01 Pedidos (P0) | `src/orders/orders.procesos.spec.ts` | Aceptar, rechazar, pedir y aceptar un cambio, preparar, paso inválido, paso del repartidor en un envío, carrera |
| M07 Caja (P1) | `src/cash-register/cash-register.procesos.spec.ts` | Abrir, movimiento manual, idempotencia, validaciones del arqueo, cerrar |
| M42 Ofertas (P3, sin SPEC) | `src/offers/offers.controller.procesos.spec.ts` | Crear (todas las variantes del código) y terminar |
