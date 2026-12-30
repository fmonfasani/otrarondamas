# PLAN-PLT-USO-001 — Nuevas funciones para «Uso de funciones» (Plataforma)

| Campo | Valor |
|---|---|
| Dominio | Platform Administration (SPEC-PLT-001, vista PLT-V01 «Inicio y salud», bloque uso de funciones) |
| Versión | 0.1 — 2026-12-29 |
| Estado | **PROPUESTA**. Nada de esto está aprobado ni implementado. Las decisiones `D-PLT-USO-NN` esperan al Owner. |
| Base aprobada | OR-B4-038 (solo lectura, solo agregados), OR-B4-040 (salud, actividad, uso de funciones, auditoría), BR-PLT-003, ADR-IDN-014 (negocio interno), D-PLT-03 (planes) |
| Código revisado | `main` @ `0c784ca` (2026-12-29) |

## 1. AS-IS verificado en el código

| Pieza | Dónde | Qué hace |
|---|---|---|
| Endpoint | `apps/api/src/platform-admin/platform-admin.controller.ts:135` `GET /platform-admin/adoption` | Detrás de `PlatformAdminGuard` (controller, línea 100) |
| Servicio | `apps/api/src/platform-admin/platform-insights.service.ts:264` `adoption()` | Calcula 7 funciones |
| Pantalla | `apps/wapsell-remix/app/routes/_platform.$lang.platform-admin.uso.tsx` | Dos grupos («últimos 30 días» y «configurado»), barra por función, sin interacción |
| Tipo | `apps/wapsell-remix/app/utils/platform.ts:141` `AdoptionReport` | `{ negocios, funciones[{clave,nombre,periodo,negocios,porcentaje}] }` |
| Tests | — | **No hay tests** de `adoption()` ni de la ruta |

Cómo se calcula hoy cada métrica:

| Función | Fuente | Regla |
|---|---|---|
| Total de negocios | `Empresa` | `interno = false` |
| Ventas en el mostrador | `Venta` | `createdAt` en 30 días, `distinct businessId` |
| Pedidos (tienda y chat) | `Pedido` | ídem |
| Mensajes | `Message` | ídem |
| Devoluciones | `DevolucionCliente` | ídem |
| Cobros online | `Empresa.configuracion.mercadoPago.userId` | presente |
| Respuestas rápidas | `Empresa.configuracion.respuestasRapidas` | array no vacío |
| Datos de contacto | `Empresa.configuracion.negocio` | cualquier string no vacío |

### 1.1 Problemas de conteo encontrados (verificados en el código)

1. **El negocio interno entra en el numerador pero no en el denominador.** El total filtra `interno: false` (línea 266), pero las cuatro consultas de actividad (líneas 268–288) no filtran `Empresa.interno`. Lo mismo pasa en `activity()`: las consultas crudas de `Venta`, `Pedido`, `Message` y la de negocios activos (líneas 228–243) no excluyen al interno; solo la de `Empresa` lo hace (línea 226). ADR-IDN-014 dice que el negocio interno queda fuera de las métricas.
2. **«Mensajes» cuenta mensajes de clientes y automáticos.** `Message` tiene `authorUserId` (equipo), `authorCustomerId` (cliente), `authorExternalUserId` (Red) y `automatic` (saludo o ausencia). Hoy un negocio que solo **recibió** mensajes, o que solo mandó el saludo automático, cuenta como que «usa Mensajes».
3. **«Ventas en el mostrador» cuenta ventas anuladas**, a diferencia de `activity()` y del detalle del negocio, que excluyen `ANULADA`.
4. **«Datos de contacto» es muy laxo.** Cuenta cualquiera de `telefono`, `direccion`, `horario`, `descripcion` (`apps/api/src/negocio/negocio.service.ts:57`). Con solo una descripción ya da «configurado».

**No verificado:** si en producción el negocio interno tiene ventas, pedidos o mensajes, y por lo tanto si el «1 negocio» de mostrador o el «4 negocios» de Mensajes de la pantalla actual están inflados. Hace falta mirar la base de producción, que no toqué.

### 1.2 Datos que ya existen y hoy no se miden (schema `apps/api/prisma/schema.prisma`)

Todos tienen `businessId` y `createdAt`, salvo donde se indica.

