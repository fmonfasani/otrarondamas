# SSD-INV-QR-001 — Identificación QR, etiquetado e inventario por escaneo

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio antes de este trabajo), **IMPLEMENTADO** (agregado por el PR de este documento, verificado con tests; no implica aprobación de despliegue), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner) o **DEPRECADO**. Este documento no autoriza migraciones contra bases compartidas ni despliegues.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-INV-QR-001 |
| Versión | 0.2 (SSD integral, esqueleto `ssd-modulo`) — sucede al DRAFT v0.1 que entregó el Owner |
| Estado | **DRAFT**. El Owner pidió implementarlo (2026-12-21 22:28 UTC, «quiero que agregues esta implementación al gestión de inventario») y aplicarlo al terminar (22:31 UTC). D-INVQR-01..07 **PENDIENTES** (§37.2): el PR implementa la opción sugerida de cada una |
| Fecha | 2026-12-21 |
| Dominio | Productos (catálogo) e Inventario. Extiende SSD-INV-001 y SPEC-CAT-001; no crea un dominio nuevo |
| Se usa en | **Panel del negocio**: Gestión de Inventario › Etiquetas y QR, Inventarios. **Tienda pública**: la URL del QR (`/tienda/:slug/p/:token`) |
| Patrón | Skill `ssd-modulo` (40 secciones), skill `panel-layout` (marco v1.1) para las vistas |
| Depende de | SSD-INV-001 (stock por lote, conteo físico P-INV-07, D-INV-01..09), SPEC-CAT-001 (producto, presentación, GTIN F1 D5), SPEC-IAM-001 (permisos canónicos) |
| AS-IS verificado | `origin/main` `74d710e` (merge de #649), 2026-12-21 |
| BPMN | [`SSD-INV-QR-001-bpmn/`](SSD-INV-QR-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | DRAFT del Owner: visión, alcance MVP, procesos BPMN, ERD conceptual, endpoints y vistas propuestas, PI, UAT-01..12 |
| 0.2 | 2026-12-21 | Fase 0 (AS-IS) hecha contra el código; contraste del modelo propuesto con Prisma; 40 secciones; implementación del MVP en el mismo PR (§36) y decisiones D-INVQR-01..07 |

## 2. Resumen ejecutivo

Cada producto activo puede tener un **QR de Wapsell** propio (`WPS-7KX9M2QA`), independiente del código de barras del fabricante, y cualquier cantidad de **códigos externos** (EAN-13, UPC, EAN-8, GTIN-14, de proveedor, propios). El negocio imprime **etiquetas** en su ticketera de 58 u 80 mm, de a una o en lote. Con el **celular** o una **pistola lectora 2D** escanea productos dentro de una **sesión de inventario**, que acumula lo contado sin tocar el stock; al **finalizar** se toma el stock teórico, se ven las **diferencias** y al **aprobar** se generan los movimientos de stock por el mismo camino del conteo físico existente, una sola vez y auditado.

Decisión de arquitectura (v0.1, se mantiene): **no** se crea un inventario paralelo. Producto, Presentación, Ubicación, Lote y MovimientoStock se reutilizan; el ajuste final lo escribe `StockEntriesService`.

## 3. Contexto del negocio

En un comercio chico muchos productos no traen código (a granel, fraccionados, artesanales) o traen códigos de proveedor distintos. Sin una identificación propia, el inventario se hace con planilla y búsqueda por nombre (P-INV-07, `/panel/inventario/conteo`), que es lento y propenso a errores. La ticketera térmica ya está en el mostrador; la pistola 2D es barata. El QR conecta la identidad física de cada producto con el ciclo del ERP (§21 de v0.1).

## 4. Problema y objetivos

| ID | Objetivo | Cómo se mide |
|---|---|---|
| O-QR-01 | Todo producto activo identificable por un código propio | % de productos con QR (KPI «Con QR Wapsell») |
| O-QR-02 | Conservar los códigos del fabricante y del proveedor con su origen | Identificadores por tipo y origen |
| O-QR-03 | Imprimir etiquetas en la ticketera que ya tienen | Trabajos de impresión completados / fallidos |
| O-QR-04 | Contar el stock escaneando, sin tocar el stock mientras se cuenta | Duración de sesiones, lecturas por minuto |
| O-QR-05 | Ajustes auditables, una sola vez, con aislamiento por negocio | Ajustes aprobados, intentos rechazados por cambio de stock |

## 5. Alcance funcional y exclusiones

| Capacidad (v0.1 §2) | MVP | Estado |
|---|---|---|
| Generar QR por SKU | Sí | IMPLEMENTADO |
| Asociar EAN-13, UPC, GTIN y códigos de proveedor | Sí | IMPLEMENTADO (además EAN-8 y código propio) |
| Imprimir mediante ticketera | Sí | IMPLEMENTADO por el diálogo de impresión del navegador (D-INVQR-02) |
| Impresión masiva | Sí | IMPLEMENTADO (hasta 500 productos y 2000 etiquetas por trabajo) |
| Escaneo desde celular | Sí | IMPLEMENTADO con el lector de códigos del navegador (D-INVQR-03: iOS Safari no lo trae) |
| Pistola USB/Bluetooth 2D | Sí | IMPLEMENTADO (emulación de teclado: escribe el código y Enter) |
| Inventario físico por escaneo, conteo de cantidades | Sí | IMPLEMENTADO |
| Comparación teórico vs. físico | Sí | IMPLEMENTADO |
| Ajustes con autorización | Sí | IMPLEMENTADO (`INVENTORY_ADJUST`, D-INVQR-04) |
| Inventario offline, serialización por unidad, GS1 Digital Link, catálogos de proveedores | No | Fuera de alcance |

**Exclusiones** (v0.1 §2.1, se mantienen): trazabilidad por unidad, módulo nuevo de compras o de inventario, microservicios, códigos que suplanten GTIN oficiales, cambios a procesos comerciales sin análisis. Además, en este PR: QZ Tray / agente de impresión propio (D-INVQR-02), inventario por ubicación (D-INV-03 A: una sola ubicación), plantillas de etiqueta configurables (entidad `ProductLabel` de v0.1, §19).

## 6. Actores, roles y permisos

v0.1 proponía Owner, Administrador, Encargado de depósito, Colaborador y Auditor «mapeados al sistema actual, sin roles duplicados». El mapeo al AS-IS (`apps/api/src/authorization/canonical-permissions.ts`):

| Acción | Permiso canónico | Roles con el permiso hoy | Estado |
|---|---|---|---|
| Ver identificación, etiquetas e historial | `CATALOG_VIEW` | Owner, Admin, Vendedor, Gestor de stock | IMPLEMENTADO |
| Generar QR, asociar/desactivar códigos, preparar y registrar impresiones | `CATALOG_MANAGE` (+ legado `productos.gestionar`) | Owner, Admin, Gestor de stock | IMPLEMENTADO |
| Ver sesiones y diferencias | `INVENTORY_VIEW` | Owner, Admin, Vendedor, Gestor de stock | IMPLEMENTADO |
| Crear sesión, escanear, corregir, finalizar, reabrir, anular, **aprobar** | `INVENTORY_ADJUST` (+ legado `inventario.ajustes`) | Owner, Admin, Gestor de stock | IMPLEMENTADO (D-INVQR-04) |
| Abrir la URL pública del QR | público | cualquiera | IMPLEMENTADO |

El «Auditor» de v0.1 corresponde a `AUDIT_VIEW_*` (la auditoría registra cada operación, §31). «Colaborador que solo escanea» no existe hoy: queda en D-INVQR-04.

## 7. Contexto del dominio y DDD

Subdominio **de soporte** que extiende dos contextos existentes: **Catálogo** (identidad del producto: código interno, código de barras, presentaciones, códigos de proveedor) e **Inventario** (stock por lote, movimientos, conteo). Lenguaje: QR Wapsell, token, identificador, origen, etiqueta, trabajo de impresión, sesión de inventario, lectura, conteo, teórico, físico, diferencia, aprobar.

Agregados nuevos: `IdentificadorProducto` (dentro del agregado Producto), `TrabajoImpresion` (+ items) y `SesionInventario` (+ conteos y lecturas).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CAT[Catálogo<br/>Producto · Presentación · ProductoProveedor] -->|identidad del SKU| QR[Identificación QR<br/>IdentificadorProducto]
  QR -->|etiquetas| PRN[Impresión<br/>TrabajoImpresion]
  QR -->|resolver códigos| SES[Inventario por escaneo<br/>SesionInventario]
  SES -->|aprobar: countIn| INV[Inventario<br/>Lote · MovimientoStock · StockEntriesService]
  STORE[Tienda pública] -->|/tienda/:slug/p/:token| QR
  AUD[Auditoría OR-B4-041] -.-> QR & PRN & SES & INV
```

Relaciones: Identificación es **conformista** con Catálogo (lee sus códigos sin copiarlos); Inventario por escaneo es **cliente** de Inventario (llama a `StockEntriesService.countIn` dentro de su transacción).

## 9. Dependencias con otros dominios

| Dependencia | Para qué | Estado |
|---|---|---|
| Catálogo: `Producto.codigoInterno`, `Producto.codigoBarras`, `Presentacion.codigoBarras` (+ factor), `ProductoProveedor.codigoProveedor` | El resolver los lee como identificadores; no se duplican | EXISTENTE, leído por IMPLEMENTADO |
| Inventario: `StockEntriesService.count` (P-INV-07) | Aprobar una sesión aplica sus diferencias por el mismo camino | EXISTENTE, refactorizado a `countIn` (IMPLEMENTADO) |
| Inventario: `Ubicacion` principal | Cada sesión queda en la ubicación principal (D-INV-03 A) | EXISTENTE |
| Tienda: `BusinessContextService.resolveForAnonymous(slug)` | La URL pública del QR | EXISTENTE |
| Auditoría: `recordAudit` / `recordAuditMany` | Registro de cada operación | EXISTENTE |
| Process Platform D2 (outbox) | Eventos PI (D-INV-07 A) | PROPUESTO, no existe todavía |

## 10. Glosario

| Término | Definición |
|---|---|
| QR Wapsell | Identificador interno de un producto: token opaco de 8 caracteres (`23456789ABCDEFGHJKMNPQRSTVWXYZ`), impreso como `WPS-<token>` |
| Token | Parte variable del QR; único en todo Wapsell; no contiene id, precio ni stock |
| Identificador externo | Código que trae el producto o el proveedor (GTIN o texto), con su origen |
| Etiqueta | Ticket recortable con nombre, SKU, QR y código `WPS-` |
| Trabajo de impresión | Lote de etiquetas pedido de una vez, con su estado (§21) |
| Sesión de inventario | Conteo por escaneo; mientras está abierta no toca el stock |
| Lectura | Cada escaneo, cantidad manual o corrección; nunca se edita |
| Teórico | Stock del sistema (suma de lotes) al finalizar el conteo |
| Físico | Lo contado en la sesión, en unidades base |
| SKU | En Wapsell, el **producto** (`codigoInterno`); no existen variantes (§11) |

## 11. Procesos AS-IS

Verificado en `74d710e`:

- **Identificación**: `Producto.codigoInterno` (único por negocio, `schema.prisma:1368`), `Producto.codigoBarras` opcional, `Presentacion.codigoBarras` único por negocio con `factorConversion` (`schema.prisma:1337`), `ProductoProveedor.codigoProveedor`. GTIN validado con dígito de control (`apps/api/src/catalog/gtin.ts`). **No había** QR propio ni otros identificadores, ni un resolvedor de códigos.
- **Variantes**: no existe `ProductVariant`. La regla 8 de v0.1 («identificar por SKU de variante») se cumple identificando el **producto**; una presentación (pack, caja) se identifica por su código de barras y cuenta su factor.
- **Depósitos**: `Ubicacion` existe sin API; todo lote va a la principal (trigger `20261120010000`, D-INV-03 A).
- **Stock**: suma de `Lote.cantidad`; cambios solo por `MovimientoStock` con motivo, costo y auditoría.
- **Conteo físico** (P-INV-07): planilla de hasta 300 productos, `POST /inventario/conteos` en `SERIALIZABLE`; rechaza todo si el stock cambió desde la planilla; productos con vencimiento se cuentan lote por lote.
- **Impresión**: solo el comprobante de venta (`@media print` en `panel.css`). No había impresión de etiquetas.
- **QR**: la app ya usa `qrcode` (perfil, MFA) para generar imágenes.

## 12. Procesos TO-BE

1. **Identificar** (P-QR-01): generar el QR de un producto (idempotente) y asociar códigos externos. BPMN `QR-identificar-imprimir.bpmn`.
2. **Imprimir** (P-QR-02): elegir productos y copias → trabajo → vista de impresión → enviado → el usuario confirma o marca fallido → reintentar sin nuevo QR.
3. **Escanear y contar** (P-QR-03): abrir sesión → lecturas (cámara, pistola, teclado; +1 o cantidad) → correcciones con motivo.
4. **Conciliar** (P-QR-04): finalizar (toma teórico) → diferencias → aprobar (ajusta una vez) o volver a contar o anular. BPMN `QR-inventario-escaneo.bpmn`.

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | Endpoint | Vista |
|---|---|---|---|---|
| P-QR-01a | Generar QR | Gestor | `POST /catalogo/productos/:id/qr` | QR-V01, QR-V02 |
| P-QR-01b | Asociar código externo | Gestor | `POST /catalogo/productos/:id/identificadores` | QR-V02 |
| P-QR-01c | Desactivar código / reemplazar QR | Gestor | `POST …/identificadores/:id/desactivar` | QR-V02 |
| P-QR-01d | Resolver un código | Sistema | `POST /catalogo/identificadores/resolver` (y dentro de cada lectura) | — |
| P-QR-02a | Preparar impresión | Gestor | `POST /catalogo/etiquetas/impresiones` | QR-V01, QR-V02 |
| P-QR-02b | Registrar resultado / reintentar | Gestor | `POST …/impresiones/:id/resultado`, `…/reintentar` | QR-V03 |
| P-QR-03a | Crear sesión | Gestor | `POST /inventario/sesiones` | QR-V04 |
| P-QR-03b | Leer / cargar cantidad | Gestor | `POST /inventario/sesiones/:id/lecturas` | QR-V05 |
| P-QR-03c | Corregir conteo | Gestor | `PATCH /inventario/sesiones/:id/conteos/:conteoId` | QR-V05 |
| P-QR-04a | Finalizar conteo | Gestor | `POST …/cerrar` | QR-V05 |
| P-QR-04b | Ver diferencias | Gestor, Vendedor | `GET …/diferencias` | QR-V06 |
| P-QR-04c | Aprobar ajustes | Gestor | `POST …/aprobar` | QR-V06 |
| P-QR-04d | Volver a contar / anular | Gestor | `POST …/reabrir`, `…/anular` | QR-V05, QR-V06 |
| P-QR-05 | Abrir el QR desde un celular | Cliente | `GET /:slug/tienda/qr/:token` | QR-V07 |

## 14. Casos de uso y escenarios

| ID | Escenario | Resultado |
|---|---|---|
| UC-QR-01 | Arroz a granel sin código: «Generar QR» | `WPS-…` nuevo; un segundo clic devuelve el mismo |
| UC-QR-02 | Coca-Cola con EAN; se agrega el UPC del proveedor | El UPC se guarda con origen FABRICANTE; si ya es de otro producto → 409 nombrando el producto |
| UC-QR-03 | Se imprimen 500 productos | Los que no tenían QR lo reciben en la misma transacción; el trabajo queda «Lista para imprimir» |
| UC-QR-04 | La ticketera se queda sin papel | «No salieron» → FALLIDO → «Reintentar» con los mismos QR |
| UC-QR-05 | Se escanea tres veces el QR | Conteo 3 |
| UC-QR-06 | Se escanea el pack x6 y se escribe 2 | Suma 12 unidades base |
| UC-QR-07 | La red reintenta la misma lectura | Cuenta una vez (misma clave) |
| UC-QR-08 | Después de finalizar se vende una unidad | Aprobar → 409 «Volvé a abrir el inventario…»; reabrir y finalizar toma el nuevo teórico |
| UC-QR-09 | Dos personas aprueban a la vez | Una aplica; la otra recibe «ya fue aprobada» |
| UC-QR-10 | Un cliente escanea la etiqueta con la cámara del celular | Producto publicado → página del producto; si no → «no disponible» |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-QR-01 | Como encargado quiero un QR para cada producto, aunque tenga EAN | Dado un producto sin QR, cuando genero, obtengo `WPS-` y el EAN se conserva |
| HU-QR-02 | Como encargado quiero imprimir etiquetas de muchos productos | Dado una selección con copias, cuando preparo, veo la vista previa al ancho del papel |
| HU-QR-03 | Como encargado quiero contar escaneando | Dado una sesión abierta, cuando escaneo, el conteo sube y el stock no cambia |
| HU-QR-04 | Como dueño quiero aprobar las diferencias una vez | Dado una sesión finalizada, cuando apruebo, el stock queda como lo contado y no se puede aprobar de nuevo |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-QR-001 | Un producto tiene a lo sumo un QR activo (v0.1 §4.3 r1) | Índice parcial `IdentificadorProducto_un_qr_activo` | IMPLEMENTADO |
| BR-QR-002 | Un producto puede tener varios códigos externos (r2) | `IdentificadorProducto` 1..n | IMPLEMENTADO |
| BR-QR-003 | Un código externo conserva su origen y su proveedor (r3) | `origen`, `proveedorId` | IMPLEMENTADO |
| BR-QR-004 | El token es único en todo Wapsell; los demás códigos, por negocio (r4, §9.3) | `IdentificadorProducto_qr_global`, `@@unique([businessId, tipo, valor])` | IMPLEMENTADO |
| BR-QR-005 | Un QR desactivado no se reutiliza ni vuelve a resolver (r5) | La fila queda con `activo=false`; el valor sigue ocupado | IMPLEMENTADO |
| BR-QR-006 | Cambiar nombre o precio no cambia el QR (r6) | El token no deriva de datos del producto | IMPLEMENTADO |
| BR-QR-007 | Un producto inactivo no genera QR, no se imprime, no se cuenta, y su QR público dice «no disponible» (r7) | `generateQr`, `create`, `scan`, `publicTarget` | IMPLEMENTADO |
| BR-QR-008 | Una presentación se identifica por su código y cuenta su factor (r8 adaptada) | `resolveCode` → `presentacion.factorConversion` | IMPLEMENTADO |
| BR-QR-009 | Un mismo GTIN con o sin ceros a la izquierda es un solo código | `gtinVariants` | IMPLEMENTADO |
| BR-QR-010 | Un código que identifica a dos productos no se cuenta | `pick` → 409 | IMPLEMENTADO |
| BR-QR-011 | Generar e imprimir son independientes; reimprimir no crea QR (§6.1) | `ensureQrs` | IMPLEMENTADO |
| BR-QR-012 | ENVIADO no es impreso; COMPLETADO solo con confirmación (§8.4, §12.1) | `canMove` | IMPLEMENTADO |
| BR-QR-013 | Cada lectura pertenece a una sesión abierta (§7.1) | `lockOpen` | IMPLEMENTADO |
| BR-QR-014 | Contar no toca el stock (§14 r1) | Ninguna escritura de Lote en `scan`/`correct` | IMPLEMENTADO |
| BR-QR-015 | Una lectura repetida (misma clave) cuenta una vez | `@@unique([businessId, claveIdempotencia])` | IMPLEMENTADO |
| BR-QR-016 | Una sesión se aprueba una sola vez (§14 r3, r4) | `updateMany` CERRADA→APROBADA en `SERIALIZABLE` | IMPLEMENTADO |
| BR-QR-017 | Si el stock cambió desde que se finalizó, la aprobación se rechaza entera | `countIn` compara `cantidadSistema` | IMPLEMENTADO |
| BR-QR-018 | Productos con vencimiento se cuentan en la sesión pero se ajustan lote por lote en Conteo físico | `seAjusta=false`, `approve` los omite | IMPLEMENTADO (D-INVQR-05) |
| BR-QR-019 | Solo se ajustan los productos escaneados (inventario parcial) | `approve` usa los conteos de la sesión | IMPLEMENTADO |
| BR-QR-020 | Las lecturas no se editan ni se borran dentro del negocio | `REVOKE UPDATE, DELETE ON "LecturaInventario" FROM wapsell_app` | IMPLEMENTADO |

## 17. Validaciones y excepciones

| HTTP | Caso | Mensaje |
|---|---|---|
| 400 | Código vacío | «Leé o escribí un código.» |
| 400 | GTIN inválido o de otro largo | Mensajes de `gtinProblem` y «Un código EAN-13 tiene 13 números; este tiene 12.» |
| 400 | Cantidad con decimales en una unidad entera | «Esta unidad se cuenta en números enteros.» (`quantities.ts`) |
| 400 | Producto desactivado | «… está desactivado: no se cuenta.» / «activalo para generar su QR.» |
| 400 | Finalizar sin lecturas | «Todavía no contaste nada en este inventario.» |
| 404 | Código no encontrado o de otro negocio | «No encontramos un producto con ese código…» |
| 404 | QR reemplazado | «Ese QR fue reemplazado: imprimí la etiqueta nueva del producto.» |
| 409 | Código en dos productos | «Ese código está cargado en más de un producto (…)» |
| 409 | Código ya asociado | «Ese código ya está asociado a «…».» |
| 409 | Estado inválido | «No se puede aprobar este inventario: ya fue aprobada.» |
| 409 | Stock movido | «El stock cambió mientras contabas: … Volvé a abrir el inventario, recontá esos productos y cerralo de nuevo.» |
| 409 | Transición de impresión inválida | «La impresión está creado: no puede pasar a completado.» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Producto {
    EXISTENTE
  }
  class Presentacion {
    EXISTENTE
    codigoBarras
    factorConversion
  }
  class IdentificadorProducto {
    IMPLEMENTADO
    tipo
    valor
    origen
    activo
  }
  class TrabajoImpresion {
    IMPLEMENTADO
    estado
    anchoPapel
    totalEtiquetas
    intentos
  }
  class TrabajoImpresionItem {
    IMPLEMENTADO
    copias
  }
  class SesionInventario {
    IMPLEMENTADO
    estado
    ubicacion
  }
  class ConteoInventario {
    IMPLEMENTADO
    cantidadContada
    cantidadTeorica
  }
  class LecturaInventario {
    IMPLEMENTADO
    tipo
    fuente
    cantidad
    claveIdempotencia
  }
  class MovimientoStock {
    EXISTENTE
  }
  Producto "1" --> "*" IdentificadorProducto
  Producto "1" --> "*" Presentacion
  TrabajoImpresion "1" --> "*" TrabajoImpresionItem
  TrabajoImpresionItem --> IdentificadorProducto : QR usado
  SesionInventario "1" --> "*" ConteoInventario
  ConteoInventario "1" --> "*" LecturaInventario
  SesionInventario ..> MovimientoStock : al aprobar (StockEntriesService)
```

## 19. Modelo de datos conceptual y lógico

Contraste v0.1 §9.1 → Prisma:

| v0.1 | Prisma | Decisión |
|---|---|---|
| ProductIdentifier | `IdentificadorProducto` | IMPLEMENTADO. Los códigos que ya existían (código interno, código de barras del producto y de la presentación, código de proveedor) **no se copian**: el resolver los lee donde están |
| ProductLabel | — | No se creó: hay una sola plantilla (§8.2). El ancho va en el trabajo. PROPUESTO si se piden plantillas |
| PrintJob / PrintJobItem | `TrabajoImpresion` / `TrabajoImpresionItem` | IMPLEMENTADO |
| InventorySession | `SesionInventario` | IMPLEMENTADO |
| InventoryCount | `ConteoInventario` | IMPLEMENTADO |
| InventoryCountEvent | `LecturaInventario` | IMPLEMENTADO |
| Product, Warehouse, StockMovement | `Producto`, `Ubicacion`, `MovimientoStock` | EXISTENTE, reutilizados |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ IdentificadorProducto : "businessId"
  Producto ||--o{ IdentificadorProducto : "(businessId, productoId)"
  Proveedor ||--o{ IdentificadorProducto : "proveedorId?"
  TrabajoImpresion ||--o{ TrabajoImpresionItem : "(businessId, trabajoId)"
  IdentificadorProducto ||--o{ TrabajoImpresionItem : "identificadorId"
  Usuario ||--o{ TrabajoImpresion : "creadoPorId"
  Ubicacion ||--o{ SesionInventario : "ubicacionId"
  SesionInventario ||--o{ ConteoInventario : "(businessId, sesionId)"
  ConteoInventario ||--o{ LecturaInventario : "(businessId, conteoId)"
  Presentacion ||--o{ LecturaInventario : "presentacionId?"
  IdentificadorProducto {
    uuid id PK
    string businessId FK
    string productoId FK
    enum tipo "QR_WAPSELL|EAN13|EAN8|UPC|GTIN14|PROVEEDOR|OTRO"
    string valor "token, dígitos o mayúsculas"
    enum origen "WAPSELL|FABRICANTE|PROVEEDOR|NEGOCIO"
    bool activo
    datetime desactivadoAt
  }
  TrabajoImpresion {
    uuid id PK
    enum estado "CREADO|ENVIADO|ACEPTADO|COMPLETADO|FALLIDO"
    int anchoPapel "58|80"
    string medio "NAVEGADOR"
    int totalEtiquetas
    int etiquetasConfirmadas
    int intentos
    string claveIdempotencia "único por negocio"
  }
  SesionInventario {
    uuid id PK
    string ubicacionId FK
    enum estado "ABIERTA|CERRADA|APROBADA|ANULADA"
    string referenciaAjuste "referenciaId de los movimientos"
  }
  ConteoInventario {
    uuid id PK
    decimal cantidadContada "18,4 ≥ 0"
    decimal cantidadTeorica "18,4, al finalizar"
  }
  LecturaInventario {
    uuid id PK
    enum tipo "ESCANEO|MANUAL|CORRECCION"
    enum fuente "CAMARA|LECTOR|TECLADO"
    decimal cantidad "delta en unidades base"
    decimal cantidadResultante
    string claveIdempotencia "único por negocio"
  }
```

Restricciones extra (migración `20261221230000_inventario_qr_etiquetas_escaneo`): índices parciales `un_qr_activo` y `qr_global`; checks de ancho (58/80), copias > 0, total > 0, conteos ≥ 0 y desactivado con fecha; **RLS** `negocio` en las 6 tablas; todas las FKs entre tablas de negocio llevan el negocio (ADR-DAT-020) con `RESTRICT`.

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> CREADO : preparar (CATALOG_MANAGE)
  CREADO --> ENVIADO : se abrió el diálogo de impresión
  CREADO --> FALLIDO
  ENVIADO --> ACEPTADO : agente aceptó (futuro)
  ENVIADO --> COMPLETADO : la persona o el dispositivo confirma
  ENVIADO --> FALLIDO
  ACEPTADO --> COMPLETADO
  ACEPTADO --> FALLIDO
  FALLIDO --> CREADO : reintentar (mismos QR)
  COMPLETADO --> CREADO : imprimir de nuevo
```

```mermaid
stateDiagram-v2
  [*] --> ABIERTA : crear (INVENTORY_ADJUST) · INVENTARIO_SESION_INICIADA
  ABIERTA --> ABIERTA : lectura / corrección
  ABIERTA --> CERRADA : finalizar · toma teórico · INVENTARIO_SESION_CERRADA
  CERRADA --> ABIERTA : volver a contar · borra teórico · INVENTARIO_SESION_REABIERTA
  CERRADA --> APROBADA : aprobar · countIn · INVENTARIO_SESION_APROBADA + STOCK_CONTEO
  ABIERTA --> ANULADA : anular
  CERRADA --> ANULADA : anular
  APROBADA --> [*]
  ANULADA --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(gestor, "Gestor de stock", "Imprime etiquetas y cuenta")
  Person(cliente, "Cliente", "Escanea la etiqueta con su celular")
  System(panel, "Panel Wapsell", "React Router (apps/wapsell-remix)")
  System(api, "API Wapsell", "NestJS (apps/api)")
  SystemDb(db, "PostgreSQL", "RLS por negocio")
  System_Ext(printer, "Ticketera térmica", "Instalada en el sistema operativo")
  Rel(gestor, panel, "Usa")
  Rel(cliente, panel, "Abre /tienda/:slug/p/:token")
  Rel(panel, api, "HTTPS JSON")
  Rel(api, db, "Prisma · wapsell_app")
  Rel(panel, printer, "Diálogo de impresión del navegador")
```

Componentes (API): `ProductIdentificationController` + `ProductIdentificationService` + `LabelPrintService` + `code-resolver.ts` en `catalog/`; `InventorySessionsController` + `InventorySessionsService` en `inventory/`; `StockEntriesService.countIn`; ruta pública en `PublicStoreController`. Monolito modular, sin servicios nuevos (v0.1 §5.2).

## 23. Arquitectura backend

- **Aislamiento**: los 6 modelos están en `MODELS_WITH_BUSINESS_ID` (`company-scope.extension.ts`) y con RLS; las referencias usan claves compuestas con el negocio.
- **Resolver** (`code-resolver.ts`): función pura sobre el cliente del negocio; clasifica (URL del QR, `WPS-`, token, GTIN con dígito de control, texto), busca en las fuentes existentes y en `IdentificadorProducto`, y rechaza ambigüedades.
- **QR**: `ensureQrs` inserta con `createMany(skipDuplicates)` (ON CONFLICT DO NOTHING) y relee, así sirve dentro de una transacción y ante pedidos simultáneos o colisión de token.
- **Sesiones**: cada lectura bloquea la fila de la sesión (`updateMany … where estado='ABIERTA'`), así las lecturas de una sesión van de a una y no hay lecturas después de finalizar. Finalizar y aprobar corren en `SERIALIZABLE`.
- **Aprobación**: refactor sin cambio de comportamiento: `StockEntriesService.count` ahora envuelve `countIn(tx, …)`; la sesión llama a `countIn` en su propia transacción (P-INV-07 sigue igual, `p19-5` en verde).

## 24. APIs, DTOs y contratos

Rutas reales (difieren de v0.1 §10.2 para seguir los prefijos existentes `/catalogo` e `/inventario`):

| v0.1 | Implementado | Permiso |
|---|---|---|
| `POST /products/:id/identifiers` | `POST /catalogo/productos/:productoId/identificadores` `{tipo, valor, proveedorId?}` | CATALOG_MANAGE |
| `GET /products/:id/identifiers` | `GET /catalogo/identificacion/:productoId` (detalle completo) | CATALOG_VIEW |
| — | `GET /catalogo/identificacion?search&filtro=con-qr\|sin-qr\|sin-codigo&familiaId&pagina` | CATALOG_VIEW |
| `POST /products/:id/qr` | `POST /catalogo/productos/:productoId/qr` → `{creado, qr:{identificadorId, token, codigo, url}}` | CATALOG_MANAGE |
| — | `POST /catalogo/productos/:productoId/identificadores/:identificadorId/desactivar` | CATALOG_MANAGE |
| `GET /products/resolve/:token`, `POST /identifiers/resolve` | `POST /catalogo/identificadores/resolver` `{codigo}` | CATALOG_VIEW |
| `POST /print-jobs` | `POST /catalogo/etiquetas/impresiones` `{anchoPapel, impresora?, claveIdempotencia, items[{productoId, copias}]}` | CATALOG_MANAGE |
| `GET /print-jobs[/:id]` | `GET /catalogo/etiquetas/impresiones[/:trabajoId]` | CATALOG_VIEW |
| `POST /print-jobs/:id/result` | `POST /catalogo/etiquetas/impresiones/:id/resultado` `{estado, error?, etiquetasConfirmadas?}` | CATALOG_MANAGE |
| `POST /print-jobs/:id/retry` | `POST /catalogo/etiquetas/impresiones/:id/reintentar` | CATALOG_MANAGE |
| `POST /inventory-sessions` | `POST /inventario/sesiones` `{nota?}` | INVENTORY_ADJUST |
| `GET /inventory-sessions/:id` | `GET /inventario/sesiones[/:sesionId]` | INVENTORY_VIEW |
| `POST /inventory-sessions/:id/scan` | `POST /inventario/sesiones/:id/lecturas` `{codigo, cantidad?, fuente, dispositivoId?, claveIdempotencia}` | INVENTORY_ADJUST |
| `PATCH …/counts/:countId` | `PATCH /inventario/sesiones/:id/conteos/:conteoId` `{cantidad, motivo, claveIdempotencia}` | INVENTORY_ADJUST |
| `POST …/close-count` | `POST /inventario/sesiones/:id/cerrar` | INVENTORY_ADJUST |
| — | `POST …/reabrir`, `POST …/anular` | INVENTORY_ADJUST |
| `GET …/reconciliation` | `GET /inventario/sesiones/:id/diferencias` | INVENTORY_VIEW |
| `POST …/approve` | `POST /inventario/sesiones/:id/aprobar` | INVENTORY_ADJUST |
| `GET /products/resolve/:token` (público) | `GET /:businessSlug/tienda/qr/:token` → `{disponible, productoId?}` | público |

Respuesta de una lectura (equivale a v0.1 §10.3): `{lectura:{id,tipo,cantidad,createdAt}, producto:{id,nombre,codigoInterno,unidadBase,controlaVencimiento}, presentacion, conteo:{id,cantidadContada}, aviso}`. `identifierType` no se pide: el resolver lo deduce (v0.1 §10.4 pasos 1-2).

## 25. Eventos de dominio e integración

v0.1 §15.1 pide eventos con `tenant_id`, `process_instance_id`, etc. Hoy no existe el outbox de D2 (D-INV-07 A aprobada, sin implementar). Mientras tanto cada hecho queda en la auditoría (§31) con negocio, usuario, entidad y fecha, y las lecturas en `LecturaInventario`, de donde se derivan:

| Evento v0.1 | Fuente hoy | Estado |
|---|---|---|
| PRODUCT_QR_GENERATED | AuditLog `PRODUCTO_QR_GENERADO` | IMPLEMENTADO como auditoría |
| PRODUCT_LABEL_PRINTED | AuditLog `ETIQUETAS_IMPRESION` + `TrabajoImpresion.estado` | IMPLEMENTADO como auditoría |
| PRODUCT_SCANNED | `LecturaInventario` (fuente, dispositivo, código) | IMPLEMENTADO como registro |
| INVENTORY_SESSION_STARTED | AuditLog `INVENTARIO_SESION_INICIADA` | IMPLEMENTADO como auditoría |
| INVENTORY_COUNT_RECORDED | `LecturaInventario` | IMPLEMENTADO como registro |
| INVENTORY_VARIANCE_DETECTED | `ConteoInventario` (contada − teórica) | IMPLEMENTADO como dato |
| INVENTORY_ADJUSTMENT_APPROVED | AuditLog `INVENTARIO_SESION_APROBADA` + `STOCK_CONTEO` | IMPLEMENTADO como auditoría |
| Todos, por outbox con el contrato canónico | — | PROPUESTO (D-INVQR-06) |

## 26. Arquitectura frontend

Rutas en `apps/wapsell-remix/app/routes/` bajo `_business.panel.inventario_.*`, con loaders y actions que llaman a la API con el token de la sesión (`apiRequest`). Helpers puros y tipos en `utils/identification.ts` (tests en `tests/identification.test.ts`). Cámara en `components/panel/InventoryScan.tsx` (`BarcodeDetector`). Imágenes de QR generadas en el servidor con `qrcode` (ya dependencia). Estilos en `styles/panel.css`: contenedor común `.ws-workspace` (7/5, marco §3.2) y etiquetas `.ws-label` con ancho en mm.

## 27. Especificación de vistas y navegación

```mermaid
flowchart TD
  NAV[Gestión de Inventario] --> V01[QR-V01 Etiquetas y QR]
  NAV --> V04[QR-V04 Inventarios]
  V01 --> V02[QR-V02 Detalle del producto]
  V01 --> V03[QR-V03 Imprimir trabajo]
  V02 --> V03
  V04 --> V05[QR-V05 Escanear sesión]
  V05 --> V06[QR-V06 Diferencias]
  V06 --> V05
  CLI[Cámara del cliente] --> V07[QR-V07 QR público]
  V07 --> PROD[Página del producto en la tienda]
```

Tabs agregadas a la sección (roles OWNER, ADMIN, GESTOR_DE_STOCK): **Etiquetas y QR** y **Inventarios** (no duplican la sidebar, regla 8).

### QR-V01 — Etiquetas y QR (`/panel/inventario/etiquetas`; v0.1 Vista 1 + Vista 3)

- Encabezado: eyebrow del negocio, «Etiquetas y QR», acción «Inventario por escaneo».
- KPIs (4): productos activos, con QR, sin QR, sin código de fabricante (las tres últimas filtran).
- Filtros: búsqueda (nombre, código, EAN) y «Identificación».
- Workspace 7/5: tabla (elegir, producto → V02, código de fabricante y otros, QR o «Sin QR», copias, «Generar QR»), paginación «Mostrando X–Y de N productos»; panel derecho «Imprimir etiquetas» (resumen, ancho 58/80, ticketera opcional, «Preparar impresión») y «Últimas impresiones».
- Flujo: tildar → copias → Preparar → validación (1–50 copias, ≤ 2000) → `POST impresiones` con clave → QR faltantes creados → redirección a V03 → auditoría `ETIQUETAS_IMPRESION`.
- Estados: error de carga (alerta), vacío por filtro, éxito/errores del action. Sin permiso de gestión: sin selección ni botones.

### QR-V02 — Identificación del producto (`/panel/inventario/etiquetas/:productoId`; v0.1 Vista 2)

Tabla de todos los códigos (interno, de barras principal, de cada presentación con su factor, de proveedores, externos con origen y «Desactivar»); formulario «Asociar código» (tipo, código, proveedor); panel derecho con la imagen del QR, `WPS-…`, «Descargar QR», «Reemplazar QR», «Generar QR» si no tiene, imprimir este producto (copias, papel) e historial de impresión. QR reemplazados listados con fecha.

### QR-V03 — Imprimir (`/panel/inventario/etiquetas/imprimir/:trabajoId`)

Vista previa al ancho del papel (una etiqueta por copia, línea de corte), estado con pill, «Imprimir» (registra ENVIADO y abre el diálogo), «¿Salieron bien?» Sí → COMPLETADO / No → FALLIDO, «Reintentar» / «Imprimir de nuevo». Avisa si un QR fue reemplazado después de preparar (esa etiqueta no se imprime). Consejos de papel térmico y lector 2D.

### QR-V04 — Inventarios (`/panel/inventario/sesiones`; v0.1 Vista 6, sección sesiones)

KPIs (4): total, contando, por aprobar, aprobados. Filtro por estado. Tabla: empezado (→ V05 o V06), nota, quién, productos, estado. Panel «Nuevo inventario» con nota. El historial de impresiones vive en V01 y V02 (v0.1 lo agrupaba en Vista 6).

### QR-V05 — Escanear (`/panel/inventario/sesiones/:sesionId`; v0.1 Vista 4)

KPIs: productos contados, lecturas, estado, con vencimiento. Tabla «Lo contado» con «Corregir» (cantidad + motivo). Panel «Escanear»: campo código con foco (la pistola escribe y Enter), cantidad opcional, fuente, «Sumar», cámara; mensaje de la última lectura (`aria-live`); «Últimas lecturas»; «Finalizar conteo» y «Anular» (con confirmación). Cada lectura lleva una clave nueva generada en el navegador.

### QR-V06 — Diferencias (`/panel/inventario/sesiones/:sesionId/diferencias`; v0.1 Vista 5)

KPIs: contados, coinciden, unidades que faltan, que sobran. Tabla teórico / físico / diferencia (pill), aviso por producto con vencimiento y por stock movido desde el cierre (fila resaltada). «Exportar» (CSV con `;`), «Aprobar ajustes» (confirmación con el resumen) y «Volver a contar».

### QR-V07 — QR público (`/tienda/:slug/p/:token`)

Producto activo y publicado → redirige a la página del producto. Si no, «Este producto no está disponible en la tienda» (404, `noindex`), sin decir por qué.

Responsive: workspace apilado bajo 1280 px; tablas con scroll en su contenedor; el escáner se usa en celular (campo, cámara y cantidad en una columna).

## 28. Integración con Process Intelligence & Data Mining

- **Casos de análisis** (v0.1 §15.2): cobertura QR (KPI de V01), duración de sesiones (`createdAt` → `cerradaAt` → `aprobadaAt`), lecturas por minuto y por fuente, correcciones por sesión (retrabajo), diferencias por producto y frecuencia, sesiones rechazadas por stock movido, reimpresiones e impresiones fallidas.
- **Process Mining**: instancia = sesión; actividades = INICIADA, lecturas, CERRADA, REABIERTA, APROBADA/ANULADA; variantes «reabrir antes de aprobar», «anular».
- **Data Mining** (PROPUESTO): productos con diferencias recurrentes, predicción de qué contar primero. Alertas sobre procesos y productos, nunca sobre personas (D-CASH-20).
- **Gobierno**: idempotencia por clave; orden por `createdAt`; aislamiento por negocio; el outbox (D-INVQR-06) agregará `correlation_id = sesionId` y `causation_id`.

## 29. Seguridad y aislamiento multi-tenant

| Control v0.1 §13 | Implementación |
|---|---|
| Aislamiento | Extensión de negocio + RLS en las 6 tablas; claves compuestas; test UAT-11 |
| Autorización en backend | `@CanonicalPermission` + legado en cada endpoint |
| QR público opaco | Token aleatorio; la respuesta pública es solo `{disponible, productoId}` |
| Impresión de otro negocio | El trabajo y sus items llevan el negocio; un id ajeno da 404 |
| Auditoría | §31 |
| Idempotencia | Claves únicas por negocio en trabajos y lecturas |

## 30. Integridad transaccional y concurrencia

Lecturas serializadas por sesión (bloqueo de fila); generación de QR sin errores de transacción ante colisiones (`ON CONFLICT DO NOTHING` + relectura); finalizar y aprobar en `SERIALIZABLE`; aprobar compara el teórico con el stock actual dentro de la misma transacción (`countIn`); test de dos aprobaciones simultáneas.

## 31. Auditoría y trazabilidad

Acciones nuevas en `audit-catalog.ts` (tema «Stock»): `PRODUCTO_QR_GENERADO`, `PRODUCTO_IDENTIFICADOR_AGREGADO`, `PRODUCTO_IDENTIFICADOR_DESACTIVADO`, `ETIQUETAS_IMPRESION`, `INVENTARIO_SESION_INICIADA`, `…_CERRADA`, `…_REABIERTA`, `…_APROBADA`, `…_ANULADA`. Los ajustes siguen escribiendo `STOCK_CONTEO` y `MovimientoStock` (motivo «Conteo físico: Inventario por escaneo XXXXXXXX», `referenciaId` guardado en la sesión).

## 32. Observabilidad y métricas

Sin métricas nuevas de infraestructura. Las respuestas 409 por stock movido y ambigüedad son medibles por los logs HTTP existentes. PROPUESTO: contador de lecturas no encontradas por negocio (calidad de identificación, v0.1 §15.2).

## 33. Requisitos no funcionales

Resolución con consultas por índice (`@@unique([businessId, tipo, valor])`, `codigoInterno`, `codigoBarras`); p95 < 500 ms a validar en infraestructura real (v0.1 §16). Trabajos de hasta 2000 etiquetas. Lecturas confirmadas persisten antes de responder. Interfaz usable en celular.

## 34. Testing y estrategia QA

Ejecutados en este PR:

- API unit: `src/catalog/product-identifiers.spec.ts` (12): token, clasificación de lecturas, variantes GTIN, normalización.
- API integración: `test/integration/ssd-inv-qr-001-identificacion-inventario.integration-spec.ts` (15) contra PostgreSQL con roles y RLS: QR idempotente y concurrente, colisiones de GTIN, resolución por URL/código/GTIN/presentación/proveedor, aislamiento, reemplazo de QR, URL pública, cobertura, trabajos en lote e idempotentes, transiciones de impresión, lecturas y factor, idempotencia de lecturas, correcciones, cierre y aprobación con movimientos y auditoría, rechazo por stock movido, doble aprobación, sesión de otro negocio.
- Regresión: `p19-5-carga-inicial-conteo` (refactor de `count`), `s-v1-05-inventory-*`, `f1-inventory-security`, `tenant-isolation`, `b3-tenant-isolation`, `p18-10-rls-por-negocio`, `t12-4a-business-id-rls`, `composite-references.spec`, `decimal-precision.spec`.
- Panel: `tests/identification.test.ts` (13) y `tests/nav-roles.test.ts`.
- Pendiente (hardware, v0.1 §17.3): ticketeras 58/80 mm, pistola USB y Bluetooth 2D, cámara Android e iOS.

## 35. Criterios UAT

| UAT | Cubierto por |
|---|---|
| UAT-01 Generar QR para productos sin identificación | Integración «UAT-01/UAT-03» |
| UAT-02 Conservar EAN original | Integración «UAT-02» |
| UAT-03 No generar un segundo QR al reimprimir | Integración «UAT-04/UAT-03» |
| UAT-04 Imprimir un lote | Integración «UAT-04» + vista QR-V03 |
| UAT-05 Escanear QR desde celular | API cubierta; cámara a validar en dispositivos (D-INVQR-03) |
| UAT-06 Escanear desde pistola 2D | Campo con Enter; a validar con hardware |
| UAT-07 Reconocer EAN asociados | Integración «resolves …» |
| UAT-08 Contar múltiples unidades | Integración «UAT-05..09» |
| UAT-09 Comparar teórico y físico | Integración «UAT-09/10/12» |
| UAT-10 Aprobar ajustes con autorización | Integración + `INVENTORY_ADJUST` |
| UAT-11 Impedir acceso de otro tenant | Integración «UAT-11» (×2) |
| UAT-12 Mantener auditoría | Integración «UAT-09/10/12» |

## 36. Migración y compatibilidad

Migración `20261221230000_inventario_qr_etiquetas_escaneo`: solo agrega 6 enums, 6 tablas, índices, checks y políticas RLS; no toca datos existentes. `grants.sql` agrega `REVOKE UPDATE, DELETE ON "LecturaInventario" FROM wapsell_app`. Cambio de comportamiento: ninguno en endpoints existentes (`count` envuelve `countIn`). Despliegue: lo hace el pipeline de deploy existente (`prisma migrate deploy` + `grants.sql`); este documento no lo ejecuta. Los productos no tienen QR hasta que se genera o se imprime.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Tratamiento |
|---|---|
| Cambiar el slug de la tienda rompe la URL de etiquetas ya impresas | D-INVQR-01; el código `WPS-` sigue resolviendo en el escáner |
| Ticketera sin driver del sistema | D-INVQR-02 (QZ Tray o agente) |
| iOS sin lector de códigos en el navegador | D-INVQR-03; la pistola y el teclado funcionan |
| QR chico o papel deteriorado | Tamaño por ancho (30/38 mm), consejos en QR-V03 |
| Sesiones concurrentes sobre el mismo producto | La segunda aprobación se rechaza si la primera movió el stock |

### 37.2 Decisiones

| ID | Pregunta | A | B | C | Sugerida (implementada) |
|---|---|---|---|---|---|
| D-INVQR-01 | ¿Qué URL lleva el QR? | `/{web}/tienda/{slug}/p/{token}`: resuelve por la tienda, sin acceso entre negocios | `/{web}/p/{token}` global: necesita leer con el rol de sistema (agregar una excepción a `system-client-allowlist.json`) | Sin URL: solo `WPS-…` | **A** |
| D-INVQR-02 | ¿Cómo se imprime? | Diálogo del navegador con la ticketera instalada en el sistema operativo | QZ Tray (instalación en la PC y certificado para imprimir sin diálogo, ESC/POS) | Wapsell Print Agent propio | **A** (B como siguiente paso si piden imprimir sin diálogo) |
| D-INVQR-03 | ¿Cámara en iPhone? | Lector del navegador (Chrome Android sí, Safari iOS no) | Sumar una librería JS de lectura (p. ej. ZXing) | App nativa | **A** ahora, **B** si usan iPhone |
| D-INVQR-04 | ¿Quién escanea y quién aprueba? | Todo con `INVENTORY_ADJUST`, como el conteo físico | Escanear con un permiso nuevo o `INVENTORY_MOVE`, aprobar con `INVENTORY_ADJUST` | Exigir que apruebe otra persona | **A** |
| D-INVQR-05 | ¿Productos con vencimiento en la sesión? | Se cuentan; se ajustan lote por lote en Conteo físico | La lectura pide el lote | Excluirlos de las sesiones | **A** |
| D-INVQR-06 | ¿Eventos PI? | Auditoría + tablas hoy; outbox de D2 cuando exista (D-INV-07 A) | Tabla de eventos propia | Nada | **A** |
| D-INVQR-07 | ¿Documento separado o capítulo de SSD-INV-001? | SSD-INV-QR-001 separado, referenciado desde SSD-INV-001 | Fusionarlo en SSD-INV-001 | — | **A** |

## 38. Matriz de trazabilidad

| Regla | Origen v0.1 | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-QR-001, 004, 005 | §4.3 r1, r4, r5 | P-QR-01a/c | `/catalogo/productos/:id/qr`, `…/desactivar` | V01, V02 | UAT-01/03, rule 5, concurrente |
| BR-QR-002, 003, 009 | §4.3 r2, r3 | P-QR-01b | `…/identificadores` | V02 | UAT-02 |
| BR-QR-007 | §4.3 r7 | P-QR-05 | `/:slug/tienda/qr/:token` | V07 | rule 7; `identification.test.ts` |
| BR-QR-008, 010 | §4.3 r8, §10.4 | P-QR-01d | `/catalogo/identificadores/resolver` | V05 | resolves…; UAT-05..09 |
| BR-QR-011, 012 | §6.1, §12.1 | P-QR-02 | `/catalogo/etiquetas/impresiones*` | V01, V03 | UAT-04/03; §12.1 |
| BR-QR-013..015 | §7.1, §13 | P-QR-03 | `/inventario/sesiones/:id/lecturas`, `…/conteos/:id` | V05 | UAT-05..09 |
| BR-QR-016..019 | §14 | P-QR-04 | `…/cerrar`, `…/aprobar` | V06 | UAT-09/10/12; §14; simultáneas |
| BR-QR-020 | §9.3 | — | — | — | `grants.sql` |

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  actor G as Gestor
  participant P as Panel (QR-V05)
  participant A as API InventorySessions
  participant R as code-resolver
  participant DB as PostgreSQL
  G->>P: pistola escribe WPS-7KX9M2QA + Enter
  P->>A: POST /inventario/sesiones/:id/lecturas {codigo, fuente, claveIdempotencia}
  A->>DB: ¿lectura con esa clave? (reintento)
  A->>R: resolveCode(codigo)
  R->>DB: IdentificadorProducto QR_WAPSELL activo
  A->>DB: BEGIN · UPDATE sesión WHERE ABIERTA (bloqueo)
  A->>DB: conteo += cantidad · INSERT lectura
  A->>DB: COMMIT
  A-->>P: producto, conteo
  P-->>G: «Coca-Cola: 12 contadas.»
```

```mermaid
sequenceDiagram
  actor G as Gestor
  participant A as API InventorySessions
  participant S as StockEntriesService
  participant DB as PostgreSQL
  G->>A: POST …/aprobar
  A->>DB: BEGIN SERIALIZABLE · UPDATE sesión CERRADA→APROBADA
  alt ya aprobada / no cerrada
    A-->>G: 409
  end
  A->>S: countIn(tx, conteos con diferencia, sin vencimiento)
  S->>DB: compara teórico con lotes actuales
  alt el stock cambió
    S-->>A: 409 → ROLLBACK (sigue CERRADA)
  else
    S->>DB: lotes + MovimientoStock + AuditLog STOCK_CONTEO
    A->>DB: referenciaAjuste · AuditLog INVENTARIO_SESION_APROBADA · COMMIT
    A-->>G: diferencias aprobadas
  end
```

## 40. BPMN 2.0 y diagramas complementarios

En [`SSD-INV-QR-001-bpmn/`](SSD-INV-QR-001-bpmn/), con DI (conceptuales, `isExecutable="false"`; el motor BPMN no se toca):

- `QR-identificar-imprimir.bpmn` — P-QR-01 y P-QR-02 (v0.1 §6).
- `QR-inventario-escaneo.bpmn` — P-QR-03 y P-QR-04 (v0.1 §7).
