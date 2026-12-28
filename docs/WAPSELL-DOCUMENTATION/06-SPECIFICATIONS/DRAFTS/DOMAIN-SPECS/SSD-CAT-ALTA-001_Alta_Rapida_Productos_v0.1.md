# SSD-CAT-ALTA-001 — Alta rápida de productos: foto, sugerencia, código y QR en un solo recorrido

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner), **IMPLEMENTADO** o **DEPRECADO**. Este documento no autoriza migraciones contra bases compartidas, despliegues ni contratos con proveedores de IA.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CAT-ALTA-001 |
| Versión | 0.1 (esqueleto `ssd-modulo`, vistas con `panel-layout` marco v1.1) |
| Estado | **DRAFT**. D-ALTA-01, 02, 05, 06, 09 y 10 **APROBADAS** (Owner, 2026-12-22). D-ALTA-04, 07, 08 y 11 **APROBADAS A** y D-ALTA-03 **APROBADA C** (Owner, 2026-12-23, §37.2). Etapa 1 (sin IA) en implementación |
| Fecha | 2026-12-22 |
| Dominio | Catálogo (Mercadería). Extiende SSD-CAT-001 (P-CAT-01 «Crear producto») y usa SSD-INV-QR-001 (lector de códigos, identificadores, QR) |
| Se usa en | **Panel del negocio**: Gestión de Inventario › Productos (hoy «Mercadería») |
| AS-IS verificado | `origin/main` `fedb26f4` (merge de #658), 2026-12-22 |
| BPMN | [`SSD-CAT-ALTA-001-bpmn/`](SSD-CAT-ALTA-001-bpmn/) |

Pedido del Owner (2026-12-22, textual): «quiero mejorar la experiencia de usuario […] para crear un producto, escanear o crear un código QR, está todo muy separado y tiene que ser más rápido, intuitivo y práctico […] primero en la solapa Mercadería tiene que estar al principio + Nuevo Producto, y con un card más grande y visible (respetando por ahora los mismos colores); una vez que hago click ahí saco la foto del producto; con la foto tiene que haber un software que entienda la etiqueta y que sugiera categoría, subcategoría, título y algunos atributos, ejemplo 750 cc, color bordó […] se aprueba o no la sugerencia, y en el mismo onboarding se lee el código de barras o QR […] se le crea la nueva etiqueta QR (como opcional) […] se guarda el nuevo producto […] además quiero que agregues a mercadería una solapa de Producto, y de ahí el card Nuevo Producto».

Decisiones del Owner tomadas en la conversación (2026-12-22):
- Lectura sin IA: se le explicó que solo el código de barras da precisión excelente sin IA (§11.3). Esto dio origen a D-ALTA-04.
- Proveedor: «si, vamos con Wapsell pone la IA». Es D-ALTA-01 A.

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-22 | Primer SSD: AS-IS del alta (P-CAT-01), recorrido de 5 pasos, fuentes de sugerencia (catálogo base, Open Food Facts, IA), lector de códigos y QR reutilizados, datos nuevos (atributos, uso de IA), vistas CAT-V01 (modificada) y CAT-V14 (nueva), PI, BPMN y decisiones D-ALTA-01..11 |
| 0.1.1 | 2026-12-23 | El Owner aprueba D-ALTA-04, 07, 08 y 11 (A) y D-ALTA-03 (C: elegir el modelo con fotos reales). No quedan decisiones pendientes en §37.2 |

## 2. Resumen ejecutivo

Hoy crear un producto, sacarle foto, cargarle el código de barras y darle un QR son **cuatro pantallas distintas**: Mercadería, Fotos, Etiquetas y QR, y el detalle del producto. Este SSD propone **un solo recorrido de 5 pasos**, pensado para el celular:

1. **Foto**: se abre la cámara.
2. **Sugerencia**: título, categoría, subcategoría y atributos. Cada dato se aprueba o se corrige.
3. **Código**: se escanea el código de barras o el QR, o se marca que no tiene. Hay un interruptor «Crear QR Wapsell».
4. **Precio**: precio de venta y costo.
5. **Revisar y guardar**: se crea todo junto y se ofrece imprimir la etiqueta o cargar otro.

La sugerencia sale de tres fuentes, en este orden (D-ALTA-04):

- **Catálogo base de Wapsell**, por código de barras. Es EXISTENTE.
- **Open Food Facts**, una base pública, por código de barras.
- **IA de Wapsell**: Wapsell contrata un proveedor y el comercio no configura nada (D-ALTA-01 A). Solo se usa si las dos anteriores no alcanzan.

Si ninguna fuente responde, el alta sigue igual y se completa a mano. **La IA ayuda, nunca bloquea.**

La entrada se rediseña así:
- la pestaña de productos pasa a ser la primera de la sección;
- arriba de todo aparece un card grande «+ Nuevo producto» (D-ALTA-02).

## 3. Contexto del negocio

Los comercios chicos cargan productos de a uno, muchas veces parados frente a la góndola con el celular. El formulario actual (CAT-V01) es de escritorio:
- 11 campos;
- jerarquía de categoría elegida a mano;
- el código de barras se tipea;
- la foto se sube después, en otra pantalla;
- el QR se genera en otra sección.

Con el escáner universal (SSD-INV-QR-001 v0.3), leer el código desde el celular ya está resuelto. Falta unir todo en un recorrido.

## 4. Problema y objetivos

| ID | Objetivo | Cómo se mide |
|---|---|---|
| O-ALTA-01 | Crear un producto completo (foto, código, categoría, precio) en menos de 60 s desde el celular | Duración inicio → guardado (§28) |
| O-ALTA-02 | Que la sugerencia acierte la mayoría de los campos | % de campos aprobados sin corregir, por fuente |
| O-ALTA-03 | Que ningún producto con código de barras quede sin él | % de altas con código o con QR |
| O-ALTA-04 | Costo de IA acotado y medible por negocio | Lecturas IA por negocio y por mes; costo estimado |
| O-ALTA-05 | No romper el alta actual ni sus reglas (D-CAT-08, D-CAT-09) | Tests de regresión de P-CAT-01 |

## 5. Alcance funcional y exclusiones

| Capacidad | Estado |
|---|---|
| Pestaña de productos primera + card grande «Nuevo producto» | PROPUESTO (D-ALTA-02) |
| Recorrido de 5 pasos (CAT-V14) | PROPUESTO |
| Foto con la cámara del celular (o archivo en la compu) | PROPUESTO; guarda con `POST /catalogo/productos/:id/fotos` EXISTENTE |
| Sugerencia por código: catálogo base | IMPLEMENTADO (2026-12-23, D-ALTA-04 A): `lookupCode` lee `CatalogoBaseItem.gtin` de los catálogos publicados; la categoría usa la equivalencia del negocio (D-CATB-02). Sin desplegar |
| Sugerencia por código: Open Food Facts | PROPUESTO (D-ALTA-11) |
| Sugerencia por foto con IA | PROPUESTO (D-ALTA-01 A aprobada; modelo D-ALTA-03) |
| Atributos del producto (750 cc, bordó…) | PROPUESTO, dato nuevo (D-ALTA-05) |
| Leer código de barras o QR en el alta | PROPUESTO reutilizando `CameraScanner` EXISTENTE (D-INVQR-03 B) |
| Crear QR Wapsell en el alta | PROPUESTO reutilizando `ensureQrs` EXISTENTE (D-ALTA-10) |
| Imprimir la etiqueta al terminar | PROPUESTO: enlaza a QR-V03 EXISTENTE |
| Cupo de lecturas IA por negocio | PROPUESTO (D-ALTA-07) |
| **Fuera de alcance** | Cobro automático de la IA (no existe facturación de Wapsell a negocios, §9); varias fotos en el alta (se suman después en CAT-V06); presentaciones (pack x6) en el alta; precio sugerido por IA; alta masiva por fotos; editar productos con este recorrido; conteo por visión (M38, WAP-INV-CV-001) |

## 6. Actores, roles y permisos

| Acción | Permiso | Roles hoy | Estado |
|---|---|---|---|
| Ver la pestaña y el card | `CATALOG_VIEW` | Owner, Admin, Vendedor, Gestor de stock | EXISTENTE |
| Usar el recorrido y crear | `CATALOG_MANAGE` + `PRICING_CHANGE` (igual que el alta actual) | **Owner, Admin** (`catalogAbilities().createProducts`) | EXISTENTE, se mantiene por D-CAT-09 A |
| Pedir sugerencia (incluida IA) | Los mismos del alta | Owner, Admin | PROPUESTO |
| Crear categoría o subcategoría sugerida | `CATALOG_MANAGE` | Owner, Admin, Gestor | EXISTENTE |
| Configurar el cupo de IA por negocio | Consola de plataforma (`PLATFORM_BUSINESSES_MANAGE`) | Equipo Wapsell | PROPUESTO (D-ALTA-07) |

Sin permiso de alta, el card no se muestra (como hoy el botón).

## 7. Contexto del dominio y DDD

Es un **caso de uso de aplicación** dentro de Catálogo, no un dominio nuevo. El agregado Producto no cambia de dueño. Se suman:
- un **servicio de sugerencias** («lector de etiquetas») con adaptadores por fuente;
- un **registro de uso de IA** por negocio.

Lenguaje: alta rápida, sugerencia, fuente, campo aprobado, campo corregido, atributo, cupo.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ALTA[Alta rápida<br/>CAT-V14] -->|crea| CAT[Catálogo<br/>Producto · Foto · Jerarquía]
  ALTA -->|código y QR| QR[Identificación QR<br/>SSD-INV-QR-001]
  ALTA -->|sugerencia por código| BASE[Catálogo base]
  ALTA -->|sugerencia por código| OFF[(Open Food Facts<br/>externo)]
  ALTA -->|sugerencia por foto| IA[(Proveedor de IA<br/>contratado por Wapsell)]
  PLT[Consola de plataforma] -->|cupo por negocio| ALTA
  AUD[Auditoría] -.-> ALTA
```

Relaciones:
- Alta rápida es **cliente** de Catálogo e Identificación: usa sus servicios dentro de una transacción.
- Con Open Food Facts y el proveedor de IA hay una **capa anticorrupción** (§23): sus respuestas se traducen a la forma de Wapsell y nunca se guardan tal cual.

## 9. Dependencias con otros dominios

| Dependencia | Para qué | Estado |
|---|---|---|
| SSD-CAT-001 P-CAT-01, `POST /catalogo/productos`, reglas de código interno, GTIN y jerarquía | El alta final usa las mismas validaciones | EXISTENTE |
| SSD-CAT-001 D-CAT-01 (alícuota de IVA) | Cuando se implemente, el paso 4 la pide | PROPUESTO en CAT; dependencia |
| SSD-CAT-001 D-CAT-07 (Mercadería al marco `panel-layout`) | CAT-V01 con `PageHeader`; el card nuevo va dentro de ese marco | PROPUESTO (aprobada) |
| SSD-INV-QR-001: `CameraScanner`, `IdentificadorProducto`, `ensureQrs`, QR-V03 | Leer código, guardar código externo, generar QR, imprimir | EXISTENTE |
| Fotos: `ProductPhotosService` (máx. 5 fotos, 5 MB) | Guardar la foto del paso 1 | EXISTENTE |
| Facturación de Wapsell a sus negocios (planes, suscripción) | Cobrar la IA | **No existe** (no hay modelo de plan ni suscripción en `schema.prisma`). D-ALTA-07 |
| Proveedor de IA (cuenta, clave, términos) | Sugerencia por foto | Se elige con el set de evaluación (D-ALTA-03 C); lo contrata el Owner |
| Open Food Facts (API pública, licencia ODbL) | Sugerencia por código | APROBADA (D-ALTA-11 A); falta medir cobertura |
| Process Platform D2 (outbox) | Eventos PI | PROPUESTO (D-CAT-02 A), no existe |

## 10. Glosario

| Término | Definición |
|---|---|
| Alta rápida | El recorrido de 5 pasos para crear un producto (CAT-V14) |
| Sugerencia | Datos propuestos (título, marca, categoría, subcategoría, unidad, atributos) que la persona aprueba o corrige |
| Fuente | De dónde salió la sugerencia: `CATALOGO_BASE`, `OPEN_FOOD_FACTS`, `IA` o `NINGUNA` |
| Atributo | Par nombre-valor que describe el producto: «Contenido: 750 cc», «Color: bordó» |
| Cupo | Cantidad de lecturas con IA por mes que tiene un negocio |
| Lectura IA | Una llamada al proveedor con una foto |

## 11. Procesos AS-IS

Verificado en `fedb26f4`:

### 11.1 Alta de producto (P-CAT-01)
- Desde `/panel/mercaderia`:
  - el botón «Nuevo producto» está en el encabezado (`?nuevo=1`) y abre el formulario lateral `ProductForm`;
  - campos: nombre, código interno (si falta, se genera), código de barras, marca, unidad, subcategoría, costo, precio minorista y mayorista, descuento y vencimiento.
- `POST /catalogo/productos` (`CreateProductDto`):
  - exige `familiaId`, `subfamiliaId`, `tipoId`, `subtipoId` (cuatro niveles; el panel muestra dos y usa el nodo `GEN`, D-CAT-06 A), `unidadBase`, `costo > 0` y `precioMinorista > 0`;
  - permisos `CATALOG_MANAGE` + `PRICING_CHANGE`;
  - el producto nace activo y sin publicar.
- La foto se sube después, desde el detalle o en `/panel/mercaderia/fotos` (`POST /catalogo/productos/:id/fotos`, hasta 5, 5 MB).
- El código de barras se tipea. Lectores: no hay en el alta.
- El QR se genera en Gestión de Inventario › Etiquetas y QR (QR-V01/V02).
- No existe el dato **atributos** en `Producto`. El catálogo base sí tiene `contenido` («500 ml»).
- No hay ninguna integración de IA en el repositorio (sin dependencias de proveedores LLM en `package.json`).

### 11.2 Navegación
Grupo «Gestión de Inventario» con pestañas: **Mercadería** (`/panel/mercaderia`, es el listado de productos, CAT-V01), Stock, Etiquetas y QR, Inventarios, Categorías, Ofertas, Precios, Importar, Fotos, Actividad (`AppShell.tsx` `navGroups`).

### 11.3 Lectura sin IA (análisis pedido por el Owner)

| Tarea | Sin IA externa | Precisión esperada |
|---|---|---|
| Leer código de barras / QR | ZXing (EXISTENTE) | Excelente |
| Datos por código | Catálogo base + Open Food Facts | Excelente si el código está en la base; nada si no está |
| Medidas («750 cc») | OCR (Tesseract.js / PaddleOCR) + reglas | Muy buena si el OCR lee bien |
| Título | OCR + reglas | Regular |
| Categoría | Comparar palabras con los productos del negocio | Regular; no sirve en el primer producto de cada tipo |
| Color | Promedio de color de la foto | Mala |

Conclusión registrada: sin IA, solo el código da precisión excelente. Por eso D-ALTA-04 propone código primero e IA después.

## 12. Procesos TO-BE

**P-ALTA-01 Alta rápida.**
1. Card «Nuevo producto» → paso 1: foto.
2. En paralelo, la persona puede escanear el código en el paso 3. Si el código ya está en un producto del negocio, se avisa «Ya existe: abrir producto» y el alta no sigue.
3. Sugerencia según D-ALTA-04:
   - con código: catálogo base → Open Food Facts;
   - si falta título o categoría y el negocio tiene IA habilitada y cupo: IA con la foto.
4. Paso 2: la persona aprueba o corrige cada dato. Si la categoría sugerida no existe, se ofrece crearla (D-ALTA-09).
5. Paso 3: código (si no se leyó antes) e interruptor de QR (D-ALTA-10).
6. Paso 4: precio y costo (D-ALTA-06).
7. Paso 5: se revisa y se guarda. Se crean en una transacción el producto, el identificador externo, el QR y los atributos; después se guarda la foto. Se ofrece «Imprimir etiqueta» (QR-V03) o «Cargar otro».

BPMN: `CAT-ALTA-alta-rapida.bpmn`.

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | Endpoint | Vista |
|---|---|---|---|---|
| P-ALTA-01a | Buscar por código | Owner/Admin | `GET /catalogo/productos/alta-rapida/codigo/:codigo` | CAT-V14 |
| P-ALTA-01b | Sugerir por foto (IA) | Owner/Admin, Sistema | `POST /catalogo/alta-rapida/sugerencia` | CAT-V14 |
| P-ALTA-01c | Crear categoría sugerida | Owner/Admin | `POST /catalogo/jerarquia/categorias[/:id/subcategorias]` (EXISTENTE) | CAT-V14 |
| P-ALTA-01d | Guardar el alta | Owner/Admin | `POST /catalogo/alta-rapida` | CAT-V14 |
| P-ALTA-01e | Imprimir etiqueta | Owner/Admin | `POST /catalogo/etiquetas/impresiones` (EXISTENTE) | QR-V03 |
| P-ALTA-02 | Configurar cupo IA | Plataforma | `PATCH /platform-admin/negocios/:id/ia` | Consola |

## 14. Casos de uso y escenarios

| ID | Escenario | Resultado |
|---|---|---|
| UC-ALTA-01 | Gaseosa con EAN que está en el catálogo base | Sin IA: título, marca, categoría y «Contenido: 1,5 L» precargados; la persona aprueba |
| UC-ALTA-02 | Vino con EAN que no está en el catálogo base pero sí en Open Food Facts | Título y contenido de OFF; la categoría se mapea a la del negocio o se propone crear «Vinos» |
| UC-ALTA-03 | Producto artesanal sin código | IA con la foto: «Dulce de leche artesanal 450 g · Almacén › Dulces · Peso: 450 g»; QR Wapsell prendido por defecto |
| UC-ALTA-04 | El EAN ya es de otro producto del negocio | «Ese código ya es de «X»» con enlace; no se crea duplicado (BR-CAT-010) |
| UC-ALTA-05 | Sin cupo de IA este mes | «Llegaste a tus N sugerencias del mes»; el alta sigue a mano |
| UC-ALTA-06 | El proveedor de IA tarda o falla | A los 20 s: «No pudimos leer la etiqueta. Completá los datos.»; no consume cupo |
| UC-ALTA-07 | La foto no es de un producto (una persona, un paisaje) | La IA devuelve sin datos; «No encontramos una etiqueta en la foto» |
| UC-ALTA-08 | La persona corrige la categoría sugerida | Se guarda lo corregido; se registra «corregido» para medir aciertos |
| UC-ALTA-09 | El celular está sin señal al guardar | Error de red; los datos quedan en la pantalla para reintentar con la misma clave (no se duplica) |
| UC-ALTA-10 | Un Gestor de stock abre la pestaña | No ve el card (D-CAT-09 A) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-ALTA-01 | Como dueño quiero empezar un producto con un toque | El card «+ Nuevo producto» es lo primero que veo en la pestaña de productos |
| HU-ALTA-02 | Como dueño quiero que una foto complete los datos | Dada una foto legible, veo título, categoría, subcategoría y atributos sugeridos en ≤ 10 s (p90) |
| HU-ALTA-03 | Como dueño quiero aprobar o corregir cada dato | Cada campo tiene «✔» y «✏»; «Aprobar todo» acepta los que no toqué |
| HU-ALTA-04 | Como dueño quiero leer el código sin tipear | En el paso 3 la cámara o la pistola cargan el código |
| HU-ALTA-05 | Como dueño quiero el QR en el mismo alta | Con el interruptor prendido, al guardar el producto ya tiene `WPS-…` y puedo imprimir |
| HU-ALTA-06 | Como dueño quiero cargar aunque falle la IA | Sin sugerencia, completo a mano y guardo igual |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-ALTA-001 | El alta rápida aplica las mismas validaciones que P-CAT-01: código interno único, GTIN válido y único entre productos y presentaciones, jerarquía de 4 niveles, `costo > 0` y `precioMinorista > 0` (salvo D-ALTA-06 B) | PROPUESTO |
| BR-ALTA-002 | Una sugerencia nunca se guarda sin aprobación de la persona | PROPUESTO |
| BR-ALTA-003 | Orden de fuentes: catálogo base → Open Food Facts → IA (D-ALTA-04). Un dato de una fuente con código no se pisa con IA | PROPUESTO |
| BR-ALTA-004 | La IA solo se llama si el negocio la tiene habilitada (D-ALTA-08) y le queda cupo (D-ALTA-07) | PROPUESTO |
| BR-ALTA-005 | Una lectura IA fallida o vencida (20 s) no consume cupo | PROPUESTO |
| BR-ALTA-006 | La categoría sugerida se elige entre las del negocio; si no existe, se propone crearla y la persona confirma (D-ALTA-09) | PROPUESTO |
| BR-ALTA-007 | Si el código leído ya identifica un producto del negocio, el alta se detiene y ofrece abrirlo | PROPUESTO |
| BR-ALTA-008 | Un QR Wapsell leído en el alta no se guarda como código externo (BR-QR-024, SSD-INV-QR-001) | PROPUESTO |
| BR-ALTA-009 | Producto, código externo, QR y atributos se crean en una sola transacción; la foto se guarda después y, si falla, el producto queda y se avisa «Subí la foto desde Fotos» | PROPUESTO |
| BR-ALTA-010 | Guardar dos veces con la misma clave crea un solo producto | PROPUESTO |
| BR-ALTA-011 | El producto nace activo y **sin publicar**, como hoy | EXISTENTE |
| BR-ALTA-012 | La foto enviada al proveedor de IA se reduce en el navegador (lado mayor ≤ 1568 px, JPEG) y no se guarda en el proveedor más allá de lo que fijen sus términos | PROPUESTO (D-ALTA-08) |
| BR-ALTA-013 | Atributos: hasta 12 por producto, nombre ≤ 40 y valor ≤ 80 caracteres, sin repetir nombre (D-ALTA-05 A) | PROPUESTO |

## 17. Validaciones y excepciones

| HTTP | Caso | Mensaje |
|---|---|---|
| 400 | Foto que no es imagen o > 5 MB | «Subí una foto JPG, PNG o WebP de hasta 5 MB.» |
| 409 | Código ya usado | «Ese código ya es de «X».» (+ enlace) |
| 400 | Validaciones de P-CAT-01 | Las mismas de hoy |
| 429 `CUPO_IA_AGOTADO` | Sin cupo | «Llegaste a tus N sugerencias con IA de este mes. Completá los datos a mano.» |
| 200 `fuente=NINGUNA` | IA sin datos o caída | «No pudimos leer la etiqueta. Completá los datos.» (no es error) |
| 403 | Sin permiso de alta | «No tenés permiso para crear productos.» |

## 18. Modelo de dominio y agregados

- **Producto** (agregado EXISTENTE) suma `atributos` como objeto de valor (lista). Es PROPUESTO.
- **SugerenciaAlta**: objeto de valor efímero. No se persiste; solo su resumen en `LecturaEtiquetaIA`.
- **LecturaEtiquetaIA**: entidad nueva de registro, append-only. Es para cupo, costo y PI.

## 19. Modelo de datos conceptual y lógico

| Entidad / campo | Tipo | Estado |
|---|---|---|
| `Producto.atributos` | `Json` `[{nombre, valor}]`, default `[]` | PROPUESTO (D-ALTA-05 A) |
| `LecturaEtiquetaIA` | tabla por negocio, append-only | IMPLEMENTADA como `LecturaIA` con `uso = ETIQUETA` (un registro y un cupo para toda la IA; SSD-PROC-DOC-001 E2). El alta rápida todavía no la escribe |
| `Empresa.iaHabilitada` | `Boolean` default según D-ALTA-08 | IMPLEMENTADO (default `false`; lo cambia el Owner en `PUT /negocio/ia`, SSD-PROC-DOC-001 E2) |
| `Empresa.cupoLecturasIA` | `Int` default 200 (D-ALTA-07) | IMPLEMENTADO (mes calendario de Argentina; la consola de Wapsell para cambiarlo sigue PROPUESTA) |

No se crean tablas para la sugerencia ni para Open Food Facts (sin caché en v0.1).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Producto : tiene
  Empresa ||--o{ LecturaEtiquetaIA : registra
  Producto ||--o{ ProductoFoto : tiene
  Producto ||--o{ IdentificadorProducto : tiene
  LecturaEtiquetaIA }o--o| Producto : "terminó en"
```

| Campo | Entidad | Tipo | Descripción |
|---|---|---|---|
| `id` | LecturaEtiquetaIA | uuid | — |
| `businessId` | LecturaEtiquetaIA | uuid | Negocio (RLS) |
| `usuarioId` | LecturaEtiquetaIA | uuid | Quién la pidió |
| `proveedor`, `modelo` | LecturaEtiquetaIA | texto | P. ej. `anthropic`, el id del modelo |
| `resultado` | LecturaEtiquetaIA | enum `OK`, `SIN_DATOS`, `ERROR`, `TIEMPO_AGOTADO`, `RECHAZADA` | — |
| `tokensEntrada`, `tokensSalida` | LecturaEtiquetaIA | int | Del `usage` de la respuesta |
| `costoEstimadoUsd` | LecturaEtiquetaIA | decimal(10,6) | Tokens × precio configurado |
| `duracionMs` | LecturaEtiquetaIA | int | — |
| `cuentaParaCupo` | LecturaEtiquetaIA | bool | `true` solo si `OK` o `SIN_DATOS` (BR-ALTA-005) |
| `productoId` | LecturaEtiquetaIA | uuid? | Se completa si el alta se guardó |
| `camposAprobados`, `camposCorregidos` | LecturaEtiquetaIA | text[] | Se completan al guardar (calidad, §28) |
| `createdAt` | LecturaEtiquetaIA | timestamp | — |

La foto **no** se guarda en esta tabla.

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> Foto
  Foto --> Sugiriendo : foto tomada (o «saltear foto»)
  Sugiriendo --> Revision : sugerencia o sin datos
  Revision --> Codigo : aprobar / corregir
  Codigo --> YaExiste : código de otro producto
  YaExiste --> [*] : abrir producto
  Codigo --> Precio
  Precio --> Confirmar
  Confirmar --> Guardando
  Guardando --> Listo : 201
  Guardando --> Confirmar : error (datos conservados)
  Listo --> Foto : cargar otro
  Listo --> [*] : imprimir etiqueta / ver producto
```

El código también se puede leer antes de la foto. El orden 1→3 no es obligatorio: los pasos se pueden recorrer libremente.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(duenio, "Dueño / Admin", "Carga productos con el celular")
  System(panel, "Panel Wapsell", "React Router")
  System(api, "API Wapsell", "NestJS")
  SystemDb(db, "PostgreSQL", "RLS por negocio")
  System_Ext(off, "Open Food Facts", "API pública por código de barras")
  System_Ext(llm, "Proveedor de IA", "Contratado por Wapsell (D-ALTA-01 A)")
  Rel(duenio, panel, "Foto, código, aprobación")
  Rel(panel, api, "HTTPS")
  Rel(api, db, "Prisma")
  Rel(api, off, "GET producto por código")
  Rel(api, llm, "Imagen + lista de categorías → JSON")
```

Componentes nuevos (API, `catalog/quick-create/`):
- `QuickCreateController`;
- `QuickCreateService` (orquesta y crea en transacción);
- `SuggestionService` (orden de fuentes);
- puerto `LabelReader` con adaptadores `AnthropicLabelReader` (D-ALTA-03) y `NullLabelReader`;
- `OpenFoodFactsClient`;
- `AiUsageService` (cupo y registro).

Panel:
- ruta `_business.panel.mercaderia_.nuevo.tsx`;
- `utils/quick-create.ts`;
- se reutilizan `CameraScanner` y los helpers de catálogo.

## 23. Arquitectura backend

- **Agnóstico al proveedor**:
  - el código llama al puerto `LabelReader.read(imagen, categorias) → SugerenciaFoto`;
  - el proveedor se elige por configuración (`AI_LABEL_PROVIDER`), con la clave como secreto del servidor (`ANTHROPIC_API_KEY` u otra), nunca en el repositorio ni en el panel;
  - cambiar de proveedor es sumar un adaptador.
- **Adaptador Anthropic** (D-ALTA-03):
  - SDK oficial `@anthropic-ai/sdk`;
  - imagen en base64 como bloque `image`;
  - salida con **structured outputs** (`output_config.format` con JSON Schema: `titulo`, `marca`, `categoria`, `subcategoria`, `unidadBase`, `atributos[]`, `confianza`), así la respuesta siempre tiene la forma esperada;
  - la lista de categorías del negocio va en el pedido y el modelo debe elegir una o devolver `nueva: <nombre>`;
  - timeout 20 s;
  - `stop_reason` controlado: `refusal` → `RECHAZADA`;
  - fallbacks del proveedor activados para negativas (`fallbacks: "default"`);
  - effort `low` (tarea de extracción).
- **Open Food Facts**:
  - `GET` por código con timeout 3 s;
  - se toman solo `product_name`, `brands`, `quantity` y `categories_tags`;
  - se mapean a la forma de Wapsell y se cita la fuente en la pantalla (ODbL, D-ALTA-11).
- **Transacción del alta**: dentro de una transacción con el cliente del negocio:
  - crear el producto (misma lógica que `POST /catalogo/productos`, refactor a un servicio compartido sin cambio de comportamiento);
  - `IdentificadorProducto` si hay código externo, más `ensureQrs` si el interruptor está prendido;
  - auditoría.
  La foto se guarda después con `ProductPhotosService`.
- **Cupo**: se cuenta en `LecturaEtiquetaIA` del mes calendario del negocio. El chequeo y el insert van en la misma transacción, para que dos pedidos simultáneos no pasen el cupo.

## 24. APIs, DTOs y contratos

| Endpoint | Cuerpo / respuesta | Permiso | Estado |
|---|---|---|---|
| `GET /catalogo/productos/alta-rapida/codigo/:codigo` | → `{existente: {id, nombre} \| null, problema: string \| null, fuente: 'CATALOGO_BASE' \| 'NINGUNA', sugerencia: Sugerencia \| null}`; `Sugerencia` suma `catalogo` (nombre del catálogo, para citar la fuente) | CATALOG_MANAGE + PRICING_CHANGE | IMPLEMENTADO (catálogo base; Open Food Facts e IA, etapas siguientes) |
| `POST /catalogo/alta-rapida/sugerencia` | multipart `foto` (≤ 5 MB), `codigo?` → `{fuente, sugerencia, cupo: {usadas, total}}` | ídem | PROPUESTO |
| `POST /catalogo/alta-rapida` | multipart: `datos` JSON (`nombre, marca?, familiaId, subfamiliaId, unidadBase, costo, precioMinorista, atributos[], codigo?, crearQr, lecturaIaId?, camposAprobados[], camposCorregidos[], claveIdempotencia`) + `foto?` → `{producto, qr?, fotoGuardada}` | ídem | PROPUESTO |
| `PATCH /platform-admin/negocios/:id/ia` | `{iaHabilitada?, cupoLecturasIA?}` | PLATFORM_BUSINESSES_MANAGE | PROPUESTO |
| `POST /catalogo/productos`, `PATCH …/:id` | suman `atributos?` | Los de hoy | PROPUESTO (aditivo) |

`Sugerencia = {titulo?, marca?, categoria?: {id?, nombre, nueva}, subcategoria?: {id?, nombre, nueva}, unidadBase?, atributos: [{nombre, valor}], confianza?: 'alta'|'media'|'baja'}`.

## 25. Eventos de dominio e integración

Sin outbox (D-CAT-02 A pendiente de D2). Hoy:

| Evento | Fuente | Estado |
|---|---|---|
| ALTA_RAPIDA_SUGERENCIA_GENERADA | `LecturaEtiquetaIA` (IA) / respuesta (código) | PROPUESTO |
| PRODUCTO_CREADO | AuditLog `PRODUCTO_CREADO` con `origen: ALTA_RAPIDA` en el detalle | PROPUESTO (acción EXISTENTE) |
| PRODUCTO_IDENTIFICADOR_AGREGADO, PRODUCTO_QR_GENERADO | AuditLog EXISTENTE | EXISTENTE |
| IA_CUPO_AGOTADO | `LecturaEtiquetaIA` + 429 | PROPUESTO |

## 26. Arquitectura frontend

- Ruta nueva `/panel/mercaderia/nuevo` (`_business.panel.mercaderia_.nuevo.tsx`):
  - loader con jerarquía y cupo;
  - actions `codigo`, `sugerir` y `guardar`.
- Pasos en estado del cliente: no se guarda nada en el servidor hasta «Guardar».
- Foto:
  - `<input type="file" accept="image/*" capture="environment">`, que abre la cámara en iPhone y Android sin permisos extra;
  - se reduce en el navegador (canvas, ≤ 1568 px, JPEG 0,85) antes de subir.
- Código: `CameraScanner` y campo con foco para la pistola (los mismos de QR-V05).
- El formulario actual (`ProductForm`) queda para **editar** y como «Prefiero cargarlo a mano» desde el paso 1.

## 27. Especificación de vistas y navegación

```mermaid
flowchart TD
  NAV[Gestión de Inventario] --> V01[CAT-V01 Productos<br/>card «+ Nuevo producto»]
  V01 -->|card| V14[CAT-V14 Alta rápida]
  V14 -->|guardado| DET[CAT-V01 detalle del producto]
  V14 -->|Imprimir etiqueta| QRV03[QR-V03 Imprimir]
  V14 -->|Cargar otro| V14
  V14 -->|«Ya existe»| DET
  V14 -->|Prefiero a mano| FORM[CAT-V01 ?nuevo=1 formulario actual]
```

### CAT-V01 — Productos (modificada)

- **Pestaña**: «Productos», primera del grupo (D-ALTA-02 A: reemplaza el rótulo «Mercadería», misma ruta `/panel/mercaderia`; las rutas viejas siguen redirigiendo).
- **Card «+ Nuevo producto»**:
  - ancho completo, debajo de las pestañas y antes de los KPIs;
  - icono grande de cámara, título «+ Nuevo producto», texto «Sacale una foto y escaneá el código: te completamos el resto.»;
  - botón primario;
  - colores y tokens actuales (`--action-primary`, `ws-card`), como pidió el Owner;
  - solo con `createProducts`.
- El resto de CAT-V01 no cambia: KPIs, filtros, tabla y detalle (D-CAT-07).

### CAT-V14 — Alta rápida (`/panel/mercaderia/nuevo`)

| Campo | Valor |
|---|---|
| Objetivo | Crear un producto completo en ≤ 60 s desde el celular |
| Proceso | P-ALTA-01 |
| Actor y permisos | Owner, Admin (`CATALOG_MANAGE` + `PRICING_CHANGE`) |
| Entrada | Card de CAT-V01; «Cargar otro» |
| Layout | `PageHeader` (eyebrow «Productos», título «Nuevo producto», acción «Cancelar»), indicador de pasos 1–5, una tarjeta por paso, barra inferior fija con «Atrás» / «Siguiente» (en celular). En escritorio: `.ws-workspace` 7/5, con el paso a la izquierda y el resumen en vivo («Así va a quedar») a la derecha |
| Componentes | `PageHeader`, indicador de pasos (nuevo, tokens existentes), `CameraScanner`, campos `ws-field`, `StatusPill` para la fuente |

**Paso 1, Foto.**
- Botón grande «Sacar foto»; en la compu, «Elegir foto».
- Vista previa con «Otra foto».
- Enlaces «Seguir sin foto» y «Prefiero cargarlo a mano».
- Al confirmar: si ya hay código → `codigo`; si no y hay IA y cupo → `sugerir`.
- Estado «Leyendo la etiqueta…», con esqueleto de los campos.

**Paso 2, Revisar sugerencia.**
- Pill con la fuente: «Del catálogo Wapsell», «De Open Food Facts» o «Sugerido con IA».
- Campos título, marca, categoría, subcategoría, unidad y atributos, cada uno con su valor sugerido, «✔» y «✏».
- «Aprobar todo».
- Categoría nueva: «La categoría «Vinos» no existe. ¿La creamos?» con «Crear» / «Elegir otra».
- Atributos:
  - chips «Contenido: 750 cc ✕»;
  - «+ Agregar atributo».
- Sin sugerencia, los campos aparecen vacíos con el aviso correspondiente.
- Cupo visible: «Te quedan 183 sugerencias con IA este mes».

**Paso 3, Código.**
- Campo con foco (pistola) + «Escanear con la cámara» (un toque por lectura).
- «No tiene código».
- Al leer:
  - si existe en el negocio → panel «Ya existe «X»» con «Abrir producto»;
  - si es nuevo → `codigo` para completar campos vacíos (nunca pisa lo aprobado).
- Interruptor «Crear QR Wapsell para la etiqueta»: prendido si no hay código, apagado si hay (D-ALTA-10), con ayuda «Podés imprimirlo al final».

**Paso 4, Precio.**
- Precio de venta y costo.
- Margen calculado como texto de ayuda.
- Opcional: código interno (si queda vacío se genera, como hoy).

**Paso 5, Revisar y guardar.**
- Resumen con foto, datos, código, QR y precio, cada sección con «Cambiar».
- «Guardar producto», con clave de idempotencia y deshabilitado mientras guarda.
- Éxito: «Listo: «Vino Malbec 750 cc» creado.» con «Imprimir etiqueta», «Cargar otro» y «Ver producto».

**Flujo (Acción → Validación → Backend → Regla → Persistencia → Respuesta → UI → Evento):**

| Acción | Validación front | Solicitud | Regla | Persistencia | Respuesta | UI | Evento PI |
|---|---|---|---|---|---|---|---|
| Sacar foto | imagen, ≤ 5 MB tras reducir | `POST …/sugerencia` | BR-ALTA-003..005, 012 | `LecturaEtiquetaIA` (si IA) | sugerencia, fuente, cupo | Paso 2 precargado | SUGERENCIA_GENERADA |
| Leer código | no vacío | `GET …/codigo/:c` | BR-ALTA-003, 007, 008 | — | existente o sugerencia | Aviso o campos completados | CODIGO_LEIDO |
| Aprobar / corregir | — | — | BR-ALTA-002 | — | — | Marca el campo | (al guardar) |
| Crear categoría | nombre | `POST /catalogo/jerarquia/categorias` | BR-ALTA-006 | Familia (+GEN) | id | Selección | CATEGORIA_CREADA (PROPUESTO) |
| Guardar | precio, costo > 0; categoría elegida | `POST /catalogo/alta-rapida` | BR-ALTA-001, 009..011 | Producto, identificador, QR, atributos, foto | 201 | Pantalla Listo | PRODUCTO_CREADO (origen ALTA_RAPIDA) |

**Estados:**
- carga: «Leyendo la etiqueta…», «Guardando…»;
- vacío: sin sugerencia;
- error: 409 de código, validaciones, red (los datos se conservan);
- éxito: pantalla Listo;
- sin permiso: redirige a CAT-V01;
- sin IA o sin cupo: aviso amable, sin bloqueo.

**Responsive y accesibilidad:**
- mobile first: una columna, botones de 48 px, barra inferior fija;
- indicador de pasos con `aria-current="step"`;
- foto con texto alternativo;
- mensajes con `aria-live="polite"`, sin `role="status"`;
- el foco va al primer campo de cada paso.

**Criterios de aceptación frontend:**
1. Desde el card hasta «Listo» sin salir de la pantalla.
2. Funciona en iPhone Safari y Android Chrome.
3. Ningún dato sugerido se guarda sin pasar por el paso 2.
4. Sin IA, el recorrido sigue funcionando completo.
5. La pistola carga el código en el paso 3.

**Auditoría `panel-layout` (marco v1.1), CAT-V14 y card de CAT-V01:**

| Ítem | Resultado previsto | Nota |
|---|---|---|
| L1 AppShell | Cumple | Hija de `_business` |
| L2 Encabezado | Cumple | `PageHeader` |
| L3 Tabs bajo encabezado | Cumple en CAT-V01 | CAT-V14 no lleva tabs (es un recorrido) |
| L4 Tabs sin duplicar sidebar | Cumple con D-ALTA-02 A | La B la rompería (dos pestañas para lo mismo) |
| L5 4–5 KPIs | **Excepción en CAT-V14** | Un recorrido no muestra KPIs; CAT-V01 los conserva. El card va **antes** de los KPIs por pedido expreso del Owner (2026-12-22): desvío del orden del marco aprobado con D-ALTA-02 A (2026-12-22) |
| L6 / L7 Estado y filtros | No aplica en CAT-V14 | — |
| L8 Marco 7/5 | Cumple en escritorio | Paso 7 / resumen 5 columnas |
| L9 / L10 Tablas y paginación | No aplica | — |
| L11 / L12 Tokens, radios | Cumple | Solo tokens existentes («mismos colores») |
| L13 Responsive | Cumple (mobile first) | Validar en 390 px |
| L14 Estados | Cumple | Ver «Estados» |
| L15 Textos | Cumple | Voseo rioplatense |
| L16 Inicio | No aplica | — |

User journey:

```mermaid
journey
  title Alta rápida desde la góndola
  section Empezar
    Tocar «+ Nuevo producto»: 5: Dueño
    Sacar la foto: 4: Dueño
  section Revisar
    Ver la sugerencia: 4: Dueño, Sistema
    Corregir la categoría: 3: Dueño
  section Código y precio
    Escanear el código: 5: Dueño
    Poner el precio: 4: Dueño
  section Terminar
    Guardar e imprimir la etiqueta: 5: Dueño
```

## 28. Integración con Process Intelligence & Data Mining

- **Captura**: `LecturaEtiquetaIA` (fuente, modelo, resultado, duración, tokens, costo, campos aprobados y corregidos) y AuditLog `PRODUCTO_CREADO` con `origen=ALTA_RAPIDA`, `fuenteSugerencia` y `duracionAltaMs` (desde el paso 1).
- **Contrato canónico** (cuando exista el outbox D2):
  - `process_id = P-ALTA-01`, `process_instance_id` = id del alta generado en el navegador (igual a la clave de idempotencia), `activity_id` ∈ {FOTO, SUGERENCIA, CODIGO, PRECIO, GUARDADO, ABANDONO};
  - `correlation_id` = `productoId`;
  - el resto de los campos según SPEC-PI-001.
- **Casos de análisis**:
  - duración del alta y por paso (O-ALTA-01);
  - % de campos aprobados sin corregir por fuente y por categoría (O-ALTA-02);
  - altas abandonadas y en qué paso;
  - costo IA por negocio y por producto creado (O-ALTA-04);
  - cobertura de Open Food Facts y del catálogo base (cuántos códigos encuentran).
- **Data Mining**:
  - qué categorías corrige más la gente, para mejorar las instrucciones del lector;
  - candidatos a sumar al catálogo base: productos creados por muchos negocios con el mismo GTIN (sin compartir datos entre negocios: solo conteos, D-CASH-20).
- **Process Mining**: variantes «código primero» vs. «foto primero», «sin IA», «abandono en precio».
- **Gobierno de datos**:
  - idempotencia por clave;
  - aislamiento por negocio (RLS en `LecturaEtiquetaIA`);
  - las fotos no se guardan en registros de IA;
  - retención de `LecturaEtiquetaIA` 24 meses (PROPUESTO).

## 29. Seguridad y aislamiento multi-tenant

| Control | Implementación |
|---|---|
| Aislamiento | `LecturaEtiquetaIA` en `MODELS_WITH_BUSINESS_ID` + RLS; el alta usa el cliente del negocio |
| Secretos | Clave del proveedor solo en el servidor (variables del despliegue); nunca al panel ni a logs |
| Privacidad | La foto va al proveedor solo si el negocio tiene la IA habilitada (D-ALTA-08); aviso en Términos y en la pantalla la primera vez |
| Abuso / costo | Cupo mensual por negocio (D-ALTA-07), límite de tamaño, timeout, un pedido de sugerencia a la vez por usuario |
| Inyección por imagen | El texto leído de la foto es dato: el esquema de salida es fijo y el servidor valida cada campo (largos, enums, categorías existentes) |
| Datos externos | Lo que llega de Open Food Facts se valida y recorta igual que la entrada del usuario |

## 30. Integridad transaccional y concurrencia

- Alta en una transacción (producto, identificador, QR y atributos), con idempotencia por clave.
- El cupo se chequea e inserta dentro de una transacción `SERIALIZABLE`.
- La foto va fuera de la transacción, con aviso si falla (BR-ALTA-009).
- Unicidad de código: la misma que hoy (D-CAT-08 A).

## 31. Auditoría y trazabilidad

- Se reutiliza `PRODUCTO_CREADO`, con detalle `origen`, `fuenteSugerencia`, `lecturaIaId`, `camposCorregidos`.
- También `PRODUCTO_IDENTIFICADOR_AGREGADO` y `PRODUCTO_QR_GENERADO`, existentes. La foto se audita como hoy.
- Nueva acción `NEGOCIO_IA_CONFIGURADA` en la consola.

## 32. Observabilidad y métricas

- Métricas Prometheus (ya hay Prometheus en el VPS):
  - `wapsell_ia_lecturas_total{resultado}`;
  - `wapsell_ia_duracion_ms`;
  - `wapsell_ia_costo_usd_total`;
  - `wapsell_off_consultas_total{encontrado}`.
- Alerta si el costo diario supera un umbral (PROPUESTO).

## 33. Requisitos no funcionales

| Requisito | Meta |
|---|---|
| Sugerencia por código | p90 < 2 s |
| Sugerencia por foto (IA) | p90 < 10 s; corte a 20 s |
| Guardar | p90 < 2 s |
| Peso de la foto subida | ≤ 1 MB típica tras reducir |
| Costo IA de referencia | Del orden de US$ 0,03 por lectura con un modelo de gama alta y de US$ 0,001 con uno económico (estimación con una imagen de ~1 MP, ~3 000 tokens de entrada y ~1 000 de salida; a medir en la prueba, §35) |
| Disponibilidad | Si la IA o Open Food Facts caen, el alta sigue funcionando |

## 34. Testing y estrategia QA

- **API unit**:
  - mapeo Open Food Facts → Sugerencia;
  - validación del JSON del lector (campos largos, categoría inexistente, atributos de más);
  - cálculo de cupo;
  - orden de fuentes.
- **API integración** (PostgreSQL + RLS):
  - alta completa en transacción;
  - idempotencia;
  - código ya existente (409);
  - QR creado;
  - cupo concurrente (dos pedidos con 1 de cupo → uno solo pasa);
  - aislamiento de `LecturaEtiquetaIA`;
  - permisos (Gestor 403).
- **Lector IA**: con un `LabelReader` falso en tests (sin red ni costo). Más un **set de evaluación** de 30–50 fotos reales del negocio con la respuesta esperada, que se corre a mano antes de elegir modelo (D-ALTA-03), con su costo aprobado por el Owner.
- **Panel (vitest)**:
  - pasos y validaciones;
  - «aprobar todo»;
  - no pisar campos aprobados con el código;
  - actions con API simulada.
- **Dispositivos**: iPhone Safari, Android Chrome, compu con pistola.

## 35. Criterios UAT

| UAT | Criterio |
|---|---|
| UAT-ALTA-01 | Producto con EAN del catálogo base creado en < 60 s, sin IA |
| UAT-ALTA-02 | Producto sin código: la IA sugiere título y categoría correctos en ≥ 8 de 10 fotos de prueba |
| UAT-ALTA-03 | Atributo de medida («750 cc») sugerido correctamente en ≥ 8 de 10 |
| UAT-ALTA-04 | Código ya usado: no se crea duplicado |
| UAT-ALTA-05 | QR creado en el alta e impreso desde «Imprimir etiqueta» |
| UAT-ALTA-06 | Sin cupo / IA caída: el alta se completa a mano |
| UAT-ALTA-07 | Gestor de stock no ve el card |
| UAT-ALTA-08 | Otro negocio no ve las lecturas IA ajenas |

## 36. Migración y compatibilidad

- Migración aditiva:
  - `Producto.atributos Json default '[]'`;
  - tabla `LecturaEtiquetaIA` con RLS;
  - `Empresa.iaHabilitada`, `Empresa.cupoLecturasIA`.
- Sin cambios a datos existentes.
- `POST/PATCH /catalogo/productos` aceptan `atributos` opcional.
- La pestaña cambia de rótulo, no de ruta.
- El despliegue lo hace el pipeline existente; requiere cargar el secreto del proveedor en el servidor (tarea del Owner).

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Tratamiento |
|---|---|
| La IA sugiere mal la categoría | Siempre se aprueba (BR-ALTA-002); medir correcciones y ajustar instrucciones |
| Costo de IA mayor al previsto | Cupo por negocio, código primero, métricas y alerta de costo |
| Fotos de clientes en un tercero | Habilitación por negocio y aviso (D-ALTA-08); revisar términos de retención del proveedor elegido |
| Cobertura baja de Open Food Facts en Argentina | Medirla con códigos reales antes de depender de ella (D-ALTA-11) |
| Cobrar la IA sin facturación de Wapsell | Cupo incluido sin cobro hasta que exista (D-ALTA-07) |
| Dependencia de un proveedor | Puerto `LabelReader` agnóstico (§23) |

### 37.2 Decisiones

| ID | Pregunta | A | B | C | Estado |
|---|---|---|---|---|---|
| D-ALTA-01 | ¿Quién pone la IA? | Wapsell contrata el proveedor y el comercio no configura nada | Cada comercio conecta su cuenta (OpenAI, Anthropic, OpenRouter) | A por defecto y la B para clientes grandes | **A APROBADA** por el Owner el 2026-12-22 («si, vamos con Wapsell pone la IA») |
| D-ALTA-02 | ¿Cómo queda la pestaña? | Renombrar «Mercadería» a «Productos», primera del grupo, con el card grande antes de los KPIs | Sumar «Productos» además de «Mercadería» | Solo el card dentro de «Mercadería», sin cambiar pestañas | **APROBADA A** (Owner, 2026-12-22: «si, apruebo las cinco») |
| D-ALTA-03 | ¿Qué proveedor y modelo? | Anthropic, Claude Opus 5.5 (el más preciso; ~US$ 0,03 por foto) | Anthropic, Claude Haiku 5.5 (~US$ 0,001 por foto; menos preciso) | Elegir con el set de evaluación (§34) entre A y B antes de lanzar | **APROBADA C** (Owner, 2026-12-23: «si, aprobalas así y registralas en la spec»): el modelo se elige entre A y B con el set de evaluación (§34) antes de lanzar la IA |
| D-ALTA-04 | ¿En qué orden se buscan los datos? | Código primero (catálogo base → Open Food Facts) y la IA solo si falta algo | Siempre IA con la foto | Solo código, sin IA | **APROBADA A** (Owner, 2026-12-23: «si, aprobalas así y registralas en la spec») |
| D-ALTA-05 | ¿Cómo se guardan los atributos? | Lista libre nombre-valor en el producto (hasta 12) | Atributos fijos por categoría (tablas nuevas) | Solo en la descripción | **APROBADA A** (Owner, 2026-12-22: «si, apruebo las cinco») |
| D-ALTA-06 | ¿Se pide precio en el alta? | Sí: precio y costo en el paso 4, como exige hoy D-CAT-09 A | Guardar sin precio, oculto y «Precio a revisar» (cambia D-CAT-09 a B) | Precio opcional con 0 | **APROBADA A** (Owner, 2026-12-22: «si, apruebo las cinco») |
| D-ALTA-07 | ¿Cupo y cobro? | Cupo mensual incluido (200 lecturas) configurable por negocio desde la consola, sin cobro hasta que exista la facturación de Wapsell | Cobrar por uso desde el día 1 (requiere crear suscripciones y facturación) | Sin límite | **APROBADA A** (Owner, 2026-12-23: «si, aprobalas así y registralas en la spec») |
| D-ALTA-08 | ¿Cuándo se envían fotos al proveedor? | Solo si el negocio activó «Sugerencias con IA» (se ofrece activarlo la primera vez, con el aviso) | Siempre, con aviso en Términos | Nunca sin confirmar cada foto | **APROBADA A** (Owner, 2026-12-23: «si, aprobalas así y registralas en la spec») |
| D-ALTA-09 | ¿Categoría sugerida que no existe? | Proponer crearla en el mismo paso, con confirmación | Solo elegir entre las existentes | Crearla sin preguntar | **APROBADA A** (Owner, 2026-12-22: «si, apruebo las cinco») |
| D-ALTA-10 | ¿QR en el alta? | Interruptor: prendido si no tiene código de barras, apagado si tiene | Siempre crear QR | Nunca en el alta | **APROBADA A** (Owner, 2026-12-22: «si, apruebo las cinco») |
| D-ALTA-11 | ¿Usamos Open Food Facts? | Sí, como segunda fuente por código, citando la fuente (licencia ODbL a revisar) | Solo el catálogo base | Contratar una base comercial (p. ej. GS1) | **APROBADA A** (Owner, 2026-12-23: «si, aprobalas así y registralas en la spec»), previa medición de cobertura con códigos reales |

## 38. Matriz de trazabilidad

| Regla | Pedido del Owner | Proceso | Endpoint | Vista | Test / UAT |
|---|---|---|---|---|---|
| D-ALTA-02 | «solapa Producto», «card más grande» | — | — | CAT-V01 | UAT-ALTA-07, layout |
| BR-ALTA-002..006 | «sugiera categoría, subcategoría, título y atributos; se aprueba o no» | P-ALTA-01b | `…/sugerencia` | CAT-V14 paso 2 | UAT-ALTA-02/03 |
| BR-ALTA-007, 008 | «se lee el código de barras o QR» | P-ALTA-01a | `…/codigo/:c` | Paso 3 | UAT-ALTA-04 |
| D-ALTA-10 | «se le crea la nueva etiqueta QR (opcional)» | P-ALTA-01d | `…/alta-rapida` | Paso 3, Listo | UAT-ALTA-05 |
| BR-ALTA-001, 009..011 | «se guarda el nuevo producto» | P-ALTA-01d | `…/alta-rapida` | Paso 5 | UAT-ALTA-01 |
| D-ALTA-01, 07, 08 | «Wapsell pone la IA» | P-ALTA-02 | consola | — | UAT-ALTA-06, 08 |

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  actor D as Dueño
  participant P as Panel (CAT-V14)
  participant A as API QuickCreate
  participant B as Catálogo base
  participant O as Open Food Facts
  participant L as LabelReader (IA)
  participant DB as PostgreSQL
  D->>P: Saca la foto y escanea el EAN
  P->>A: GET /catalogo/alta-rapida/codigo/7790…
  A->>DB: ¿producto del negocio con ese código?
  A->>B: item por GTIN
  alt no está en el catálogo base
    A->>O: producto por código (3 s)
  end
  A-->>P: sugerencia parcial (fuente)
  opt falta título o categoría, IA habilitada y con cupo
    P->>A: POST …/sugerencia (foto reducida)
    A->>DB: BEGIN SERIALIZABLE · contar cupo del mes
    A->>L: imagen + categorías del negocio
    L-->>A: JSON con el esquema fijo
    A->>DB: INSERT LecturaEtiquetaIA · COMMIT
    A-->>P: sugerencia + cupo
  end
  D->>P: Aprueba / corrige, pone precio
  P->>A: POST /catalogo/alta-rapida (clave)
  A->>DB: BEGIN · Producto + atributos + Identificador + QR + AuditLog · COMMIT
  A->>A: guardar foto
  A-->>P: 201 producto, qr
  P-->>D: «Listo» · Imprimir etiqueta / Cargar otro
```

## 40. BPMN 2.0 y diagramas complementarios

En [`SSD-CAT-ALTA-001-bpmn/`](SSD-CAT-ALTA-001-bpmn/), con DI (conceptual, `isExecutable="false"`):

- `CAT-ALTA-alta-rapida.bpmn` — P-ALTA-01:
  - foto;
  - búsqueda por código (base → OFF);
  - compuerta «¿falta título o categoría y hay IA con cupo?»;
  - revisión;
  - código ya existente;
  - QR opcional;
  - precio;
  - guardado.
