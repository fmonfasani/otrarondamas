# SSD-CAT-FOTO-001 — Fotos de productos: galería, sin fondo, estilo de la marca y ajuste con IA

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner), **IMPLEMENTADO** o **DEPRECADO**. Este documento extiende SSD-CAT-001 (P-CAT-09 «Fotos») sin modificarlo.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CAT-FOTO-001 |
| Versión | 0.5 (esqueleto `ssd-modulo`, vistas con `panel-layout`) |
| Estado | **DRAFT**. D-FOTO-01..04 **APROBADAS** (Owner, 2026-12-30); D-FOTO-05 y D-FOTO-06 **APROBADAS** (Owner, 2026-12-31). PR 2 (galería y etiquetas), PR 3 (sacar fondo), PR 4 (ajuste manual y con IA) y PR 5 (versión con estilo) **IMPLEMENTADOS**; pendientes: encuadre, quitar fondo en lote, llenar agujeros, «Borrar zona» y eventos §25 |
| Fecha | 2026-12-30 |
| Dominio | Catálogo (Mercadería). Extiende SSD-CAT-001 P-CAT-09 y usa la marca (OR-B4-072, Marca › Publicaciones) y la IA (`apps/api/src/ai/`) |
| Se usa en | **Panel del negocio**: Gestión de Inventario › Fotos; Ajustes › Tu marca › Publicaciones. **App Cliente**: tienda y página de producto. Chat (tarjeta de producto) |
| AS-IS verificado | `origin/main` `07b3af2` (merge de #857), 2026-12-31 UTC |
| BPMN | [`SSD-CAT-FOTO-001-bpmn/`](SSD-CAT-FOTO-001-bpmn/) |

Pedido del Owner (2026-12-30, textual): «quiero mejorar la solapa foto del inventario, teniendo en cuenta los ajustes de la marca donde dice publicaciones, "elegir estilo" en cuanto el color, quiero que dentro de las fotos, esta la foto del/los productos, tanto para el inventario, como para la tienda y las publicaciones en otros módulos, es decir, que las fotos tenga la foto original, y la foto ajustada a los estilos elegidos, pero además, en foto, hacer un programa (sin IA), para que le saque el fondo a la foto original, y hacerle además de los estilos, darle algún efecto con IA, en fotos, tiene que estar todas las fotos de los productos, con sus filtros, búsquedas, tags y demás herramientas de selección y búsqueda».

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-30 | Primer SSD: AS-IS verificado de fotos, estilo y IA; tres versiones por foto; galería con filtros y etiquetas; quitar fondo sin IA en el navegador; ajuste elegido por IA; 5 vistas; eventos PI; D-FOTO-01..04 aprobadas en la conversación, D-FOTO-05..06 pendientes |
| 0.2 | 2026-12-31 | D-FOTO-05 aprobada A (versión con estilo en el servidor, al usarla, con `sharp`) y D-FOTO-06 aprobada A (límite propio por plan `ajustesFotoIA`: 30 / 150 / 500 al mes) |
| 0.3 | 2026-12-31 | PR 2 implementado: galería (FOTO-V01), detalle con etiquetas y descripción (FOTO-V02), etiquetar en lote (FOTO-V05), `GET /catalogo/fotos`, `PATCH .../fotos/:fotoId`, `POST /catalogo/fotos/etiquetas`, columnas `etiquetas` y `updatedAt`. Ajustes al diseño: el orden usa el mismo parámetro `orden` que Productos (`recientes` es el de las fotos); la auditoría reusa `PRODUCTO_EDITADO`; la solapa también la ve ASISTENTE_LOCAL, que ve lo mismo que VENDEDOR |
| 0.4 | 2026-12-31 | PR 3 implementado: sacar fondo en el navegador (FOTO-V03), `PUT`/`DELETE .../sin-fondo`, `GET ...?version=`, filtro `fondo`, «Mostrar la sin fondo / la original en la tienda», tienda y vista previa de Publicaciones con BR-FOTO-005/006. Ajustes al diseño: la tienda nombra la foto `<id>.<hora en base 36>` cuando muestra la sin fondo, así el caché inmutable sigue sirviendo y una versión nueva es una dirección nueva; el editor trabaja a 1600 px de lado (la API acepta hasta 2000) con 10 pasos de deshacer; quedan para después: quitar fondo en lote (BR-FOTO-013), llenar agujeros encerrados, «Borrar zona» con rectángulo y los eventos de §25 |
| 0.5 | 2026-12-31 | PR 4 implementado: ajuste manual y con IA (FOTO-V04), `POST .../ajuste-ia`, `GET /catalogo/fotos/ia`, `PATCH { ajuste, ajusteOrigen }`, límite `ajustesFotoIA` en los planes, uso `AJUSTE_FOTO`; la tienda, la galería y la vista previa de Publicaciones aplican el ajuste. Ajustes al diseño: los planes reales son Negocio / Cadena / Franquicia / Holding, así que el límite queda en 30 / 150 / 500 / sin límite; el **encuadre** pasa a PR 5 (en la tienda, recortar con CSS escalaría también el marco y el giro 3D del estilo); la calidez se aplica con una matriz de color (filtro SVG en la página) porque CSS solo puede calentar; un pedido cuya respuesta no trae el ajuste tampoco descuenta |
| 0.6 | 2026-12-31 | PR 5 implementado: versión con estilo (D-FOTO-05) con `sharp`, `GET .../fotos/:fotoId/estilo`, columnas `estiloKey` y `estiloHash`, estado `estilo` en la galería, «Con el estilo de tu marca, para compartir» en el detalle, la tarjeta de producto del chat lleva la foto con estilo (BR-FOTO-007). Ajustes al diseño: archivo JPEG cuadrado de 1080 px dibujado con las reglas de la tienda medidas sobre una tarjeta de 240 px; la ruta es `/estilo` y no `?version=estilo` (la responde `StyledPhotoController`); se pide con `Cache-Control: private, no-cache` porque la dirección no cambia cuando se rehace; «En perspectiva» (`GIRADO`) se dibuja de frente porque `sharp` no hace perspectiva; el **encuadre** queda PENDIENTE (en la tienda se vería distinto que en el archivo y hace falta una decisión); una foto que la librería no puede leer responde 422 y el chat manda la original |

## 2. Resumen ejecutivo

Hoy cada foto de producto se guarda una sola vez (la original) y se maneja de a un producto, desde el editor de Mercadería. La solapa **Fotos** del menú existe pero abre vacía. El estilo que el Owner elige en Marca › Publicaciones no toca la foto: la tienda lo dibuja con CSS al mostrarla, y fuera de la tienda (chat, compartir) la foto sale como se subió.

Propuesta:
- **Galería de fotos** en la solapa Fotos: todas las fotos de todos los productos, con los filtros y la búsqueda de Productos, **etiquetas libres** por foto y selección múltiple con acciones en lote.
- **Tres versiones por foto**: la **original** (intacta), la **sin fondo** (PNG con transparencia, hecha en el navegador sin IA) y la **con estilo** (sin fondo + estilo de la marca + ajuste, en un archivo para usar fuera de la tienda).
- **Quitar fondo sin IA**: toma el color de los bordes y borra lo parecido, con una barra «cuánto fondo sacar» y un pincel para borrar o recuperar.
- **Ajuste con IA**: la IA mira la foto y elige parámetros (luz, brillo, contraste, color del fondo, sombra, encuadre); el programa los aplica. La IA no dibuja ni modifica píxeles.
- **La tienda** sigue aplicando el estilo con CSS, ahora sobre la versión sin fondo cuando existe; **fuera de la tienda** se usa el archivo con estilo.

Analogía: es el cuarto de fotos del local. Ahí están todas las fotos ordenadas por producto con etiquetas; cada una se puede recortar del fondo como con tijera, y se pega sobre el papel de color de la marca.

## 3. Contexto del negocio

Los comercios chicos sacan las fotos con el celular, sobre la mesa o el mostrador. Los estilos «Limpio», «Suave», «Estudio» y «Flotante» de Publicaciones quedan bien solo con fondo blanco (la pantalla lo avisa: `_business.panel.marca_.publicaciones.tsx`, texto «quedan mejor con fotos de fondo blanco»). Sacar el fondo es lo que hace que una tienda de barrio se vea profesional y pareja.

## 4. Problema y objetivos

Problemas (verificados):
- P1. La solapa Fotos (`AppShell.tsx:138`, `/panel/mercaderia/fotos`) apunta a una ruta sin pantalla: `_business.panel.mercaderia_.fotos.tsx` solo exporta `action`. Abre vacía.
- P2. No hay forma de ver todas las fotos juntas ni de buscarlas; solo producto por producto.
- P3. El estilo «Entera, sin su fondo blanco» (`FUNDIDA`) usa `mix-blend-mode: multiply` (`app.css:352`): funciona solo con fondo blanco y oscurece fotos con fondo de color.
- P4. Fuera de la tienda la foto no lleva el estilo de la marca.

Objetivos:
- O1. Encontrar cualquier foto en menos de 10 segundos con filtros, texto o etiquetas.
- O2. Sacar el fondo de una foto de fondo liso en menos de 30 segundos, sin IA y sin costo.
- O3. Que la misma foto se vea con el estilo de la marca en la tienda y fuera de ella.
- O4. Un ajuste con IA en un toque, que se acepta o se descarta, sin pisar la original.

## 5. Alcance funcional y exclusiones

Dentro:
- Galería, filtros, búsqueda, etiquetas, selección y acciones en lote (`PROPUESTO`).
- Versión sin fondo y su editor (`PROPUESTO`).
- Ajuste (parámetros) manual y sugerido por IA (`PROPUESTO`).
- Versión con estilo para fuera de la tienda (`PROPUESTO`; en el servidor, al usarla: D-FOTO-05).
- Uso de la versión sin fondo en la tienda y en la vista previa de Publicaciones (`PROPUESTO`).
- Subir, ordenar y quitar fotos (`EXISTENTE`, P-CAT-09), ahora también desde la galería.

Fuera:
- Generar imágenes o escenarios con IA (D-FOTO-01 eligió que la IA solo elija parámetros).
- Edición libre tipo programa de dibujo (capas, texto sobre la foto).
- Fotos que no son de productos (logo, portada, perfil, chat).
- Cambiar el límite de 5 fotos por producto (BR-CAT-020).

## 6. Actores, roles y permisos

| Rol | Galería (ver) | Etiquetar, sin fondo, ajustar | Ajuste con IA | Estilo de la marca |
|---|---|---|---|---|
| OWNER | Sí | Sí | Sí | Edita |
| ADMIN | Sí | Sí | Sí | Ve |
| GESTOR_DE_STOCK | Sí | Sí | Sí | Ve |
| VENDEDOR | Sí (solo ver, `CATALOG_VIEW`) | No | No | Ve |
| REPARTIDOR | No | No | No | No |

Permisos canónicos (`EXISTENTE`, SSD-CAT-001 §6): `CATALOG_VIEW` para ver y `CATALOG_MANAGE` para cambiar. La solapa hoy se muestra a `STOCK` (OWNER, ADMIN, GESTOR_DE_STOCK; `AppShell.tsx:79,138`). Se muestra también a VENDEDOR y ASISTENTE_LOCAL en solo lectura (BR-FOTO-012, `PHOTO_VIEWERS` en `AppShell.tsx`; IMPLEMENTADO). El estilo lo edita solo el Owner (`brand.puedeEditar`, EXISTENTE).

## 7. Contexto del dominio y DDD

La foto es parte del agregado `Producto` (SSD-CAT-001 §18). Las versiones, el ajuste y las etiquetas son **atributos de la foto**, no entidades aparte: viven y mueren con ella. El estilo es de la marca (`Empresa.configuracion.marca.publicacion`, `negocio.service.ts:417,464`); la foto lo **consume**, no lo copia.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CAT["Catálogo · Fotos<br/>ProductoFoto: versiones, ajuste, etiquetas"]
  MARCA["Negocio · Marca<br/>publicacion (estilo)"]
  IA["IA (AiService)<br/>extract: imagen + schema"]
  TIENDA["Tienda (App Cliente)"]
  MSG["Mensajería<br/>tarjeta de producto"]
  FILES["Archivos<br/>CATALOG_STORAGE_DIR"]
  MARCA -- "estilo (lectura)" --> CAT
  CAT -- "foto + ajuste" --> TIENDA
  MARCA -- "estilo (CSS)" --> TIENDA
  CAT -- "versión con estilo" --> MSG
  CAT -- "pide parámetros" --> IA
  CAT -- "guarda versiones" --> FILES
```

Relación con la IA: cliente–proveedor (anticorrupción en `AiProvider`, `ai-provider.ts:39`). Con la marca: conformista (la foto usa `ProductStyle` tal como está).

## 9. Dependencias con otros dominios

| Dependencia | Qué usa | Estado |
|---|---|---|
| Marca (OR-B4-072) | `ProductStyle` y paleta (`publicacion.ts:17`, `negocio/marca.ts:75`) | EXISTENTE |
| IA | `AiProvider.extract` con imagen JPG/PNG/WebP y JSON Schema (`ai-provider.ts:1-38`) | EXISTENTE |
| Cupo de IA | Límite nuevo `ajustesFotoIA` en `planes.ts` (como `logosIA`), no `cupoLecturasIA` | IMPLEMENTADO (D-FOTO-06) |
| Librería de imágenes | `sharp` 0.35 en `apps/api` (dependencia nueva; binarios por plataforma, sin scripts de instalación, funciona con `npm ci --ignore-scripts` en la imagen `node:22-bookworm-slim`) | IMPLEMENTADO (D-FOTO-05) |
| Archivos | `photoStorageDir`, `photoPath` (`product-photos.ts`) | EXISTENTE |
| Búsqueda de productos | `ProductSearchParams`, `LIST_FILTERS` (`product-search.ts:39-70`) | EXISTENTE |
| Tienda | `store-catalog.service.ts:303,350,384,422` (primera foto y lista de fotos) | EXISTENTE |
| Mensajería | Foto del producto en el chat (`messaging.service.ts:2364,2386`) | EXISTENTE |
| Explorador | Productos con foto (`explorer.service.ts:170-174`) | EXISTENTE |

## 10. Glosario

| Término | Significado |
|---|---|
| Original | El archivo tal como se subió (achicado por el navegador). Nunca se modifica |
| Sin fondo | PNG con transparencia: el producto recortado del fondo |
| Con estilo | Imagen final: sin fondo (u original) sobre el fondo, luz, sombra y 3D de la marca, con el ajuste aplicado |
| Ajuste | Parámetros propios de la foto: brillo, contraste, saturación, encuadre, color de fondo sugerido. No destructivo |
| Etiqueta | Palabra libre que el negocio pone a una foto para encontrarla («frente», «promo») |
| Máscara | Mapa de qué píxeles son producto y cuáles fondo |

## 11. Procesos AS-IS

**P-CAT-09 Fotos (EXISTENTE).** Desde el editor de Mercadería (`ProductPhotos.tsx`) se sube (el navegador achica), se elige principal o se quita, vía `/panel/mercaderia/fotos` (intents `upload`, `first`, `remove`, `_business.panel.mercaderia_.fotos.tsx`) → `POST/PATCH/DELETE /catalogo/productos/:id/fotos` (`catalog.controller.ts:703-746`). Reglas: hasta 5 fotos (`MAX_PHOTOS`), 5 MB (`PHOTO_MAX_BYTES`), JPG/PNG/WebP leídos de los bytes (`sniffPhoto`), la única foto de un producto publicado no se borra (`LAST_PHOTO_OF_PUBLISHED`, `catalog-flags.ts:49`).

**Estilo (EXISTENTE).** Marca › Publicaciones guarda `publicacion` (`PATCH /negocio/marca`). La tienda arma clases y variables CSS con `pictureProps` (`publicacion.ts:95`); con `foto: 'LLENA'` no aplica fondo. `FUNDIDA` usa `mix-blend-mode: multiply` (`app.css:352`).

**Datos (EXISTENTE).** `ProductoFoto` (`schema.prisma`, modelo `ProductoFoto`): `id`, `businessId`, `productoId`, `orden`, `storageKey`, `mimeType`, `sizeBytes`, `origenArchivo`, `origenUrl`, `textoAlternativo`, `createdAt`. Índice `[businessId, productoId, orden]`.

**IA (EXISTENTE).** `AiProvider.extract` recibe instrucciones, archivos (imagen o PDF) y un JSON Schema; devuelve JSON. Se registra en `LecturaIA` con `UsoLecturaIA` (`DOCUMENTO_PROVEEDOR`, `ETIQUETA`, `LOGO`, `PORTADA`).

## 12. Procesos TO-BE

```mermaid
flowchart TD
  A[Abrir Fotos] --> B[Filtrar / buscar / etiquetas]
  B --> C{Una o varias}
  C -- una --> D[Detalle de la foto]
  C -- varias --> L[Acción en lote: etiquetar, quitar fondo, ajuste IA]
  D --> E[Quitar fondo: barra + pincel] --> F[Guardar sin fondo]
  D --> G[Ajuste con IA] --> H{Aceptar}
  H -- sí --> I[Guardar ajuste]
  H -- no --> D
  F --> J[Tienda usa sin fondo + estilo CSS]
  I --> J
  F --> K[Versión con estilo para fuera de la tienda]
  I --> K
```

- **PR-FOTO-01 Buscar y seleccionar fotos** (galería).
- **PR-FOTO-02 Etiquetar** (una o en lote).
- **PR-FOTO-03 Quitar fondo** (navegador; guarda la versión sin fondo).
- **PR-FOTO-04 Ajustar** (manual o sugerido por IA).
- **PR-FOTO-05 Generar la versión con estilo** (D-FOTO-05).
- **PR-FOTO-06 Mostrar** (tienda, chat, compartir: qué versión va dónde).

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Permiso | Disparador |
|---|---|---|---|
| PR-FOTO-01 | Buscar y seleccionar | CATALOG_VIEW | Abrir Fotos |
| PR-FOTO-02 | Etiquetar | CATALOG_MANAGE | Escribir etiqueta |
| PR-FOTO-03 | Quitar fondo | CATALOG_MANAGE | «Sacar fondo» |
| PR-FOTO-04 | Ajustar (manual / IA) | CATALOG_MANAGE | «Ajustar» / «Que la IA lo ajuste» |
| PR-FOTO-05 | Versión con estilo | sistema | Foto cambiada, estilo cambiado o pedido de uso |
| PR-FOTO-06 | Mostrar | público / CATALOG_VIEW | Tienda, chat, compartir |

## 14. Casos de uso y escenarios

| ID | Caso | Camino feliz | Excepciones |
|---|---|---|---|
| UC-FOTO-01 | Encontrar las fotos sin fondo de bebidas | Filtro categoría «Bebidas» + «Versión: sin fondo» | Ninguna → estado vacío con «Quitar filtros» |
| UC-FOTO-02 | Etiquetar 30 fotos como «verano» | Seleccionar, «Etiquetar», escribir, confirmar | Etiqueta de más de 30 letras → 400 |
| UC-FOTO-03 | Sacar el fondo de una foto sobre la mesa | Abrir, «Sacar fondo», ajustar barra, retocar con pincel, guardar | Fondo con muchas cosas → aviso «Este fondo es difícil: usá el pincel» |
| UC-FOTO-04 | Sacar el fondo de 20 fotos de estudio | Seleccionar, «Sacar fondo» en lote (automático), revisar | Una queda mal → se abre sola para retocar |
| UC-FOTO-05 | Mejorar una foto oscura con IA | «Que la IA lo ajuste», ver antes/después, aceptar | Sin cupo → «Usaste los ajustes con IA del mes» |
| UC-FOTO-06 | Mandar un producto por chat con el estilo | El chat usa la versión con estilo | Sin versión con estilo → original |
| UC-FOTO-07 | Volver a la original | «Usar la original en la tienda» | — |

## 15. Historias de usuario y criterios de aceptación

- **HU-FOTO-01** Como Gestor de stock quiero ver todas las fotos juntas con filtros para encontrar las que faltan arreglar. *Dado* 200 productos con fotos, *cuando* filtro «Sin fondo: no», *entonces* veo solo las que no tienen versión sin fondo, paginadas de a 48.
- **HU-FOTO-02** Como Owner quiero sacar el fondo sin pagar IA. *Dado* una foto de fondo liso, *cuando* toco «Sacar fondo», *entonces* en menos de 3 segundos veo el resultado sobre un damero y puedo guardarlo.
- **HU-FOTO-03** Como Owner quiero que la tienda use la foto sin fondo con mi estilo. *Dado* una foto con versión sin fondo y estilo «Estudio», *cuando* la abro en la tienda, *entonces* veo el producto recortado sobre el fondo de estudio, sin el rectángulo de la foto.
- **HU-FOTO-04** Como Owner quiero que la IA ajuste la foto y decidir yo. *Dado* una foto oscura, *cuando* pido el ajuste, *entonces* veo antes/después y nada cambia hasta que toco «Usar este ajuste».
- **HU-FOTO-05** Como Vendedor quiero buscar fotos para mandar a un cliente, sin poder cambiarlas.

## 16. Reglas de negocio

| ID | Regla | Origen | Estado |
|---|---|---|---|
| BR-FOTO-001 | La original nunca se modifica ni se reemplaza por una versión; borrar la foto borra sus versiones | D-FOTO-02 | IMPLEMENTADO (borrar la foto borra original, sin fondo y con estilo) |
| BR-FOTO-002 | Cada foto tiene como máximo una versión sin fondo y una con estilo; no cuentan para el límite de 5 fotos (BR-CAT-020) | Diseño | IMPLEMENTADO (columnas de la misma fila) |
| BR-FOTO-003 | La versión sin fondo es PNG con transparencia, hasta 2000 px de lado y 5 MB, leída de los bytes | BR-CAT-020 | IMPLEMENTADO (`isCutoutPng`: firma PNG y tamaño del encabezado IHDR) |
| BR-FOTO-004 | Quitar el fondo se hace en el navegador, sin IA y sin enviar la foto a terceros | D-FOTO-04 | IMPLEMENTADO |
| BR-FOTO-005 | La tienda muestra la versión sin fondo si existe y la foto tiene «usar sin fondo» activo; si no, la original. El estilo se aplica con CSS sobre esa imagen | D-FOTO-02 | IMPLEMENTADO (`storePhotoRef`: `<id>.<hora>` = sin fondo) |
| BR-FOTO-006 | Con versión sin fondo, `FUNDIDA` deja de usar `mix-blend-mode` y muestra el PNG tal cual | P3 | IMPLEMENTADO (clase `is-cutout`, tienda y vista previa de Publicaciones) |
| BR-FOTO-007 | Fuera de la tienda (chat, compartir, vista de producto en otros módulos) se usa la versión con estilo; si no existe o está desactualizada, la que usa la tienda | D-FOTO-02 | IMPLEMENTADO (la con estilo parte de lo que muestra la tienda; la tarjeta de producto del chat la usa y, si no se puede dibujar, manda la original) |
| BR-FOTO-008 | La versión con estilo está desactualizada si cambió la foto, su sin fondo, su ajuste o el estilo de la marca (huella `estiloHash`); se rehace la próxima vez que se pide | D-FOTO-05 | IMPLEMENTADO (`styleFingerprint`: reglas del dibujo, archivo de partida, niveles del ajuste, estilo y colores; la sugerencia de fondo no cuenta) |
| BR-FOTO-009 | El ajuste con IA solo devuelve parámetros dentro de rangos fijos (§24.3); el programa los aplica; nada se guarda hasta que una persona lo acepta | D-FOTO-01 | IMPLEMENTADO (`suggestedAdjust` lleva los números a su rango; `adjustOf` rechaza lo que manda una persona fuera de rango) |
| BR-FOTO-010 | Cada pedido de ajuste con IA cuenta un uso contra el cupo, se acepte o no; uno que falla por tiempo no cuenta (como `TIEMPO_AGOTADO` hoy). Límite mensual por plan `ajustesFotoIA`: Negocio 30, Cadena 150, Franquicia 500; Holding sin límite (como `logosIA`). Una respuesta sin ajuste tampoco cuenta | D-FOTO-06 | IMPLEMENTADO |
| BR-FOTO-011 | Etiquetas: hasta 10 por foto, 1 a 30 caracteres, en minúsculas y sin espacios en los extremos; se guardan sin repetir | D-FOTO-03 | IMPLEMENTADO |
| BR-FOTO-012 | VENDEDOR ve la galería y descarga; no cambia nada | §6 | IMPLEMENTADO |
| BR-FOTO-013 | Acciones en lote: hasta 100 fotos por vez; quitar fondo en lote, hasta 20 (corre en el navegador) | Rendimiento | IMPLEMENTADO (etiquetas); quitar fondo en lote PENDIENTE (después de PR 5) |
| BR-FOTO-014 | Al IA se le manda solo la imagen y las instrucciones; nunca nombre del negocio, producto ni precio | `ai-provider.ts` (AiExtractRequest.instructions) | IMPLEMENTADO (la API lee la foto guardada, la que muestra la tienda; el navegador no manda imágenes) |

## 17. Validaciones y excepciones

| Código | Caso | Mensaje |
|---|---|---|
| 400 | Etiqueta vacía o de más de 30 caracteres | «Cada etiqueta tiene de 1 a 30 letras.» |
| 400 | Más de 10 etiquetas | «Cada foto lleva hasta 10 etiquetas.» |
| 400 | Sin fondo que no es PNG o pesa más de 5 MB | «La foto sin fondo tiene que ser PNG de hasta 5 MB.» |
| 400 | Ajuste fuera de rango | «Ese ajuste no es válido.» |
| 400 | Lote de más de 100 | «Elegí hasta 100 fotos por vez.» |
| 403 | Sin `CATALOG_MANAGE` | Mensaje estándar de permisos |
| 404 | Foto de otro negocio o borrada | «No encontramos esa foto.» |
| 409 | La foto cambió mientras se editaba (`versionSinFondo` distinta) | «Esta foto cambió mientras la editabas. Volvé a abrirla.» |
| 429 | Sin cupo de IA | «Usaste los ajustes con IA del mes.» |
| 503 | IA no disponible | «La IA no está disponible ahora. Probá más tarde.» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Producto {
    id
    businessId
    publicado
  }
  class ProductoFoto {
    id
    orden
    storageKey  «original»
    sinFondoKey?  «PROPUESTO»
    usarSinFondo  «PROPUESTO»
    ajuste?  «PROPUESTO»
    etiquetas[]  «PROPUESTO»
    estiloKey?  «IMPLEMENTADO»
    estiloHash?  «IMPLEMENTADO»
  }
  class Marca {
    publicacion: ProductStyle
    paleta
  }
  Producto "1" --> "0..5" ProductoFoto
  Marca ..> ProductoFoto : estilo (lectura)
```

## 19. Modelo de datos conceptual y lógico

Se extiende `ProductoFoto` (sin tablas nuevas):

| Campo | Tipo | Nulo | Descripción | Estado |
|---|---|---|---|---|
| `sinFondoKey` | String | Sí | Archivo PNG sin fondo (misma carpeta, `photoPath`) | IMPLEMENTADO (`20270113010000_producto_foto_sin_fondo`) |
| `sinFondoBytes` | Int | Sí | Peso del PNG | IMPLEMENTADO |
| `sinFondoAt` | DateTime | Sí | Cuándo se guardó; nombra la foto en la tienda (`<id>.<hora>`) | IMPLEMENTADO |
| `usarSinFondo` | Boolean | No (default `true`) | Si la tienda usa la versión sin fondo cuando existe | IMPLEMENTADO |
| `ajuste` | Json | Sí | Parámetros (§24.3); null = sin ajuste; uno que no cambia nada se guarda como null | IMPLEMENTADO (`20270114010000_producto_foto_ajuste`) |
| `ajusteOrigen` | Enum `MANUAL \| IA` | Sí | Quién lo eligió (`OrigenAjusteFoto`) | IMPLEMENTADO |
| `etiquetas` | String[] | No (default `{}`) | Etiquetas libres (BR-FOTO-011); índice GIN sobre `etiquetas` (RLS ya filtra por negocio) | IMPLEMENTADO (`20270112010000_producto_foto_etiquetas`) |
| `estiloKey` | String | Sí | Archivo con estilo para fuera de la tienda (`<negocio>/<uuid>-estilo.jpg`) | IMPLEMENTADO (`20270115010000_producto_foto_estilo`) |
| `estiloHash` | String | Sí | Huella del estilo, ajuste y versión usados (24 hex) | IMPLEMENTADO |
| `updatedAt` | DateTime | No | Concurrencia optimista (409) | IMPLEMENTADO |

`UsoLecturaIA` suma `AJUSTE_FOTO` (IMPLEMENTADO). Migración aditiva, sin tocar filas existentes.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Producto : "businessId"
  Producto ||--o{ ProductoFoto : "businessId, productoId"
  Empresa ||--o{ LecturaIA : "businessId"
  ProductoFoto {
    uuid id PK
    uuid businessId FK
    uuid productoId FK
    int orden
    string storageKey "EXISTENTE"
    string mimeType "EXISTENTE"
    int sizeBytes "EXISTENTE"
    string textoAlternativo "EXISTENTE"
    string sinFondoKey "PROPUESTO"
    boolean usarSinFondo "PROPUESTO"
    json ajuste "PROPUESTO"
    string_array etiquetas "PROPUESTO"
    string estiloKey "IMPLEMENTADO"
    string estiloHash "IMPLEMENTADO"
    datetime updatedAt "PROPUESTO"
  }
  LecturaIA {
    uuid id PK
    uuid businessId FK
    enum uso "suma AJUSTE_FOTO"
  }
```

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> SoloOriginal: subir (CATALOG_MANAGE)
  SoloOriginal --> ConSinFondo: guardar sin fondo
  ConSinFondo --> ConSinFondo: retocar y volver a guardar (409 si cambió)
  ConSinFondo --> SoloOriginal: quitar sin fondo
  SoloOriginal --> SoloOriginal: ajustar (manual o IA aceptado)
  ConSinFondo --> ConSinFondo: ajustar
  SoloOriginal --> [*]: borrar foto (no si es la única de un publicado)
  ConSinFondo --> [*]: borrar foto (borra versiones)
```

La versión con estilo tiene su propio estado derivado: **al día** (`estiloHash` = huella actual) o **desactualizada** (BR-FOTO-008). Actor: el sistema, al pedir la versión (D-FOTO-05).

## 22. Arquitectura C4

```mermaid
C4Container
  title Fotos de productos
  Person(staff, "Equipo del negocio")
  Person(cliente, "Cliente")
  Container(panel, "Panel (React Router)", "TS", "Galería, editor sin fondo (Web Worker + canvas), ajuste")
  Container(api, "API (NestJS)", "TS", "ProductPhotosService, búsqueda de fotos, ajuste IA")
  ContainerDb(db, "PostgreSQL", "Prisma", "ProductoFoto, LecturaIA")
  Container(files, "Archivos", "Volumen", "original, sin fondo, con estilo")
  System_Ext(ia, "Proveedor de IA", "Lee la imagen y devuelve parámetros")
  Rel(staff, panel, "Usa")
  Rel(cliente, api, "Ve la tienda")
  Rel(panel, api, "HTTP")
  Rel(api, db, "Prisma")
  Rel(api, files, "Lee / escribe")
  Rel(api, ia, "extract(imagen, schema)")
```

## 23. Arquitectura backend

| Componente | Responsabilidad | Estado |
|---|---|---|
| `ProductPhotosService` (`catalog/product-photos.service.ts`) | Subir, ordenar, quitar, servir; suma sin fondo, ajuste, etiquetas | EXISTENTE + PROPUESTO |
| `PhotoGalleryService` (`catalog/photo-gallery.service.ts`) + `photo-gallery.ts` (puro) | Listado de fotos con filtros de productos + etiquetas (la versión llega en PR 3) | IMPLEMENTADO |
| `PhotoAdjustAiService` (`catalog/photo-adjust-ai.service.ts`) | Pide parámetros a `AiService`, valida rangos, registra `LecturaIA` | PROPUESTO |
| `photo-adjust.ts` (puro) | Rangos y normalización del ajuste | IMPLEMENTADO |
| `styled-photo.ts` (puro) | Plan del dibujo (fondo, luz, sombra, marco), ajuste sobre píxeles y huella (`estiloHash`) | IMPLEMENTADO |
| `StyledPhotoService` (`catalog/styled-photo.service.ts`) | Arma la versión con estilo con `sharp` cuando se pide y está desactualizada; la guarda con su huella; un dibujo por foto a la vez; módulo propio (`StyledPhotoModule`) para que lo use el chat | IMPLEMENTADO (D-FOTO-05) |

La búsqueda reutiliza `ProductSearchParams` (`product-search.ts:58`) para elegir productos y une con sus fotos; filtros propios: `etiqueta[]` (cualquiera de las elegidas; `sin-etiqueta` = sin ninguna) y `orden=recientes`; cualquier otro `orden` sigue el orden de Productos (IMPLEMENTADO). `version` (`original`, `sin-fondo`, `con-ajuste`) llega con PR 3.

## 24. APIs, DTOs y contratos

### 24.1 Existentes (EXISTENTE)

`GET/POST /catalogo/productos/:id/fotos`, `PATCH .../fotos/orden`, `DELETE .../fotos/:fotoId`, `GET .../fotos/:fotoId` (`catalog.controller.ts:703-746`).

### 24.2 Nuevos (PROPUESTO)

| Método y ruta | Permiso | Cuerpo / query | Respuesta |
|---|---|---|---|
| `GET /catalogo/fotos` | CATALOG_VIEW | Filtros de productos (`q`, `categoria[]`, `marca[]`, `proveedor[]`, `atributo[]`, `stock[]`, `estado`, …) + `etiqueta[]`, `version`, `pagina` | `{ fotos, total, pagina, paginas, porPagina, opciones: { …de Productos, etiqueta: SearchOption[] }, sugerencias }` (IMPLEMENTADO) |
| `PATCH /catalogo/productos/:id/fotos/:fotoId` | CATALOG_MANAGE | `{ etiquetas?, textoAlternativo?, updatedAt? }` (IMPLEMENTADO); `usarSinFondo?`, `ajuste?` en PR 3 y 4 | la foto |
| `POST /catalogo/fotos/etiquetas` | CATALOG_MANAGE | `{ ids: uuid[≤100], agregar: string[], quitar: string[] }` | `{ cambiadas, sinLugar, encontradas }` (IMPLEMENTADO) |
| `PUT /catalogo/productos/:id/fotos/:fotoId/sin-fondo` | CATALOG_MANAGE | multipart `archivo` (PNG ≤5 MB, ≤2000 px) + `updatedAt` (409 si es vieja) | la foto (IMPLEMENTADO) |
| `DELETE /catalogo/productos/:id/fotos/:fotoId/sin-fondo` | CATALOG_MANAGE | — | la foto; 404 si no tenía (IMPLEMENTADO) |
| `GET /catalogo/productos/:id/fotos/:fotoId?version=original\|sin-fondo\|tienda` | CATALOG_VIEW | — | Archivo; `version` por defecto: original; `tienda` = lo que muestra la tienda (IMPLEMENTADO) |
| `GET /catalogo/productos/:id/fotos/:fotoId/estilo` | CATALOG_VIEW | — | JPEG 1080×1080 con el estilo de la marca, dibujado si falta o está desactualizado; `Cache-Control: private, no-cache`; 404 de otro negocio; 422 si la foto no se puede leer (IMPLEMENTADO) |
| `GET /:slug/tienda/productos/:id/fotos/<id>.<hora>` | Público | — | La sin fondo cuando la tienda la usa; `<id>` solo, la original. Caché inmutable (IMPLEMENTADO) |
| `POST /catalogo/productos/:id/fotos/:fotoId/ajuste-ia` | CATALOG_MANAGE | — | `{ ajuste: Ajuste, explicacion: string, cupo, usados }` (no guarda); 429 sin cupo, 503 sin IA o sin respuesta usable (no descuenta) (IMPLEMENTADO) |
| `GET /catalogo/fotos/ia` | CATALOG_VIEW | — | `{ disponible, plan, cupo, usados }` (cupo = `ajustesFotoIA` del plan) (IMPLEMENTADO) |

```ts
type FotoGaleria = {
  id: string; productoId: string; producto: { nombre: string; codigo: string | null; publicado: boolean };
  orden: number; principal: boolean; createdAt: string; updatedAt: string;
  textoAlternativo: string | null; etiquetas: string[];
  sinFondo: boolean; usarSinFondo: boolean;
  ajuste: Ajuste | null; ajusteOrigen: 'MANUAL' | 'IA' | null;
  estilo: 'AL_DIA' | 'DESACTUALIZADA' | 'NO'; // D-FOTO-05: se rehace al pedirla (IMPLEMENTADO)
};
```

La tienda (`/tienda/:slug/...foto...`) no cambia de ruta: el servidor elige la versión por BR-FOTO-005 y suma `ajuste` a lo que ya manda (`store-catalog.service.ts:350,422`).

### 24.3 Ajuste (IMPLEMENTADO, salvo encuadre)

```ts
type Ajuste = {
  brillo: number;      // -30..30 (%)
  contraste: number;   // -30..30 (%)
  saturacion: number;  // -30..30 (%)
  calidez: number;     // -20..20 (tono, %)
  // encuadre: PENDIENTE: en la tienda se vería distinto que en el archivo con estilo; requiere decisión
  fondoSugerido: string | null; // id de paleta de la marca o #RRGGBB claro; solo sugiere
};
```

En la tienda se aplica con CSS (`filter: brightness() contrast() saturate() sepia()` y `object-position`/`object-view-box` o recorte con `clip-path`); en la versión con estilo, `adjustPixels` aplica lo mismo sobre los píxeles, en el mismo orden (brillo, contraste, saturación con la matriz de CSS, calidez con la matriz de la web), IMPLEMENTADO. El schema que se manda a la IA tiene esos rangos; el servidor vuelve a validarlos (BR-FOTO-009).

## 25. Eventos de dominio e integración

Siguiendo el patrón de `process-intelligence/*-event-log.ts` (registro derivado de lo escrito, sin tablas nuevas):

| Actividad | Cuándo | Fuente |
|---|---|---|
| `CatalogPhotoUploaded` | Alta de foto | `ProductoFoto.createdAt` (EXISTENTE) |
| `CatalogPhotoBackgroundRemoved` | Guardar sin fondo | `sinFondoAt` |
| `CatalogPhotoAdjusted` | Guardar ajuste (detalle `MANUAL` o `IA`) | auditoría (`recordAudit`) |
| `CatalogPhotoAiAdjustRequested` | Pedido a la IA | `LecturaIA` (uso `AJUSTE_FOTO`) |
| `CatalogPhotoTagged` | Cambio de etiquetas | auditoría |
| `CatalogPhotoRemoved` | Baja de foto | auditoría (EXISTENTE) |

Sin textos libres ni etiquetas en el registro de procesos (como los otros logs): solo ids, actividad, momento, actor y detalle corto.

## 26. Arquitectura frontend

| Pieza | Responsabilidad | Estado |
|---|---|---|
| `_business.panel.mercaderia_.fotos.tsx` | Suma `loader`, pantalla e intents `tags` y `retag` (los de Mercadería siguen igual) | IMPLEMENTADO |
| Grilla, selección y barra de lote | Dentro de la ruta (`PhotosPage`, `BatchBar`, `PhotoDetail`); estilos `.ws-gallery*` en `panel.css` | IMPLEMENTADO |
| `utils/photo-gallery.ts` `PHOTO_SEARCH` | Reusa `ListSearch` y los filtros de Productos + etiquetas | IMPLEMENTADO |
| `components/panel/BackgroundEraser.tsx` | Editor sin fondo (canvas, barra, pincel, deshacer, comparar) | IMPLEMENTADO |
| `_business.panel.mercaderia_.fotos_.$productoId.$fotoId.fondo.tsx` | Ruta de FOTO-V03; guarda con `PUT .../sin-fondo` y vuelve a la galería con los mismos filtros | IMPLEMENTADO |
| `utils/background-removal.ts` | Algoritmo puro (§26.1), con pruebas sobre fotos sintéticas | IMPLEMENTADO |
| `workers/background-removal.worker.ts` | Algoritmo sin IA (§26.1), fuera del hilo principal; sin worker corre en la página | IMPLEMENTADO |
| `utils/photo-adjust.ts` + `components/PhotoAdjustFilters.tsx` | Ajuste → `filter` (brillo, contraste, saturación con CSS; calidez con `feColorMatrix` en pasos de 2) para tienda, galería y Publicaciones | IMPLEMENTADO |
| `_business.panel.mercaderia_.fotos_.$productoId.$fotoId.ajuste.tsx` | FOTO-V04: antes/después, barras, «Que la IA lo ajuste» con el cupo | IMPLEMENTADO |
| `utils/publicacion.ts` `pictureProps` | Suma el ajuste y la regla BR-FOTO-006 | EXISTENTE + PROPUESTO |

### 26.1 Algoritmo para quitar el fondo (sin IA)

1. Leer la imagen a un canvas de hasta 1600 px de lado (IMPLEMENTADO: así responde rápido en celulares; la API acepta hasta 2000).
2. Tomar los píxeles del borde (2% de cada lado) y agruparlos en hasta 3 colores dominantes (k-means en espacio Lab).
3. Relleno por inundación desde el borde: un píxel es fondo si su distancia Lab al color dominante más cercano es menor que el umbral de la barra («Cuánto fondo sacar», 5..60, por defecto 22) y está conectado al borde.
4. Limpieza: quitar islas de producto de menos del 0,2% de la imagen (IMPLEMENTADO). Llenar agujeros de fondo encerrados queda PENDIENTE: el relleno desde el borde ya deja adentro lo encerrado, y el pincel lo resuelve.
5. Borde suave: difuminar la máscara 1 px (promedio 3×3) para que no quede serrucho.
6. Pincel «Borrar» y «Recuperar» (tamaño 5..80 px) sobre la máscara, con deshacer de 10 pasos (IMPLEMENTADO).
7. Recortar al contenido con 4% de margen y exportar PNG con transparencia; si pasa de 5 MB se achica hasta entrar.

Detección de fondo difícil: si los colores del borde tienen mucha dispersión (desvío Lab alto) se avisa «Este fondo es difícil: usá el pincel» (UC-FOTO-03).

## 27. Especificación de vistas y navegación

```mermaid
flowchart LR
  M[Menú: Gestión de Inventario › Fotos] --> V01[FOTO-V01 Galería]
  V01 --> V02[FOTO-V02 Detalle de la foto]
  V02 --> V03[FOTO-V03 Sacar fondo]
  V02 --> V04[FOTO-V04 Ajustar / IA]
  V01 --> V05[FOTO-V05 Acción en lote]
  V02 --> P[Producto en Mercadería]
  MP[Marca › Publicaciones] -. vista previa con sin fondo .-> V01
```

### FOTO-V01 — Galería

- **Objetivo:** ver, buscar y seleccionar todas las fotos. **Proceso:** PR-FOTO-01. **Actor:** OWNER, ADMIN, GESTOR_DE_STOCK (gestionan), VENDEDOR (solo ver).
- **Entrada:** solapa «Fotos» (`AppShell.tsx:138`). URL con los filtros en la query (se puede compartir).
- **Layout (`panel-layout`):** encabezado «Fotos de tus productos», texto guía, barra de búsqueda, filtros (los de Productos + «Etiquetas» + «Versión»), chips de filtros activos, grilla de miniaturas (4–6 columnas en escritorio, 2 en celular), paginación de a 48.
- **Tarjeta:** miniatura (versión que usa la tienda), nombre del producto, insignias «Principal», «Sin fondo», «Ajustada», «IA», etiquetas (hasta 3 y «+N»), casilla de selección.
- **Acciones:** abrir detalle; seleccionar; «Seleccionar todas las de esta página»; subir fotos a un producto (elige producto).
- **Estados:** cargando (esqueletos); vacío sin fotos («Todavía no subiste fotos. Empezá desde un producto.»); vacío con filtros («No hay fotos con estos filtros» + «Quitar filtros»); error (`ResultNote`).
- **Backend:** `GET /catalogo/fotos`. **PI:** ninguno (lectura).
- **Accesibilidad:** cada miniatura con `alt` = texto alternativo o nombre del producto; selección por teclado (espacio); foco visible.
- **Aceptación:** filtros iguales a Productos; la URL guarda filtros; 48 por página; VENDEDOR no ve casillas ni acciones.

### FOTO-V02 — Detalle de la foto

- **Objetivo:** ver las versiones y editar datos. **Proceso:** PR-FOTO-02/03/04. **Entrada:** tocar una tarjeta (panel lateral en escritorio, página en celular).
- **Contenido:** pestañas «Original», «Sin fondo», «Con estilo» (vista previa con el estilo de la marca, usando `pictureProps`); producto (link); etiquetas (campo con sugerencias); texto alternativo; interruptor «Usar sin fondo en la tienda».
- **Acciones:** «Sacar fondo» (V03), «Ajustar» (V04), «Que la IA lo ajuste» (V04), «Hacer principal», «Descargar» (cada versión), «Quitar foto» (confirmación; bloqueado si es la única de un publicado, BR-CAT-026).
- **Flujo etiquetas:** escribir → validar 1–30 → `PATCH .../fotos/:fotoId { etiquetas, updatedAt }` → BR-FOTO-011 → guarda → actualiza la tarjeta → `CatalogPhotoTagged`.
- **Estados:** guardando; 409 («Esta foto cambió…» + «Volver a abrir»).
- **Aceptación:** la original siempre se puede ver y descargar; con estilo muestra «Desactualizada» cuando corresponde.
- **Con estilo (IMPLEMENTADO, PR 5):** desplegable «Con el estilo de tu marca, para compartir»; cerrado no pide la imagen, así no se dibuja nada hasta abrirlo; dice si está lista o se rehace; «Descargar con estilo».

### FOTO-V03 — Sacar fondo

- **Objetivo:** crear o retocar la versión sin fondo. **Proceso:** PR-FOTO-03.
- **Layout:** lienzo grande con damero de fondo; a la derecha (abajo en celular): barra «Cuánto fondo sacar», pincel «Borrar» / «Recuperar», tamaño del pincel, «Deshacer», «Comparar» (mantener apretado muestra la original), «Guardar», «Cancelar».
- **Flujo:** abrir → el worker calcula la máscara (§26.1) → muestra resultado (<3 s para 2000 px) → la persona ajusta → «Guardar» → PNG → `PUT .../sin-fondo` (multipart, `updatedAt`) → BR-FOTO-003 → guarda archivo y campos → respuesta → vuelve a V02 con la pestaña «Sin fondo» → `CatalogPhotoBackgroundRemoved`.
- **Validaciones:** PNG ≤5 MB (si pasa, se baja la resolución antes de mandar).
- **Estados:** calculando (barra de progreso del worker); aviso de fondo difícil; error al guardar (no se pierde el trabajo: queda en memoria hasta cerrar).
- **Accesibilidad:** la barra y los botones se manejan con teclado; «Mantené para comparar» funciona con Enter o espacio. La alternativa «Borrar zona» con rectángulo queda PENDIENTE.
- **Aceptación:** sin red hacia terceros (BR-FOTO-004); cancelar no cambia nada.

### FOTO-V04 — Ajustar (manual o IA)

- **Objetivo:** fijar brillo, contraste, saturación y calidez (encuadre PENDIENTE). **Proceso:** PR-FOTO-04. IMPLEMENTADO.
- **Layout:** antes/después lado a lado (o deslizador sobre la foto), controles con rangos de §24.3, botón «Que la IA lo ajuste» con el cupo («Te quedan 18 este mes»), «Usar este ajuste», «Quitar ajuste», «Cancelar».
- **Flujo IA:** tocar → `POST .../ajuste-ia` → BR-FOTO-009/010/014 → la IA devuelve parámetros + una explicación corta («Estaba oscura: subí el brillo y centré el producto») → se cargan en los controles → la persona acepta o cambia → `PATCH { ajuste, updatedAt }` (`ajusteOrigen: IA` si no tocó nada, `MANUAL` si tocó) → `CatalogPhotoAiAdjustRequested`, `CatalogPhotoAdjusted`.
- **Estados:** pidiendo (spinner, cancelable); sin cupo (botón deshabilitado con el motivo); IA no disponible.
- **Aceptación:** sin aceptar no se guarda nada; el ajuste se ve igual en la tienda.

### FOTO-V05 — Acción en lote

- **Objetivo:** aplicar algo a varias fotos. **Entrada:** barra fija al seleccionar («12 seleccionadas»).
- **Acciones:** «Etiquetar» (agregar/quitar; `POST /catalogo/fotos/etiquetas`), «Sacar fondo» (hasta 20, automático con la barra por defecto; las de fondo difícil quedan marcadas para revisar), «Que la IA las ajuste» (cada una cuenta un uso; confirmación con el total), «Usar sin fondo / original en la tienda», «Descargar» (ZIP armado en el navegador).
- **Estados:** progreso «7 de 20»; resumen final («18 listas, 2 para revisar»).
- **Aceptación:** límites de BR-FOTO-013; una falla no frena el resto.

### Cambio en Marca › Publicaciones (EXISTENTE + PROPUESTO)

La vista previa usa la versión sin fondo cuando existe y suma un aviso: «Tenés N fotos sin sacarles el fondo. [Ir a Fotos]» (link a V01 con `version=original`).

```mermaid
journey
  title Sacar el fondo y verlo en la tienda
  section Panel
    Abrir Fotos: 4: Gestor
    Filtrar sin fondo = no: 4: Gestor
    Sacar fondo y retocar: 3: Gestor
    Guardar: 5: Gestor
  section Tienda
    Ver el producto con el estilo: 5: Cliente
```

```mermaid
sequenceDiagram
  participant U as Persona
  participant W as Worker (navegador)
  participant P as Panel
  participant A as API
  participant F as Archivos
  U->>P: Sacar fondo
  P->>W: imagen + umbral
  W-->>P: máscara
  U->>P: retoques y Guardar
  P->>A: PUT /fotos/:id/sin-fondo (PNG, updatedAt)
  A->>A: CATALOG_MANAGE, negocio, PNG ≤5 MB, updatedAt
  A->>F: escribir PNG
  A-->>P: FotoGaleria (sinFondo=true)
```

## 28. Integración con Process Intelligence & Data Mining

- **Captura:** actividades de §25, con el contrato de los otros logs (`caseId` = id de la foto, `activity`, `at`, `actorId`, `detail`, `source`). `process_id` = `PR-FOTO`; `entity_type` = `ProductoFoto`.
- **Análisis:** cuántas fotos tienen sin fondo por negocio; tiempo entre subir y sacar el fondo; tasa de aceptación de los ajustes con IA; fotos retocadas varias veces (retrabajo); relación entre «tiene sin fondo» y ventas del producto (asociación, **no causalidad**).
- **Visualización:** en Fotos solo contadores operativos («23 sin fondo, 5 para revisar»); el análisis va en el módulo de Process Intelligence.
- **Gobierno:** sin etiquetas ni texto alternativo en el registro; aislado por `businessId`; reprocesable porque se deriva de lo guardado.

## 29. Seguridad y aislamiento multi-tenant

- Todo por `CompanyScopedPrismaService` con `businessId` del token, nunca del cliente.
- Archivos con `photoPath` (rechaza rutas fuera de la carpeta) y tipo leído de los bytes (`sniffPhoto`); el PNG sin fondo se valida igual.
- `PATCH`/`PUT`/`DELETE` sobre una foto de otro negocio → 404 (no 403, para no revelar que existe).
- La IA recibe solo la imagen (BR-FOTO-014); el resultado se valida con rangos antes de usarse.
- Lotes con ids de otro negocio: se ignoran y se cuentan solo los propios.
- Prueba de aislamiento B3 para `GET /catalogo/fotos` y cada escritura.

## 30. Integridad transaccional y concurrencia

- Guardar sin fondo: escribir archivo nuevo → actualizar fila en transacción comparando `updatedAt` → borrar el archivo anterior después del commit; si la transacción falla, se borra el archivo nuevo.
- Borrar foto: borra fila y luego sus archivos (original, sin fondo, con estilo), como hoy con la original.
- Etiquetas en lote: un `updateMany` por grupo, en una transacción.

## 31. Auditoría y trazabilidad

`recordAudit` (EXISTENTE, `auditoria/product-audit`): las etiquetas se registran como `PRODUCTO_EDITADO` con `antes`/`despues` `{ nombre, foto, etiquetas }` (IMPLEMENTADO, igual que hoy las fotos); sin fondo y ajuste, igual, en PR 3 y 4. Sin guardar la imagen en la auditoría.

## 32. Observabilidad y métricas

Contadores: pedidos de ajuste con IA (ok / ilegible / tiempo / error), tiempo de respuesta de la IA, tamaño medio del PNG sin fondo, renders con estilo y su duración (D-FOTO-05). Logs sin datos del negocio.

## 33. Requisitos no funcionales

- Galería: primera página en < 800 ms con 5.000 fotos (índices `[businessId, productoId, orden]` y GIN de etiquetas).
- Sin fondo: < 3 s para 2000 px en un celular medio; corre en Web Worker.
- Miniaturas: `loading="lazy"`; la API sirve la versión pedida con `Cache-Control` privado.
- Accesibilidad AA; todo usable en celular.

## 34. Testing y estrategia QA

- Unitarias puras: rangos y normalización del ajuste, huella, etiquetas, algoritmo de máscara con imágenes sintéticas (fondo liso, degradé, con objeto del mismo color).
- API: permisos por rol, 404 entre negocios, 409 por `updatedAt`, PNG inválido, cupo de IA.
- Integración B4: subir → sin fondo → tienda devuelve la versión correcta → borrar borra todo.
- Web (vitest): loader con filtros, acciones, `pictureProps` con ajuste y BR-FOTO-006.

## 35. Criterios UAT

1. Abro Fotos y veo todas las fotos, con los mismos filtros que Productos.
2. Saco el fondo de una foto sobre la mesa en menos de 30 s y la tienda la muestra recortada con mi estilo.
3. Pido el ajuste con IA, veo antes/después y, si no acepto, nada cambia.
4. Etiqueto 20 fotos de una vez y las encuentro por esa etiqueta.
5. Un Vendedor ve y descarga, pero no cambia nada.

## 36. Migración y compatibilidad

Migración aditiva (columnas nulas o con default). Las fotos actuales quedan como «solo original» y la tienda se ve igual que hoy hasta que alguien saque un fondo. `FUNDIDA` sigue con `multiply` para fotos sin versión sin fondo.

## 37. Riesgos y decisiones

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Quitar fondo sin IA falla con fondos con cosas | Aviso, pincel y la original siempre disponible (D-FOTO-04) |
| Celulares viejos lentos | Worker, límite de 2000 px, lote de 20 |
| El ajuste con IA no convence | Siempre se acepta a mano; contador de aceptación en PI |
| Muchos archivos | Una versión de cada tipo por foto; se borran con la foto |

### 37.2 Decisiones

| ID | Pregunta | Decisión |
|---|---|---|
| D-FOTO-01 | Efecto con IA | **APROBADA A** (Owner, 2026-12-30): la IA mira la foto y elige parámetros; el programa los aplica. Sin proveedor nuevo |
| D-FOTO-02 | Dónde va la versión con estilo | **APROBADA A** (Owner, 2026-12-30): afuera de la tienda; la tienda aplica el estilo con CSS sobre la versión sin fondo |
| D-FOTO-03 | Etiquetas | **APROBADA A** (Owner, 2026-12-30): etiquetas libres por foto, además de los filtros de Productos |
| D-FOTO-04 | Quitar fondo | **APROBADA A** (Owner, 2026-12-30): automático en el navegador, con barra y pincel |
| D-FOTO-05 | Dónde se genera la versión con estilo y cómo se mantiene al día | **APROBADA A** (Owner, 2026-12-31): en el servidor, **cuando se usa** (chat, compartir, `GET ?version=estilo`), con `sharp` (dependencia nueva en `apps/api`), guardada con su huella `estiloHash`; si cambió la foto, su sin fondo, su ajuste o el estilo de la marca, se rehace la próxima vez que se pide. Descartadas: B (rehacer en tandas en el navegador) y C (marcar desactualizadas y reprocesar a mano) |
| D-FOTO-06 | Contra qué cupo cuenta el ajuste con IA | **APROBADA A** (Owner, 2026-12-31): un límite nuevo por plan, `ajustesFotoIA`, como `logosIA` (`planes.ts`): Inicial 30, Crecimiento 150, Pro 500 al mes; uso `AJUSTE_FOTO` en `LecturaIA`. Descartadas: B (`cupoLecturasIA`) y C (compartido con logos y portadas) |

## 38. Matriz de trazabilidad

| Regla | Proceso | Datos | Endpoint | Vista | Prueba |
|---|---|---|---|---|---|
| BR-FOTO-001 | PR-FOTO-03/04 | `storageKey` | `PUT sin-fondo`, `PATCH` | V02 | API + B4 |
| BR-FOTO-003 | PR-FOTO-03 | `sinFondoKey` | `PUT sin-fondo` | V03 | API |
| BR-FOTO-004 | PR-FOTO-03 | — | — | V03 | Web |
| BR-FOTO-005/006 | PR-FOTO-06 | `usarSinFondo` | tienda | tienda, V02 | B4 + Web |
| BR-FOTO-007/008 | PR-FOTO-05 | `estiloKey`, `estiloHash` | `GET .../estilo`, chat | V02 | API (`styled-photo.spec.ts`, `p19-5`) |
| BR-FOTO-009/010/014 | PR-FOTO-04 | `ajuste`, `LecturaIA` | `POST ajuste-ia` | V04 | API |
| BR-FOTO-011 | PR-FOTO-02 | `etiquetas` | `PATCH`, `POST etiquetas` | V02, V05 | API |
| BR-FOTO-012 | PR-FOTO-01 | — | todos | V01 | API + Web |
| BR-FOTO-013 | PR-FOTO-02/03/04 | — | `POST etiquetas` | V05 | Web |

## 39. Diagramas de secuencia

```mermaid
sequenceDiagram
  participant U as Persona
  participant P as Panel
  participant A as API
  participant I as IA
  participant D as Base
  U->>P: Que la IA lo ajuste
  P->>A: POST /fotos/:id/ajuste-ia
  A->>D: usos del mes vs ajustesFotoIA del plan
  alt sin cupo
    A-->>P: 429
  else con cupo
    A->>I: extract(imagen, schema de Ajuste)
    I-->>A: parámetros + explicación
    A->>A: validar rangos (BR-FOTO-009)
    A->>D: LecturaIA (AJUSTE_FOTO)
    A-->>P: { ajuste, explicacion }
    U->>P: Usar este ajuste
    P->>A: PATCH { ajuste, updatedAt }
    A->>D: guardar (409 si cambió)
  end
```

## 40. BPMN 2.0

[`SSD-CAT-FOTO-001-bpmn/CAT-FOTO-preparar-foto.bpmn`](SSD-CAT-FOTO-001-bpmn/CAT-FOTO-preparar-foto.bpmn): buscar la foto, sacar el fondo (con retoque si el fondo es difícil), ajustar (manual o IA, con aceptación) y publicar en la tienda. Modelo conceptual, no ejecutable.

## Plan de implementación (PROPUESTO)

| PR | Contenido | Depende de |
|---|---|---|
| 1 | Esta especificación | — |
| 2 | Galería (V01, V02 sin edición de versiones), etiquetas (V05 etiquetar), `GET /catalogo/fotos`, migración de `etiquetas` y `updatedAt` | 1 |
| 3 | Sacar fondo (V03, worker), `PUT/DELETE sin-fondo`, tienda con BR-FOTO-005/006, vista previa de Publicaciones | 2 |
| 4 | Ajuste manual e IA (V04), `ajuste-ia`, límite `ajustesFotoIA` | 2 |
| 5 | Versión con estilo para fuera de la tienda con `sharp` (chat, compartir) — IMPLEMENTADO | 3 |