| Área | Tabla / campo | Señal de uso posible |
|---|---|---|
| Compras | `Compra` | Emitió una orden de compra |
| Facturas de proveedor | `DocumentoProveedor`, `BandejaDocumento` | Cargó documentos de proveedor |
| Lectura con IA | `LecturaIA`, `Empresa.iaHabilitada` | Activó y usó la IA |
| Listas de proveedor | `ImportacionListaProveedor` | Importó una lista |
| Caja | `AperturaCaja` (`fechaApertura`) | Abrió caja |
| Inventario por escaneo | `SesionInventario`, `IdentificadorProducto` | Hizo un conteo, cargó códigos |
| Etiquetas | `TrabajoImpresion` | Imprimió etiquetas |
| Catálogo | `ImportacionCatalogo`, `Producto.catalogoBaseItemId`, `ProductoFoto` | Importó, adoptó catálogo base, cargó fotos |
| Ofertas y fidelización | `Oferta`, `ReglaFidelizacion` | Tiene ofertas o reglas |
| Mensajería avanzada | `ScheduledMessage`, `Poll`, `CustomerLabel` | Programó mensajes, hizo encuestas, etiquetó clientes |
| Email | `EmailCampaign` | Mandó campañas |
| Equipo | `Membership` (activos > 1), `Invitacion`, `RolNegocio` | Sumó gente, roles a medida |
| Envíos | `PagoRepartidor`, `PosicionRepartidor` | Usa repartidores |
| Valoraciones | `ValoracionPedido` | Recibe valoraciones |
| Fiscal | `Empresa.cuitEstado` | CUIT validado |
| Plan | `Empresa.plan`, `planDesde`; límites en `apps/api/src/negocio/planes.ts` | Plan y uso contra límites |
| Último acceso | `Membership.lastSeenAt` | Cuándo entró el equipo al panel |

Lo que **no** se puede medir hoy:

- **Facturación electrónica ARCA:** SPEC-BIL-001 existe pero no hay tabla de comprobantes emitidos en el schema.
- **Pantallas visitadas:** `AnalyticsEvent` existe, pero ningún código fuera de `apps/api/src/analytics/` escribe eventos (`EventTrackingService` solo se usa dentro de ese módulo).
- **Historia de la configuración:** `Empresa.configuracion` es un JSON sin historial; no se sabe cuándo se conectó Mercado Pago.
- **Correo de plataforma:** `CorreoPlataforma*` no tiene `businessId`; es el buzón de Wapsell, no una función de los negocios.

## 2. Plan priorizado

Esfuerzo: S (< 1 día), M (1–3 días), L (> 3 días). Valor para decidir a quién ayudar y qué explicar.

### Antes del 1/1/2027 (sin migraciones, dentro de OR-B4-040)

| # | Función | Datos | Falta | Migración | Esfuerzo | Valor |
|---|---|---|---|---|---|---|
| 1 | **Corregir los conteos** de §1.1 (interno fuera, Mensajes = escritos por el equipo, mostrador sin anuladas, contacto = teléfono o dirección) + tests de `adoption()` | Todo existe | Filtros y tests | No | S | Alto: sin esto los % no son confiables |

Nada más antes del 1/1. Un merge a `main` despliega a producción; con dos días al lanzamiento, el resto no justifica el riesgo.

### Después del lanzamiento, sin migración (siguen siendo solo lectura y agregados)

| # | Función | Datos | Falta | Migración | Esfuerzo | Valor |
|---|---|---|---|---|---|---|
| 2 | **Detalle por función:** tocar una fila muestra qué negocios la usan y cuáles no, con enlace a `negocios/:id` | Las mismas consultas, sin `distinct` → lista de `businessId` | Endpoint `GET /adoption/:clave`, ruta nueva | No | S–M | Alto: pasa de «24 %» a «a estos 13 hay que explicarles» |
| 3 | **Catálogo ampliado de funciones** agrupado por área (Ventas, Pedidos, Mensajes, Compras, Caja, Inventario, Catálogo, Equipo, Marketing) con las señales de §1.2 | Tablas de §1.2 | Una consulta por función; tests | No | M | Alto: hoy solo se ven 7 de más de 20 módulos |
| 4 | **Filtro por plan:** % por plan (Negocio, Cadena, Franquicia, Holding) | `Empresa.plan` | Parámetro `?plan=` | No | S | Medio: muestra si quien paga Cadena usa lo que suma Cadena |
| 5 | **Uso contra límites del plan:** productos publicados, equipo y locales contra `planes.ts` | `Producto`, `Membership`, `Ubicacion`, `PLANES` | Consulta y bloque nuevo | No | S–M | Medio: anticipa quién necesita subir de plan (los límites todavía no se aplican) |
| 6 | **Embudo de activación:** creado → Owner con contraseña → productos activos → contacto → Mercado Pago → primera venta o pedido, con días hasta la primera venta | `Empresa`, `Membership`, `Usuario`, `Producto`, `Venta`, `Pedido` (salud ya calcula casi todo) | Servicio y bloque nuevo | No | M | Alto: dice en qué paso se traban los negocios nuevos |
| 7 | **Tendencia mensual de las funciones de actividad** (últimos 6 meses) | Tablas con `createdAt` | Consulta agrupada por mes, gráfico | No | M | Medio. Solo vale para lo que tiene fecha; lo «configurado» no tiene historia |
| 8 | **Exportar CSV** de la tabla (por función y, si existe #2, por negocio) | Lo mismo que la pantalla | Endpoint o descarga en la ruta | No | S | Bajo con 17 negocios |

### Después del lanzamiento, con migración o decisión nueva

| # | Función | Falta | Migración | Esfuerzo | Valor | Decisión |
|---|---|---|---|---|---|---|
| 9 | **Foto diaria de adopción** para tener historia de lo configurado (Mercado Pago, respuestas rápidas, contacto) | Tabla nueva o reutilizar `AnalyticsAggregation` (hoy sin uso), más un proceso diario | Sí, aditiva (o ninguna si se reutiliza) | M | Medio | D-PLT-USO-02 |
| 10 | **Uso de pantallas** (qué módulos abren) | Instrumentar el panel para escribir `AnalyticsEvent`; volumen y privacidad | No para la tabla; sí revisar índices | L | Alto a mediano plazo | D-PLT-USO-03 |
| 11 | **Acciones de ayuda desde Plataforma:** desde una función baja, mandar la guía (por ejemplo, cómo conectar Mercado Pago) al Owner por email, con registro `PLATFORM_*` en la auditoría del negocio | Plantilla, envío con el módulo `email` existente, auditoría | No para enviar; quizá para registrar envíos | M | Alto | D-PLT-USO-01. **Envía correos a negocios: no se implementa sin el sí del Owner.** OR-B4-040 deja «actuar sobre alertas desde la plataforma» como decisión abierta |
| 12 | **Facturación ARCA** como función medida | Depende de que exista el dominio Billing en el schema | Sí (la del dominio) | — | Alto | Depende de SPEC-BIL-001 |
| 13 | **Cohortes por mes de alta** (qué % sigue activo a 30/60/90 días) | Derivable de tablas actuales | No | M | Bajo hasta tener más negocios | — |

## 3. Decisiones pendientes

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PLT-USO-01 | ¿La plataforma puede escribirle al Owner desde una función baja? | No, como hoy: solo leer | Sí, solo plantillas fijas (guías), con confirmación y auditoría | Sí, texto libre | **B**. Decidida por el Owner el 2026-12-30 («Guías fijas») |
| D-PLT-USO-02 | ¿Cómo guardar la historia de adopción? | Tabla nueva `AdopcionDiaria` | Reutilizar `AnalyticsAggregation` | No guardar historia | **A** (semántica clara, `AnalyticsAggregation` está pensada para eventos de un negocio) |
| D-PLT-USO-03 | ¿Se instrumenta el uso de pantallas? | No | Sí, solo módulo y fecha por negocio, sin persona | Sí, con persona y sesión | **B** (respeta BR-PLT-003) |
| D-PLT-USO-04 | ¿Qué cuenta como «usa Mensajes»? | Cualquier mensaje | Mensaje escrito por el equipo, no automático | Conversaciones respondidas | **B** |

## 4. Reglas que se mantienen

- Solo agregados por negocio; nunca datos de los clientes de un negocio (BR-PLT-003). La lista de negocios de #2 muestra nombres de negocios, que la plataforma ya ve en Negocios.
- Ver estas pantallas no se audita (OR-B4-040); abrir el detalle de un negocio sí (`PLATFORM_VIEW`).
- El negocio interno queda fuera de todas las métricas (ADR-IDN-014).
- Toda pantalla nueva sigue el layout de Plataforma (`PlatformShell`); el marco `panel-layout` es del panel de negocios, no de Plataforma.

## 5. Recomendación

1. Antes del 1/1: solo #1 (corrección de conteos y tests).
2. Primera semana después del lanzamiento: #2 y #3 juntos, que convierten la pantalla en una lista de a quién ayudar.
3. Después: #6 (embudo) y #4–#5 (plan), y llevar D-PLT-USO-01 al Owner antes de #11.
