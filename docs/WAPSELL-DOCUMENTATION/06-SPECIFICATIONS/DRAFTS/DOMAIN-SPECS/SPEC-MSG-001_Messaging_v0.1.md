# SSD-MSG-001 — Mensajería: chats del negocio con clientes, equipo y creadores

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-MSG-001. El archivo conserva el nombre `SPEC-MSG-001_Messaging_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-MSG-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-013, ADR-014, OR-B4-018, OR-B4-027, OR-B4-031, OR-B4-037, las etapas E1 a E6 y «Composer» del Owner (2026-11-26 y 2026-12-10) que cita el código, D-CRE-03 y D-CRE-04 (chat con creadores) y D-UI-04 A (Mensajería exenta de la plantilla, aprobada el 2026-12-18) |
| Fecha | 2026-12-19 |
| Dominio | Messaging |
| Se usa en | **Ambos**: Mensajes en el panel y chat de la tienda en la App Cliente; el chat con creadores (Red) usa el mismo motor |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | IAM, CUS (cliente), ORD, SAL, CAT, CRE, Notificaciones (ADR-014), Auditoría |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-MSG-001-bpmn/`](SSD-MSG-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (conversaciones directas y grupales, cuatro modos de acceso, tiempo real por Socket.IO y SSE, bandeja, asignación, etiquetas, asociaciones, carrito y pedido desde el chat, encuestas, programados, automáticos, avisos push y por e-mail), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-MSG-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-MSG con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC): 01 C, 02 B, 03 A, 04 A, 05 A, 06 A, 07 B, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO (o FUERA DEL MVP, DESCARTADO o EXISTENTE donde la opción lo dice) |

## 2. Resumen ejecutivo

Mensajería responde tres preguntas: **quién habla con quién**, **qué se dijo** y **qué venta sale de esa charla**.

Analogía: es el WhatsApp Business del negocio, pero adentro de Wapsell. El cliente escribe desde la tienda, el equipo contesta desde el panel, y en la misma charla se puede mandar un producto, armar el carrito y crear el pedido.

Dónde está hoy (verificado en `26c3d9f`):
- **Conversaciones** `DIRECT` (dos personas) o `GROUP` (hasta 50), con participantes del equipo, clientes o creadores de la Red (`externalUserId`).
- **Cuatro modos de acceso** documentados en el servicio: participante (lee y escribe), Owner o Admin con `MESSAGING_MANAGE` (lee todo, no escribe si no participa), ajeno (nada) y otro negocio (404).
- **Tiempo real:** Socket.IO en `/messaging`; la PWA lo recibe por SSE a través del servidor Remix (`realtime.server.ts`).
- **Como WhatsApp:** editar hasta 15 minutos, borrar para todos hasta 2 días, reenviar a 5 chats, reacciones de un emoji, destacados, confirmaciones de lectura (que cada uno puede apagar), fijar hasta 3 chats, archivar y silenciar.
- **Equipo:** asignar un chat a una persona, etiquetas de cliente (hasta 30), respuestas rápidas, saludo y mensaje de ausencia con horario.
- **Venta en el chat:** asociar cliente, pedido, venta, producto, compra o creador; tarjeta de producto; carrito y pedido desde la conversación.
- **Composer:** fotos, PDF, documentos, notas de voz y videos (con su límite), vista previa de links con protección contra direcciones internas, encuestas y mensajes programados.
- **Avisos:** push a quien no tiene Wapsell abierto y un e-mail si el mensaje sigue sin leer después de 10 minutos.
- **Huecos:** no hay estados de conversación (resuelta, esperando), ni notas internas; no hay eventos de dominio fuera del tiempo real; tres archivos `.bak` versionados; la pantalla Mensajes tiene 2.201 líneas en un solo archivo.

## 3. Contexto del negocio

En Argentina el comercio chico vende por WhatsApp. Wapsell propone que esa charla pase dentro del sistema, donde el producto, el stock, el precio y el pedido ya están, y donde el equipo puede repartirse los chats.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-MSG-01 | Que nadie lea un chat ajeno | 0 accesos fuera de los cuatro modos (integración `messaging-participation`) |
| O-MSG-02 | Que un mensaje no se duplique al reintentar | Único por `clientMessageId` y autor |
| O-MSG-03 | Que el cliente no espere sin respuesta | Tiempo hasta la primera respuesta (PI) |
| O-MSG-04 | Que una charla termine en venta sin salir del chat | Pedidos creados desde la conversación |
| O-MSG-05 | Que el servidor nunca visite direcciones internas | Vista previa y push solo a direcciones públicas permitidas |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- tiempo real (`EXISTENTE`), historial paginado (`EXISTENTE`, 50 por página, hasta 100), bandeja (`EXISTENTE`), búsqueda (`EXISTENTE`, hasta 30 resultados), adjuntos (`EXISTENTE`);
- notas internas (`no existe`, D-MSG-02);
- etiquetas (`EXISTENTE`, sobre el cliente, no sobre la conversación: D-MSG-07);
- asignación (`EXISTENTE`);
- handoff (`no existe` como proceso; la asignación cumple ese rol);
- contexto comercial (`EXISTENTE`: asociaciones, carrito, pedido, tarjetas);
- automáticos, encuestas, programados, reacciones, destacados, reenvío, confirmaciones de lectura, avisos push y por e-mail (`EXISTENTE`, no estaban en v0.1).

**Excluye:**
- el envío de notificaciones fuera del chat como capacidad compartida (ADR-014), salvo los avisos de mensajes nuevos;
- el perfil del creador y su vidriera (PRF, CRE), aunque su chat usa este motor (`/red/chats`, D-CRE-03);
- canales externos (WhatsApp, Instagram), que irían por Integraciones (INT).

## 6. Actores, roles y permisos

| Actor | Identidad en el chat | Qué hace |
|---|---|---|
| OWNER, ADMIN | `userId` | Todo lo de `MESSAGING_USE`; leen todos los chats; asignan, etiquetas, automáticos y respuestas rápidas |
| VENDEDOR, GESTOR_DE_STOCK | `userId` | Chats donde participan |
| REPARTIDOR | — | Sin mensajería |
| Cliente de la tienda | `customerId` | Su chat con el negocio, por la tienda |
| Creador de la Red | `externalUserId` | Su chat con el negocio, desde la App (`/red/chats`) |
| Sistema | `type = SYSTEM` | Avisos de pedido y devolución; automáticos (`automatic = true`) |

| Permiso | Para qué | Quién (matriz AUTH-04) |
|---|---|---|
| `MESSAGING_USE` | Usar el chat, notas de v0.1 incluidas | OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK |
| `MESSAGING_MANAGE` | Leer todos los chats, asignar, etiquetas, automáticos, respuestas rápidas (OR-B4-027) | OWNER, ADMIN |
| `MESSAGING_USE` + `SALES_CREATE` | Armar el carrito desde el chat | — |
| `MESSAGING_USE` + `ORDERS_MANAGE` | Crear el pedido desde el chat | — |
| `CUSTOMER_POLICY` | Endpoints del cliente en la tienda | Cliente con sesión de la tienda |

## 7. Contexto del dominio y DDD

Subdominio **central** para la venta conversacional. Lenguaje: chat, conversación, participante, mensaje, adjunto, tarjeta, asociación, asignado, etiqueta, fijado, archivado, silenciado, leído, automático, programado, encuesta.

v0.1 decía que Mensajería es dueña de conversaciones, mensajes, participantes, notas y etiquetas, y que «los dominios de negocio son owners de sus registros comerciales». El AS-IS cumple lo segundo: la asociación guarda solo tipo e id de la entidad, y el pedido o la venta se crean por los servicios de ORD y SAL.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  MSG["Mensajería (MSG)<br/>Conversation, Message, Participant, asociaciones, bandeja"]
  RT["Tiempo real<br/>Socket.IO /messaging + SSE"]
  IAM["IAM"]
  CUS["Clientes (CUS)"]
  ORD["Pedidos (ORD)"]
  SAL["Ventas (SAL)"]
  CAT["Catálogo (CAT)"]
  CRE["Creadores (CRE)"]
  NOTI["Avisos push y e-mail"]
  AUD["Auditoría"]
  IAM -->|"quién y con qué permiso"| MSG
  CUS -->|"customerId, etiquetas"| MSG
  MSG -->|"crear pedido, carrito"| ORD
  MSG -->|"carrito"| SAL
  CAT -->|"tarjeta de producto"| MSG
  CRE -->|"chat con creador"| MSG
  ORD -->|"avisos SYSTEM"| MSG
  MSG --> RT
  MSG --> NOTI
```

| Relación | Tipo | Estado |
|---|---|---|
| MSG → ORD, SAL | La conversación llama a sus servicios; guarda la asociación | EXISTENTE |
| ORD, devoluciones → MSG | Mensajes `SYSTEM` del negocio (`customer-notice.service.ts`) | EXISTENTE |
| CRE → MSG | `/red/chats` con `externalUserId` y asociación `CREATOR` | EXISTENTE |
| MSG → Tiempo real | `MessagingGateway` publica creado, editado, borrado, reacción, leído, escribiendo, presencia, bandeja | EXISTENTE |
| MSG → Avisos | `MessagingAlertsService` (push VAPID y e-mail) | EXISTENTE |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| IAM | Usuario, membresía, permisos; el chat se desconecta al suspender (`MembershipStatusChanged`) | EXISTENTE |
| CUS | `Cliente`, `CustomerLabel` | EXISTENTE |
| ORD, SAL | Pedido y carrito desde el chat | EXISTENTE |
| CAT | Tarjeta de producto | EXISTENTE |
| CRE | Chat con creadores, tope de contactos | EXISTENTE |
| Almacenamiento | Adjuntos | EXISTENTE |
| Web push | Claves VAPID; sin ellas el push queda apagado | EXISTENTE |
| Correo | Aviso de no leídos | EXISTENTE |
| Process Platform D2 | Outbox | PROPUESTO (D-MSG-03 A, aprobada 2026-12-28) |

## 10. Glosario

| Término | Significado |
|---|---|
| Conversación | Chat `DIRECT` (dos) o `GROUP` (hasta 50) |
| Participante | Persona del equipo, cliente o creador dentro de un chat |
| Asociación | Vínculo del chat con un cliente, pedido, venta, producto, compra o creador |
| Asignado | La persona del equipo a cargo del chat |
| Etiqueta | Marca de color sobre un cliente, visible en la bandeja |
| Fijado, archivado, silenciado | Preferencias de cada persona sobre un chat |
| Automático | Saludo o mensaje de ausencia, marcado «Mensaje automático» |
| Programado | Mensaje que sale solo a la hora elegida |
| Confirmación de lectura | Quién leyó y cuándo; cada uno puede apagarla |
| `clientMessageId` | Id que pone quien envía para que un reintento no duplique |

## 11. Procesos AS-IS

**P-MSG-01 Abrir una conversación.** `POST /messaging/conversations` (`MESSAGING_USE`): `DIRECT` exige exactamente otro participante; `GROUP` hasta 50. El cliente abre la suya escribiendo en la tienda (`POST /:businessSlug/tienda/chat/mensajes`). Un negocio contacta hasta 20 creadores nuevos por día (D-CRE-04 A).

**P-MSG-02 Enviar un mensaje.** `POST /messaging/conversations/:id/messages` con `clientMessageId` (único por conversación y autor) y `sequence` creciente. Solo un participante activo escribe. Tipos `TEXT`, `IMAGE`, `FILE`, `VOICE`, `SYSTEM`. Se publica en tiempo real, se actualiza la bandeja de los participantes y se disparan los avisos.

**P-MSG-03 Adjuntar.** `POST :id/attachments` (cliente: `POST adjuntos`): fotos y PDF (OR-B4-037), documentos Word y Excel, notas de voz (16 MB) y videos (64 MB); otros archivos hasta 10 MB; el formato se lee de los primeros bytes (`chat-files.ts`).

**P-MSG-04 Vista previa de links.** El servidor visita la página solo si es una dirección pública, resuelta y usada en la misma conexión, puertos 80 y 443, sin usuario y contraseña, hasta 3 redirecciones revisadas, 4 segundos y 1 MB, sin compresión y solo HTML (`link-preview.ts`).

**P-MSG-05 Editar, borrar, reaccionar, destacar, reenviar.** Editar hasta 15 minutos; borrar para todos hasta 2 días; una reacción por persona y mensaje, un solo emoji; destacar; reenviar a hasta 5 chats (`messaging.service.ts:220-223`).

**P-MSG-06 Leer.** `POST :id/messages/:messageId/read`; `ConversationReadState` guarda hasta dónde leyó cada participante; `MessageReadReceipt` dice quién leyó cada mensaje; cada persona puede apagar sus confirmaciones (`read-receipts/preferences`).

**P-MSG-07 Bandeja.** `GET /messaging/conversations`, `unread`, `starred`, `search`, `contacts`. Fijar (hasta 3), archivar y silenciar por persona (`/messaging/conversations/:id/fijado | archivado | silencio`).

**P-MSG-08 Asignar y etiquetar.** `PUT /messaging/conversations/:id/asignado` y `DELETE` (`MESSAGING_MANAGE`), lista del equipo (`GET /messaging/equipo`). Etiquetas: crear, renombrar, borrar (`MESSAGING_MANAGE`, hasta 30) y ponerlas o sacarlas a un cliente (`MESSAGING_USE`).

**P-MSG-08b Reportar y bloquear a una persona (OR-B4-067).** `PUT` y `DELETE /messaging/conversations/:id/personas/:participantId/bloqueo` y `POST …/reportes` (`MESSAGING_USE`), sobre un cliente o un creador del chat, nunca sobre alguien del equipo. Bloquea quien atiende el chat, o el dueño o un administrador; queda en auditoría. La persona bloqueada no puede escribir, reaccionar ni votar en ningún chat de ese comercio, y el equipo no puede escribirle; pedidos, compras y sus avisos siguen. Nadie le avisa.

**P-MSG-09 Venta en el chat.** Asociaciones con historial (`:id/associations`, `history`); tarjeta de producto (`POST :id/products`); carrito del cliente (`GET :id/cart`, `PUT :id/cart/items` con `SALES_CREATE`); crear pedido (`POST :id/orders` con `ORDERS_MANAGE`). El cliente también manda productos desde la tienda (`POST productos`). **Tarjeta con foto (Owner 2026-12-25, «cuando se publican en los chats… la card sea más sofisticada siempre con la foto»):** al compartir, la primera foto del producto se copia con los archivos del chat. La tarjeta (`imagen: true`) sirve esa copia por la misma ruta de adjuntos y con el mismo permiso que una foto del chat (`GET attachments/:id`; cliente: `GET adjuntos/:id`). Por eso la tarjeta conserva la foto con la que se mandó, y se ve aunque el producto no esté publicado. Un producto sin foto se manda igual, sin imagen. La tarjeta muestra lo que paga el cliente, el precio de lista tachado y «Oferta» cuando hay descuento. **Tarjeta de pedido con fotos (mismo pedido del Owner):** la tarjeta de pedido (OR-B4-053) se arma al leerla. Cada producto trae `productoId` y si tiene foto (`foto`). La foto se pide desde la tarjeta: `GET attachments/:id?producto=<id>` (el cliente usa `GET adjuntos/:id?producto=<id>`), con el permiso de la conversación. Sirve la primera foto actual del producto, publicado o no, y solo si el producto está en ese pedido.

**P-MSG-10 Encuestas.** Solo el equipo crea (hasta 10 opciones, simple o múltiple); todos votan; se muestran conteos, nunca quién votó; un creador cuenta como un votante más.

**P-MSG-11 Programados.** `POST :id/scheduled`: hasta 2.000 caracteres, hasta 90 días adelante, hasta 50 pendientes; cada 20 segundos salen los vencidos, revisando de nuevo a su autor (`scheduled-messages.sender.ts`). El cliente también programa (`programados`).

**P-MSG-12 Automáticos y respuestas rápidas.** En `Empresa.configuracion`: saludo con el primer mensaje del cliente o si vuelve después de 14 días; mensaje de ausencia fuera de horario, como mucho cada 12 horas por cliente; hasta 2 turnos por día, hora de Argentina; empiezan apagados (Owner, 2026-11-26). Respuestas rápidas: `GET` y `PUT /messaging/conversations/quick-replies`.

**P-MSG-13 Avisos.** Push (claves VAPID) a quien no tiene una pantalla abierta, solo a servicios de push conocidos; e-mail si un mensaje del cliente sigue sin leer 10 minutos (`MESSAGE_ALERT_AFTER_MS`), uno por tanda; al cliente también. Nadie recibe avisos de un chat donde no está.

**P-MSG-14 Participantes de un grupo.** Sumar, quitar y hacer administrador (`:id/participants`, `:id/admin/:participantId`); borrar la conversación (`DELETE :id`, borrado lógico con `deletedAt`).

**P-MSG-15 Tiempo real.** Socket.IO `/messaging` con salas por conversación, por negocio y por persona; eventos de mensaje, escribiendo, presencia, bandeja y pedidos. La PWA lo recibe por SSE en `_business.panel.mensajes_.eventos` y `_customer.tienda_.$slug_.chat_.eventos`.

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| Conversación | Estados (abierta, esperando, resuelta) | PROPUESTO (D-MSG-01 C, aprobada 2026-12-28) |
| Mensajes | Notas internas | FUERA DEL MVP (D-MSG-02 B, aprobada 2026-12-28: sin notas internas por ahora) |
| Todos | Eventos de dominio por outbox | PROPUESTO (D-MSG-03 A, aprobada 2026-12-28) |
| Código | Quitar los `.bak` | PROPUESTO (D-MSG-04 A, aprobada 2026-12-28) |
| Datos | Retención de mensajes y adjuntos | PROPUESTO (D-MSG-05 A, aprobada 2026-12-28) |
| Configuración | Automáticos y respuestas rápidas fuera del JSON | DESCARTADO (D-MSG-06 A, aprobada 2026-12-28: siguen en `Empresa.configuracion`) |
| Etiquetas | Dueño: MSG o CUS | PROPUESTO (D-MSG-07 B, aprobada 2026-12-28) |
| Pantalla | Partir `mensajes.tsx` | PROPUESTO (D-MSG-08 A, aprobada 2026-12-28) |
| Lectura | Columnas `Message.readAt` y `deliveredAt` sin escritura | PROPUESTO (D-MSG-09 A, aprobada 2026-12-28) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-MSG-01 | Abrir conversación | Equipo, cliente | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-02 | Enviar | Participante | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-03 | Adjuntar | Participante | — |
| P-MSG-04 | Vista previa | Sistema | — |
| P-MSG-05 | Editar, borrar, reaccionar | Participante | — |
| P-MSG-06 | Leer | Participante | — |
| P-MSG-07 | Bandeja | Equipo | — |
| P-MSG-08 | Asignar y etiquetar | MESSAGING_MANAGE | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-09 | Venta en el chat | Equipo con SALES_CREATE u ORDERS_MANAGE | `MSG-conversacion-a-pedido.bpmn` |
| P-MSG-10 | Encuestas | Equipo crea, todos votan | — |
| P-MSG-11 | Programados | Participante, sistema | — |
| P-MSG-12 | Automáticos | Sistema | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-13 | Avisos | Sistema | `MSG-avisos-y-asignacion.bpmn` |
| P-MSG-14 | Grupos | Administrador del grupo | — |
| P-MSG-15 | Tiempo real | Sistema | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-MSG-01 | El cliente pregunta por un producto | Llega a la bandeja y avisa | Fuera de horario → mensaje de ausencia (cada 12 h) |
| UC-MSG-02 | El vendedor contesta con la tarjeta | Tarjeta con precio | — |
| UC-MSG-03 | Armar el pedido en el chat | Carrito y pedido | Sin `ORDERS_MANAGE` → 403 |
| UC-MSG-04 | Reintento por mala señal | Un solo mensaje | Mismo `clientMessageId` → no duplica |
| UC-MSG-05 | Editar un mensaje | Dentro de 15 min | Después → rechazado |
| UC-MSG-06 | El Owner revisa un chat ajeno | Lee | Intenta escribir sin participar → 403 |
| UC-MSG-07 | Asignar el chat a Ana | Ana lo ve como suyo | Sin `MESSAGING_MANAGE` → 403 |
| UC-MSG-08 | Mandar un link | Vista previa | Dirección interna → sin vista previa |
| UC-MSG-09 | Programar un recordatorio | Sale a la hora | Más de 90 días o 50 pendientes → 400 |
| UC-MSG-10 | Mensaje sin leer 10 minutos | E-mail al equipo | Tiene Wapsell abierto → no hay e-mail |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-MSG-01 | Como cliente quiero hablar con el negocio sin salir de la tienda | Dado que escribo, cuando el negocio contesta, entonces lo veo al instante o me llega un aviso |
| HU-MSG-02 | Como vendedor quiero cerrar la venta en el chat | Dado un cliente interesado, cuando armo el carrito y creo el pedido, entonces queda asociado al chat |
| HU-MSG-03 | Como dueño quiero repartir los chats | Dado un chat nuevo, cuando lo asigno a Ana, entonces queda a su cargo |
| HU-MSG-04 | Como dueño quiero responder aunque esté cerrado | Dado el horario cargado, cuando escriben de noche, entonces sale el mensaje de ausencia |
| HU-MSG-05 | Como cliente quiero que nadie del negocio lea mis chats sin estar en ellos, salvo el dueño | Dado un vendedor que no participa, entonces no ve mi chat |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-MSG-001 | Mensajería es dueña de conversaciones, mensajes y participantes; los registros comerciales siguen siendo de su dominio (v0.1 inv. 1) | Asociación por tipo e id; pedido creado por ORD | EXISTENTE |
| BR-MSG-002 | Toda operación valida negocio, actor y permiso (v0.1 inv. 2) | Cuatro modos de acceso (`messaging.service.ts`, comentario de cabecera) | EXISTENTE |
| BR-MSG-003 | Solo un participante activo escribe | `assertActiveParticipant` | EXISTENTE |
| BR-MSG-004 | `MESSAGING_MANAGE` lee todos los chats del negocio pero no escribe si no participa | `canReadAllConversations` | EXISTENTE |
| BR-MSG-005 | Otro negocio recibe 404, no 403 | Filtro por `businessId` | EXISTENTE |
| BR-MSG-006 | Un reintento no duplica (v0.1 inv. 4) | Únicos por `clientMessageId` y autor; `sequence` único por conversación | EXISTENTE |
| BR-MSG-007 | `DIRECT` = exactamente otro participante; `GROUP` hasta 50 | `messaging.service.ts:405-419` | EXISTENTE |
| BR-MSG-008 | Editar hasta 15 minutos; borrar para todos hasta 2 días | `EDIT_WINDOW_MS`, `DELETE_WINDOW_MS` | EXISTENTE |
| BR-MSG-009 | Reenviar a hasta 5 chats | `FORWARD_MAX_CHATS` | EXISTENTE |
| BR-MSG-010 | Una reacción por persona y mensaje, un solo emoji | `Reaction` único; validación | EXISTENTE |
| BR-MSG-011 | Formato del adjunto leído de los bytes; video 64 MB, voz 16 MB, resto 10 MB | `chat-files.ts` | EXISTENTE |
| BR-MSG-012 | La vista previa solo visita direcciones públicas con límites | `link-preview.ts` (Owner, 2026-11-26) | EXISTENTE |
| BR-MSG-013 | El push solo se envía a servicios de push conocidos | `PUSH_SERVICE_HOSTS` | EXISTENTE |
| BR-MSG-014 | Nadie recibe avisos de un chat donde no está | `messaging-alerts.service.ts` | EXISTENTE |
| BR-MSG-015 | E-mail si un mensaje del cliente sigue sin leer 10 minutos y la persona no tiene pantalla abierta; uno por tanda | `MESSAGE_ALERT_AFTER_MS` | EXISTENTE |
| BR-MSG-016 | Fijar hasta 3 chats | `MAX_PINNED` | EXISTENTE |
| BR-MSG-017 | Hasta 30 etiquetas por negocio, nombre único | `MAX_LABELS`, `@@unique([businessId, nombre])` | EXISTENTE |
| BR-MSG-018 | Saludo con el primer mensaje o tras 14 días; ausencia fuera de horario, cada 12 horas como mucho; hasta 2 turnos por día; empiezan apagados | `auto-replies.ts` | EXISTENTE |
| BR-MSG-019 | Encuesta: solo el equipo crea, hasta 10 opciones, se ven conteos y nunca quién votó | `messaging.service.ts:270-278` | EXISTENTE |
| BR-MSG-020 | Programado: hasta 2.000 caracteres, 90 días adelante, 50 pendientes; sale si su autor todavía puede | `messaging.service.ts:328-330`, sender | EXISTENTE |
| BR-MSG-021 | Un negocio contacta hasta 20 creadores nuevos por día | `CREATOR_CONTACTS_PER_DAY` (D-CRE-04 A) | EXISTENTE |
| BR-MSG-022 | Carrito desde el chat exige `SALES_CREATE`; pedido, `ORDERS_MANAGE` | `@CanonicalPermission` | EXISTENTE |
| BR-MSG-023 | Una entidad se asocia una sola vez a una conversación | «La entidad ya está asociada a esta conversación» | EXISTENTE |
| BR-MSG-024 | Al suspender a alguien, su chat en vivo se desconecta | `MembershipStatusChanged` (IAM) | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 409 | Conversación sin participantes | «La conversación requiere participantes» |
| 409 | `DIRECT` mal formada | «Una conversación DIRECT requiere exactamente otro participante» |
| 409 | Grupo de más de 50 | «Una conversación GROUP no puede superar 50 participantes» |
| 403 | Escribir sin participar | Desde `assertActiveParticipant` |
| 404 | Conversación de otro negocio | Sin revelar que existe |
| 400 | Archivo sobre el límite o de formato no permitido | Mensaje por tipo (`chat-files.ts`) |
| 400 | Edición fuera de 15 minutos o borrado fuera de 2 días | Mensajes de `messaging.service.ts` (A verificar el texto) |
| 400 | Reacción que no es un emoji | Ídem |
| 409 | Entidad ya asociada | «La entidad ya está asociada a esta conversación» |
| 400 | Programado fuera de límites | Ídem |
| 400 | Cuarto chat fijado | Ídem |
| 429 o 400 | Contactar más de 20 creadores en el día | Ídem (D-CRE-04) |
| 403 | Carrito sin `SALES_CREATE` o pedido sin `ORDERS_MANAGE` | Motor de autorización |
| 401 | Cliente sin sesión en el chat de la tienda | «Ingresá a tu cuenta» (ruta de eventos) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Conversation {
    <<Aggregate Root>>
    +type
    +assignedUserId
    +deletedAt
    +asignar()
    +borrar()
  }
  class ConversationParticipant {
    +userId
    +customerId
    +externalUserId
    +isAdmin
    +leftAt
    +removedAt
  }
  class Message {
    +sequence
    +clientMessageId
    +type
    +content
    +editedAt
    +deletedAt
    +replyToMessageId
    +forwarded
    +automatic
    +editar()
    +borrar()
  }
  class ConversationAssociation {
    +entityType
    +entityId
    +active
    +reason
  }
  class Poll {
    +question
    +multiple
  }
  class ScheduledMessage {
    +content
    +sendAt
    +estado
  }
  class ConversationPreference {
    +pinnedAt
    +archivedAt
    +mutedUntil
  }
  class ConversationReadState {
    +lastDeliveredAt
    +lastReadAt
    +lastAlertedAt
  }
  Conversation "1" --> "*" ConversationParticipant
  Conversation "1" --> "*" Message
  Conversation "1" --> "*" ConversationAssociation
  Conversation "1" --> "*" ScheduledMessage
  Message "1" --> "0..1" Poll
  Message "1" --> "*" Reaction
  Message "1" --> "*" MessageReadReceipt
  ConversationParticipant "1" --> "0..1" ConversationReadState
  Conversation "1" --> "*" ConversationPreference
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Conversation`, `ConversationParticipant`, `Message` | MSG | Por negocio | EXISTENTE |
| `ConversationAssociation` | MSG | Por negocio | EXISTENTE |
| `ConversationPreference`, `ConversationReadState` | MSG | Por negocio | EXISTENTE |
| `MessageReadReceipt`, `Reaction`, `MessageStar` | MSG | Por negocio | EXISTENTE |
| `Poll`, `PollOption`, `PollVote` | MSG | Por negocio | EXISTENTE |
| `ScheduledMessage` | MSG | Por negocio | EXISTENTE |
| `PushSubscription` | MSG (avisos) | Por negocio | EXISTENTE |
| `MessagingReadPreference` | MSG | Por negocio | EXISTENTE |
| `CustomerLabel`, `CustomerLabelAssignment` | MSG hoy (D-MSG-07) | Por negocio | EXISTENTE |
| Automáticos y respuestas rápidas | MSG, dentro de `Empresa.configuracion` | — | EXISTENTE (D-MSG-06) |

**Equivalencias con v0.1:** `Conversation` = `Conversation`; `Message` = `Message`; `Participant` = `ConversationParticipant`; `Assignment` = `Conversation.assignedUserId` y `assignedAt` (sin historial propio); `Attachment` = mensaje `IMAGE`, `FILE` o `VOICE` con su archivo; `InternalNote` = no existe (D-MSG-02); `ConversationTag` = `CustomerLabel` sobre el cliente (D-MSG-07); `ConversationEvent` = eventos de tiempo real, sin persistir (D-MSG-03).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Conversation ||--o{ ConversationParticipant : "participantes"
  Conversation ||--o{ Message : "mensajes"
  Conversation ||--o{ ConversationAssociation : "contexto"
  Conversation ||--o{ ConversationPreference : "por persona"
  Conversation ||--o{ ScheduledMessage : "programados"
  ConversationParticipant ||--o| ConversationReadState : "leído hasta"
  Message ||--o{ Reaction : "reacciones"
  Message ||--o{ MessageReadReceipt : "leído por"
  Message ||--o{ MessageStar : "destacado por"
  Message ||--o| Poll : "encuesta"
  Poll ||--o{ PollOption : "opciones"
  PollOption ||--o{ PollVote : "votos"
  CustomerLabel ||--o{ CustomerLabelAssignment : "clientes"
  Conversation {
    string id PK
    string businessId
    string type "DIRECT o GROUP"
    string assignedUserId
    datetime deletedAt
  }
  Message {
    string id PK
    string conversationId
    bigint sequence "único por conversación"
    string clientMessageId "único por autor"
    string type "TEXT IMAGE FILE VOICE SYSTEM"
    string content
    datetime editedAt
    datetime deletedAt
    boolean automatic
  }
  ConversationAssociation {
    string entityType "CUSTOMER ORDER SALE PRODUCT PURCHASE CREATOR"
    string entityId
    boolean active
    string reason
  }
```

| Campo | Tabla | Regla | Estado |
|---|---|---|---|
| `type` | Conversation | `DIRECT` o `GROUP` | EXISTENTE |
| `assignedUserId` | Conversation | Solo `MESSAGING_MANAGE` lo cambia | EXISTENTE |
| `sequence` | Message | Único por conversación; ordena | EXISTENTE |
| `clientMessageId` | Message | Único por conversación y autor | EXISTENTE |
| `readAt`, `deliveredAt` | Message | Se devuelven pero no encontré dónde se escriben | EXISTENTE (D-MSG-09) |
| `externalUserId` | Participante y afines | Creador de la Red | EXISTENTE |
| `estado` | ScheduledMessage | Texto, `PENDIENTE` por defecto | EXISTENTE |

## 21. Estados y transiciones

### 21.1 Conversación (AS-IS)

```mermaid
stateDiagram-v2
  [*] --> SinAsignar: primer mensaje o alta
  SinAsignar --> Asignada: asignar (MESSAGING_MANAGE)
  Asignada --> SinAsignar: quitar asignación
  Asignada --> Asignada: reasignar
  SinAsignar --> Borrada: borrar (deletedAt)
  Asignada --> Borrada: borrar
```

Fijar, archivar y silenciar son preferencias de cada persona, no estados de la conversación. v0.1 proponía `NEW → OPEN → ASSIGNED/WAITING → RESOLVED → CLOSED/ARCHIVED` (D-MSG-01).

### 21.2 Mensaje

```mermaid
stateDiagram-v2
  [*] --> Enviado
  Enviado --> Leido: confirmación de lectura
  Enviado --> Editado: dentro de 15 min
  Editado --> Leido
  Enviado --> Borrado: dentro de 2 días
  Editado --> Borrado
  Leido --> Borrado: dentro de 2 días
```

### 21.3 Programado

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE
  PENDIENTE --> Enviado: llega sendAt y el autor puede
  PENDIENTE --> Error: el autor ya no puede o falla
  PENDIENTE --> Cancelado: el autor lo borra
```

(A verificar los nombres exactos de los estados finales: la columna es texto.)

| Transición | Actor | Efecto | Evento (PROPUESTO) |
|---|---|---|---|
| Mensaje enviado | Participante | Tiempo real, bandeja, avisos | `MessagePersisted` |
| Leído | Participante | Confirmación y estado | `MessageRead` |
| Asignar | MESSAGING_MANAGE | Persona a cargo | `ConversationAssigned` |
| Pedido desde el chat | ORDERS_MANAGE | Pedido y asociación | `ConversationOrderCreated` |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Mensajería — contexto
  Person(cliente, "Cliente de la tienda")
  Person(equipo, "Equipo del negocio")
  Person(creador, "Creador de la Red")
  System(sys, "Wapsell", "Panel, App Cliente y API")
  System_Ext(push, "Servicios de push", "Navegadores")
  System_Ext(mail, "Correo", "Avisos de no leídos")
  System_Ext(web, "Sitios públicos", "Vista previa de links")
  Rel(cliente, sys, "Chatea con el negocio")
  Rel(equipo, sys, "Contesta, asigna, vende")
  Rel(creador, sys, "Chatea con el negocio")
  Rel(sys, push, "Web push VAPID")
  Rel(sys, mail, "E-mail")
  Rel(sys, web, "Visita con límites")
```

```mermaid
C4Container
  title Mensajería — contenedores
  Container(panel, "Panel PWA", "Remix", "Mensajes")
  Container(app, "App Cliente", "Remix", "Chat de la tienda y chats de la Red")
  Container(remix, "Servidor Remix", "Node", "SSE por persona (realtime.server)")
  Container(api, "API", "NestJS", "messaging: HTTP y Socket.IO /messaging")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Conversation, Message y afines")
  Container(files, "Archivos", "Storage", "Adjuntos")
  Rel(panel, remix, "SSE")
  Rel(app, remix, "SSE")
  Rel(remix, api, "Socket.IO")
  Rel(panel, api, "HTTP")
  Rel(api, db, "SQL por negocio")
  Rel(api, files, "Adjuntos")
```

```mermaid
C4Component
  title Mensajería — componentes
  Container_Boundary(api, "API") {
    Component(mc, "MessagingController", "/messaging/conversations", "Chats, mensajes, adjuntos, asociaciones, carrito, pedido, encuestas, programados")
    Component(ic, "MessagingInboxController y InboxService", "/messaging", "Fijar, archivar, silenciar, asignar, etiquetas, automáticos")
    Component(cc, "CustomerChatController", "/:slug/tienda/chat", "Chat del cliente")
    Component(rc, "CreatorChatController", "/red/chats", "Chat del creador")
    Component(ms, "MessagingService", "Servicio", "Reglas y cuatro modos de acceso")
    Component(gw, "MessagingGateway", "Socket.IO", "Salas, presencia, publicación")
    Component(al, "MessagingAlertsService", "Servicio", "Push y e-mail")
    Component(sc, "ScheduledMessagesSender", "Reloj de 20 s", "Programados")
    Component(lp, "link-preview.ts", "Función", "Vista previa segura")
  }
  Rel(mc, ms, "")
  Rel(cc, ms, "")
  Rel(rc, ms, "")
  Rel(ms, gw, "publica")
  Rel(ms, al, "avisa")
  Rel(sc, ms, "envía vencidos")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `MessagingController` | `messaging/messaging.controller.ts` | EXISTENTE |
| `MessagingInboxController`, `InboxService` | `messaging/messaging-inbox.controller.ts`, `inbox.service.ts` | EXISTENTE |
| `CustomerChatController` | `messaging/customer-chat.controller.ts` | EXISTENTE |
| `CreatorChatController`, `CreatorChatService` | `messaging/creator-chat.*` | EXISTENTE (SSD-CRE-001) |
| `MessagingService` | `messaging/messaging.service.ts` | EXISTENTE |
| `MessagingGateway` | `messaging/messaging.gateway.ts` (namespace `/messaging`) | EXISTENTE |
| `MessagingAlertsService` | `messaging/messaging-alerts.service.ts` | EXISTENTE |
| `ScheduledMessagesSender` | `messaging/scheduled-messages.sender.ts` | EXISTENTE |
| Reglas puras | `auto-replies.ts`, `chat-files.ts`, `link-preview.ts`, `labels.ts`, `message-serializer.ts`, `send-chat-file.ts` | EXISTENTE |
| Copias de respaldo | `messaging.gateway.ts.20261018-141915.bak`, `messaging.gateway.transport.spec.ts.20261018-141915.bak` y `test/integration/messaging-participation.integration-spec.ts.bak-i6-20261018-232152`, versionados | DEPRECADO (D-MSG-04) |
| Eventos de dominio | — | PROPUESTO (D-MSG-03) |

## 24. APIs, DTOs y contratos

### 24.1 Equipo — EXISTENTE (`/messaging/conversations`, `MESSAGING_USE` salvo nota)

| Grupo | Rutas |
|---|---|
| Bandeja | `GET /`, `GET unread`, `GET starred`, `GET search`, `GET contacts`, `GET :id` |
| Alta | `POST /` |
| Mensajes | `POST :id/messages`, `GET :id/messages`, `PATCH :id/messages/:messageId`, `DELETE :id/messages/:messageId`, `POST :id/messages/:messageId/forward` |
| Lectura | `POST :id/messages/:messageId/read`, `GET :id/messages/:messageId/read-receipts`, `GET`/`PATCH read-receipts/preferences` |
| Reacciones y destacados | `PUT`/`DELETE :id/messages/:messageId/reaction`, `PUT`/`DELETE :id/messages/:messageId/star` |
| Escribiendo | `POST :id/typing` |
| Adjuntos | `POST :id/attachments`, `GET attachments/:attachmentId`, `GET participants/:participantId/photo` |
| Comercio | `GET :id/associations`, `GET :id/associations/history`, `POST :id/associations`, `DELETE :id/associations/:associationId`, `POST :id/products`, `GET :id/cart`, `PUT :id/cart/items` (+ SALES_CREATE), `POST :id/orders` (+ ORDERS_MANAGE) |
| Encuestas | `GET`/`POST :id/polls`, `PUT :id/polls/:pollId/vote` |
| Programados | `GET`/`POST :id/scheduled`, `DELETE :id/scheduled/:scheduledId` |
| Grupo | `POST :id/participants`, `DELETE :id/participants/:participantId`, `POST :id/admin/:participantId`, `DELETE :id` |
| Push | `GET push`, `POST`/`DELETE push/subscriptions` |
| Respuestas rápidas | `GET quick-replies`, `PUT quick-replies` (MESSAGING_MANAGE) |

### 24.2 Bandeja del equipo — EXISTENTE (`/messaging`)

| Ruta | Permiso |
|---|---|
| `GET automaticos` / `PUT automaticos` | USE / MANAGE |
| `PUT`/`DELETE conversations/:id/fijado`, `archivado`, `silencio` | USE |
| `PUT`/`DELETE conversations/:id/asignado`, `GET equipo` | MANAGE |
| `PUT`/`DELETE conversations/:id/personas/:participantId/bloqueo`, `POST …/reportes` | USE |
| `GET etiquetas` / `POST`, `PATCH`, `DELETE etiquetas/:labelId` | USE / MANAGE |
| `PUT`/`DELETE clientes/:customerId/etiquetas/:labelId` | USE |

### 24.3 Cliente — EXISTENTE (`/:businessSlug/tienda/chat`, `CUSTOMER_POLICY`)

`GET /`, `POST leido`, `POST mensajes`, `PATCH mensajes/:messageId`, `DELETE mensajes/:messageId`, `PUT`/`DELETE mensajes/:messageId/reaccion`, `POST productos`, `GET encuestas`, `PUT encuestas/:pollId/voto`, `GET`/`POST programados`, `DELETE programados/:scheduledId`, `POST escribiendo`, `POST adjuntos`, `GET adjuntos/:attachmentId`, `GET`/`POST`/`DELETE avisos`.

### 24.4 Tiempo real — EXISTENTE

Socket.IO `/messaging`: `conversation.join`; eventos `presence.changed`, `inbox.changed`, `conversation.typing`, `orders.changed` y los de mensaje (creado, editado, borrado, cambiado, reacción, leído) que publica `MessagingGateway`. La PWA los recibe por SSE (`realtime.server.ts`).

## 25. Eventos de dominio e integración

AS-IS: solo eventos de tiempo real (no persistidos) y `MembershipStatusChanged` en memoria. v0.1 proponía MESSAGE_PERSISTED, MESSAGE_DELIVERED, CONVERSATION_ASSIGNED, HANDOFF_REQUESTED y CONVERSATION_RESOLVED.

| Evento (PROPUESTO) | Origen v0.1 | Payload (sin contenido del mensaje) |
|---|---|---|
| `MessagePersisted` | MESSAGE_PERSISTED | conversationId, messageId, tipo de autor, tipo de mensaje, automático sí o no |
| `MessageRead` | MESSAGE_DELIVERED | conversationId, messageId, tipo de lector |
| `ConversationAssigned` / `Unassigned` | CONVERSATION_ASSIGNED | conversationId, usuario |
| `ConversationOrderCreated` | — | conversationId, pedidoId |
| `ConversationAssociated` | — | conversationId, entityType |
| `MessageAlertSent` | — | canal (push, e-mail), tipo de destinatario |
| `ConversationResolved` | CONVERSATION_RESOLVED | Solo si D-MSG-01 B |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.mensajes.tsx` (2.201 líneas) | Bandeja y conversación | EXISTENTE; exenta de la plantilla (D-UI-04 A) |
| `_business.panel.mensajes_.adjuntar`, `adjunto.$id`, `anteriores`, `avisos`, `escribiendo`, `eventos`, `foto.$participanteId`, `no-leidos`, `productos` | Recursos de la pantalla | EXISTENTE |
| `_customer.tienda_.$slug_.chat.tsx` (1.144 líneas) | Chat del cliente | EXISTENTE |
| `_customer.tienda_.$slug_.chat_.adjuntar`, `adjunto.$id`, `avisos`, `escribiendo`, `eventos`, `leido` | Recursos del chat del cliente | EXISTENTE |
| `_customer.chats.tsx` | Lista de chats del cliente en la App | EXISTENTE |
| `_customer.cuenta_.red_.chats*` | Chats del creador | EXISTENTE (SSD-CRE-001) |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel"]
    V01["MSG-V01 Mensajes: bandeja y conversación"]
    V02["MSG-V02 Ajustes del chat: automáticos, respuestas rápidas, etiquetas"]
  end
  subgraph App["App Cliente"]
    V03["MSG-V03 Chat con la tienda"]
    V04["MSG-V04 Mis chats"]
  end
  V04 --> V03
  V01 --> V02
  V03 -. "mensaje" .-> V01
  V01 -. "respuesta" .-> V03
```

### 27.2 Flujo de navegación (de la pregunta al pedido)

```mermaid
flowchart LR
  A["Cliente escribe en la tienda"] --> B{"¿En horario?"}
  B -- No --> C["Mensaje de ausencia"]
  B -- Sí --> D["Bandeja del equipo"]
  C --> D
  D --> E["Vendedor manda la tarjeta del producto"]
  E --> F["Arma el carrito"]
  F --> G["Crea el pedido"]
  G --> H["Aviso SYSTEM al cliente"]
```

### 27.3 User journey

```mermaid
journey
  title Una venta por chat
  section Cliente
    Pregunta si hay stock: 3: Cliente
  section Vendedor
    Recibe el aviso: 4: Vendedor
    Manda la tarjeta: 5: Vendedor
    Arma el pedido: 4: Vendedor
  section Cliente
    Ve «Confirmamos tu pedido»: 5: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["MSG-V01 Mensajes"]
    L["Lista: fijados, sin leer, etiquetas, asignado"] --> C["Conversación"]
    C --> K["Composer: texto, adjunto, voz, encuesta, programado, producto"]
    C --> X["Panel de contexto: cliente, carrito, pedidos"]
  end
  K -- "Enviar" --> PM["POST :id/messages"]
  X -- "Crear pedido" --> PO["POST :id/orders"]
  L -- "Asignar" --> PA["PUT conversations/:id/asignado"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinChats
  Cargando --> Bandeja
  Bandeja --> Conversacion: elegir chat
  Conversacion --> SoloLectura: Owner sin participar
  Conversacion --> Enviando: enviar
  Enviando --> Conversacion: ok
  Enviando --> Reintento: sin conexión
  Reintento --> Enviando: mismo clientMessageId
  Conversacion --> Desconectado: membresía suspendida
```

### MSG-V01 — Mensajes (panel)

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mensajes` |
| Contenido | Bandeja a la izquierda, conversación a la derecha, contexto comercial |
| Acciones | Todo P-MSG-02 a P-MSG-11 y P-MSG-14 |
| Tiempo real | SSE `mensajes/eventos` |
| Marco | Exenta (D-UI-04 A): header y menú comunes; adentro, chats a la izquierda y conversación a la derecha |
| Permisos | MESSAGING_USE; asignar y etiquetas con MESSAGING_MANAGE |

### MSG-V02 — Ajustes del chat

| Atributo | Especificación |
|---|---|
| Contenido | Saludo y ausencia con horario, respuestas rápidas, etiquetas |
| Permiso | MESSAGING_MANAGE |
| Ubicación | Dentro de MSG-V01 (A verificar si tiene ruta propia) |

### MSG-V03 — Chat con la tienda (App)

| Atributo | Especificación |
|---|---|
| Entrada | `/tienda/:slug/chat` |
| Contenido | Conversación con el negocio, productos, encuestas, programados, avisos push |
| Sesión | Cliente de la tienda; sin sesión, «Ingresá a tu cuenta» |

### MSG-V04 — Mis chats (App)

| Atributo | Especificación |
|---|---|
| Entrada | `/chats` |
| Contenido | Los chats del comprador con todas las tiendas: búsqueda, pestañas Todos, Pedidos y No leídos, último mensaje, no leídos y pedido en curso (P04-V02, Owner 2026-12-10); cada fila abre el chat de esa tienda |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `MSG.ATENCION` (caso: conversación; del primer mensaje del cliente a la primera respuesta humana y al cierre por inactividad), `MSG.VENTA` (caso: conversación con pedido; del primer mensaje al pedido creado) y `MSG.AVISO` (caso: tanda de no leídos; de recibido a leído o a e-mail).

### 28.B Contrato canónico

`tenant_id` = negocio; `process_instance_id` según §28.A; `actor_id` = usuarioId, customerId o externalUserId; `correlation_id` = conversationId; `result` = `OK`, `SIN_RESPUESTA`, `PEDIDO`; `source` = `api.messaging`. **Nunca el contenido de los mensajes.**

### 28.C Análisis

- Tiempo hasta la primera respuesta, por persona asignada y por horario.
- Chats sin respuesta y chats que terminan en pedido.
- Eficacia de los automáticos (respuesta humana después de la ausencia).
- Avisos por e-mail enviados frente a leídos antes.

### 28.D Data Mining

Clasificar intención de la charla (consulta, pedido, reclamo) a partir de metadatos y asociaciones, nunca leyendo el contenido sin una decisión expresa (privacidad, como D-CASH-20).

### 28.E Process Mining

Discovery de atención y venta; conformidad: un mensaje de un no participante no debería existir; un pedido desde el chat sin asociación no debería existir.

### 28.F Visualización

El panel no muestra analítica de atención. Va en Reportes y en PI.

### 28.G Gobierno de datos

Sin contenido en los eventos; retención según D-MSG-05; outbox en la misma transacción que el mensaje.

## 29. Seguridad y aislamiento multi-tenant

- Cuatro modos de acceso verificados por `messaging-participation.integration-spec.ts`; otro negocio recibe 404.
- Clientes rechazados en los endpoints del equipo (SEC-01); endpoints del cliente con `CUSTOMER_POLICY`.
- Adjuntos: formato por bytes; límites por tipo.
- Vista previa de links contra SSRF: dirección pública resuelta y usada en la misma conexión, puertos 80 y 443, redirecciones revisadas, límites de tiempo y tamaño, sin compresión.
- Push solo a servicios conocidos (`PUSH_SERVICE_HOSTS`).
- Avisos solo a participantes.
- Al suspender una membresía, el socket se desconecta.

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Reintento de envío | Únicos por `clientMessageId` y autor |
| Orden de mensajes | `sequence` único por conversación |
| Dos votos de la misma persona | Únicos por opción y votante; la encuesta simple deja uno (servicio) |
| Programado tomado dos veces | `claimedAt` y estado (A verificar el bloqueo) |
| Asociación repetida | 409 |

## 31. Auditoría y trazabilidad

No encontré llamadas a `recordAudit` en `messaging/`. El historial de asociaciones (`changedBy`, `reason`, `active`) es la única traza de cambios de contexto. Asignaciones y etiquetas no se auditan (D-MSG-03 lo cubre con eventos). Los mensajes borrados quedan con `deletedAt` y `deletedByUserId`.

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `msg_first_response_seconds` (histograma) | — |
| `msg_unanswered_conversations` (gauge) | Alerta si crece |
| `msg_alert_emails_total` | — |
| `msg_push_failures_total` | Alerta por pico |
| `msg_scheduled_errors_total` | Alerta ante cualquiera |
| `msg_socket_connections` (gauge) | — |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-MSG-01 | Mensaje visible en el otro extremo p95 < 1 s | A verificar |
| RNF-MSG-02 | Página de 50 mensajes p95 < 300 ms | A verificar |
| RNF-MSG-03 | Reconexión sin perder mensajes | EXISTENTE (`anteriores`, `sequence`) — A verificar |
| RNF-MSG-04 | Accesibilidad AA del chat | A verificar |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `messaging-participation`, `p2-messaging-authorization` | Cuatro modos y permisos | EXISTENTE |
| `messaging-http`, `messaging-send-cycle` | HTTP y envío | EXISTENTE |
| `messaging-alerts` | Avisos | EXISTENTE |
| `p13-1-chat-comercio`, `s-v1-store-04-customer-chat`, `s-v1-store-05-conversation-order` | Chat del cliente y pedido | EXISTENTE |
| `p13-3-archivos-chat` | Adjuntos | EXISTENTE |
| `p32-encuestas-chat` | Encuestas | EXISTENTE |
| `p57-creadores-chat` | Chat del creador | EXISTENTE |
| Unitarios: `auto-replies`, `chat-files`, `chat-documents`, `link-preview`, `message-serializer`, `reactions`, `messaging.gateway*`, `messaging.service`, `messaging-alerts.service` | Reglas | EXISTENTE |

## 35. Criterios UAT

UAT-MSG-001..010 de v0.1 se conservan. Nuevos:

- UAT-MSG-011: un vendedor que no participa no ve el chat; el Owner lo lee pero no puede escribir.
- UAT-MSG-012: el mismo mensaje reenviado por mala señal aparece una sola vez.
- UAT-MSG-013: un link a una dirección interna no muestra vista previa ni hace que el servidor la visite.
- UAT-MSG-014: fuera de horario el cliente recibe el mensaje de ausencia una vez cada 12 horas como mucho.
- UAT-MSG-015: un pedido creado desde el chat queda asociado a la conversación y el cliente recibe el aviso.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| Estados de conversación (D-MSG-01 B) | Sí | — |
| Notas internas (D-MSG-02 A) | Sí (tipo de mensaje) | — |
| Outbox (D-MSG-03) | Sí (tabla de D2) | — |
| Quitar los `.bak` (D-MSG-04) | No | PR de limpieza |
| Retención (D-MSG-05) | Proceso de borrado | Con revisión legal |
| Automáticos en tablas (D-MSG-06 A) | Sí | — |
| Etiquetas a CUS (D-MSG-07 B) | No (cambio de dueño) | — |
| `Message.readAt`, `deliveredAt` (D-MSG-09 A) | Sí | Después de verificar que nadie las escribe |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-MSG-01 | Sin estado «resuelta», la bandeja crece y no se mide la atención | D-MSG-01 |
| R-MSG-02 | Mensajes y adjuntos guardados sin plazo | D-MSG-05 |
| R-MSG-03 | Archivos `.bak` versionados confunden y pueden quedar desactualizados | D-MSG-04 |
| R-MSG-04 | `mensajes.tsx` de 2.201 líneas es difícil de cambiar sin romper | D-MSG-08 |
| R-MSG-05 | Asignar y etiquetar no deja auditoría | D-MSG-03 |
| R-MSG-06 | Tres formas de registrar lectura | D-MSG-09 |

### 37.2 Decisiones

Heredadas: ADR-013, ADR-014; OR-B4-018, 027, 031, 037; etapas E1 a E6 y Composer del Owner (2026-11-26, 2026-12-10); D-CRE-03, D-CRE-04; D-UI-04 A.

**Grupos de clientes (Owner, 2026-12-26, aprobado):** un cliente de una tienda arma grupos propios para hablar y comprar juntos.
- Hasta **3 grupos creados por cliente en cada tienda**, contados aparte del límite de grupos del plan del negocio (D-PLT-03), que cuenta solo los grupos del equipo.
- La tienda siempre está: el grupo se crea con el cliente y el Owner del negocio como administradores; el equipo lo ve en su bandeja con el nombre del grupo.
- Los demás entran con el **link de invitación** del grupo. Abrirlo no une: el cliente entra con su cuenta de esa tienda (el token es por tienda) y confirma. Un cliente de otra tienda no puede usarlo. Leen desde que entran.
- Solo quien lo creó ve el link, lo cambia (el anterior deja de servir) y borra el grupo; los demás salen. El equipo no recibe el código del link.
- El chat del cliente con la tienda sigue aparte: los grupos de clientes no son «su» chat.
- Rutas: `GET|POST /:slug/tienda/chat/grupos`, `POST …/grupos/unirse`, `GET …/grupos/:id`, `POST …/grupos/:id/mensajes`, `POST …/grupos/:id/link`, `POST …/grupos/:id/salir`, `DELETE …/grupos/:id`. Datos: `Conversation.createdByCustomerId`, `nombre`, `inviteCode` (migración `20261226020000_grupos_clientes`).
- En los grupos van texto y archivos (fotos, videos, notas de voz y documentos, con las mismas reglas que el chat con la tienda: `POST …/grupos/:id/adjuntos`). Reacciones, respuestas, encuestas y programados siguen solo en el chat con la tienda.
- **Avisos push en los grupos:** a quien no tenga Wapsell abierto le llega el mensaje de los demás (clientes y tienda), nunca el propio. El aviso lleva el nombre del grupo como título y «Quién: texto» como cuerpo, y abre el grupo. Al equipo le llega como cualquier conversación, salvo que la haya silenciado.
- **Reacciones y respuestas en los grupos (Owner, 2026-12-27):** cada integrante reacciona con un emoji (uno por persona y mensaje; otro lo reemplaza, el mismo lo quita) y responde citando un mensaje, como en su chat con la tienda. La cita dice de quién es («Vos», el nombre del cliente o el de la tienda) y cada reacción dice quién reaccionó. Nunca se muestran ids del equipo ni de los clientes. Quien no es integrante no puede reaccionar (404).
- **Encuestas en los grupos (Owner, 2026-12-27, aprobado):** en un grupo de clientes **cualquier integrante** crea encuestas (pregunta y de 2 a 10 opciones, una o varias elecciones), además de la tienda. Es una excepción a la regla del 2026-12-10, «el equipo crea las encuestas»: fuera de los grupos de clientes, solo el equipo las crea. Todos los integrantes votan y ven **solo cantidades** (votos por opción y cuántas personas votaron), nunca quién votó ni quién la creó. `Poll` guarda a quien la creó: alguien del equipo (`createdByUserId`) o un cliente (`createdByCustomerId`), exactamente uno (CHECK `Poll_one_creator`). Quien no es integrante no crea ni vota (404).
- **Mensajes al instante en los grupos (Owner, 2026-12-27):** la pantalla del grupo usa el mismo canal en vivo que el chat con la tienda (`chat/eventos`). La API ya le avisa a cada integrante (`inbox.changed`) cuando el grupo cambia, ya sea por un mensaje, un archivo, una reacción o un voto. La pantalla recarga solo si el cambio es de ese grupo; si el canal se corta, vuelve a preguntar cada 5 segundos. «Escribiendo…» llega a los demás integrantes (`POST …/grupos/:id/escribiendo`). Por decisión del Owner (2026-12-27), en los grupos de clientes se muestra quién escribe («Ana está escribiendo…»). Se manda solo el nombre, el mismo que los integrantes ya ven en los mensajes, y nunca un id. Si no llega el nombre, se muestra «Alguien está escribiendo…». En el chat con la tienda no cambia nada: el cliente solo sabe que la tienda escribe.
- **Avisos de mensajes al primer uso (Owner, 2026-12-28, aprobado):** dos decisiones.
  - **Uno para todas:** un cliente que activa los avisos en una tienda los recibe de todas las tiendas donde es cliente con su cuenta de Wapsell (`Cliente.compradorId`), también de las que sume después. Al desactivarlos en una, se desactivan en todas. Desde «Chat» se activan con `GET|POST|DELETE /auth/comprador/avisos` (sesión de comprador). Un cliente sin cuenta de Wapsell sigue con los avisos de esa sola tienda. Cada aviso abre el chat de la tienda que escribió. Un teléfono recibe un solo aviso por mensaje aunque esté guardado en varias tiendas. Si el teléfono ya es del equipo en una tienda, en esa tienda sigue siendo del equipo.
  - **Al primer uso:** el panel muestra una tarjeta «Activá los avisos» la primera vez. Después de «Ahora no» queda el botón de Mensajes. En la tienda, el primer mensaje que manda el cliente le pregunta. En «Chat» aparece la misma tarjeta y, después, un botón chico. Los navegadores solo preguntan después de un toque, así que nunca se pregunta solo al abrir.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-MSG-01 | ¿La conversación tiene estados? | No: asignación y archivo por persona, como hoy; la atención se mide con eventos | Estados `ABIERTA`, `ESPERANDO`, `RESUELTA` con reapertura automática al escribir el cliente | Solo una marca «resuelta» por conversación | **C — APROBADA 2026-12-28** (da la medida de atención sin un ciclo de vida completo) |
| D-MSG-02 | ¿Notas internas, como pedía v0.1? | Mensaje de tipo nota visible solo para el equipo | No por ahora | Notas en la ficha del cliente (CUS), no en el chat | **B — APROBADA 2026-12-28** (no hay pedido del Owner; volver a evaluar con equipos de más de dos personas) |
| D-MSG-03 | ¿Cómo llegan los hechos del chat a PI? | Eventos de §25 por el outbox de D2, sin contenido | Solo tiempo real, como hoy | Auditoría de asignación y etiquetas y nada más | **A — APROBADA 2026-12-28** |
| D-MSG-04 | ¿Qué hacemos con los tres archivos `.bak` versionados de mensajería? | Quitarlos en un PR de limpieza (junto con los cuatro `.bak` de `apps/api/src/admin/`, fuera de este módulo) | Dejarlos | Moverlos a `docs/` | **A — APROBADA 2026-12-28** |
| D-MSG-05 | ¿Cuánto tiempo se guardan mensajes y adjuntos? | Mientras el negocio esté activo; borrado lógico; adjuntos borrados N días después del borrado del mensaje; con revisión legal | Para siempre | Plazo fijo (por ejemplo 2 años) | **A — APROBADA 2026-12-28** |
| D-MSG-06 | ¿Automáticos y respuestas rápidas siguen en `Empresa.configuracion`? | Sí, como hoy | Tablas propias con historial | Tablas propias solo para respuestas rápidas | **A — APROBADA 2026-12-28** (no hay necesidad de historial hoy) |
| D-MSG-07 | ¿De quién son las etiquetas de cliente? | De Mensajería, como hoy (las usa la bandeja) | De Clientes (CUS), y Mensajería las lee | Compartidas | **B — APROBADA 2026-12-28** (etiquetan al cliente, no a la conversación; se resuelve en SSD-CUS-001) |
| D-MSG-08 | ¿Partimos `mensajes.tsx`? | Sí: bandeja, conversación, composer y contexto como componentes, sin cambiar el comportamiento | No | Solo el composer | **A — APROBADA 2026-12-28** |
| D-MSG-09 | ¿Qué hacemos con `Message.readAt` y `deliveredAt`, que no encontré escritas? | Verificar y, si nadie las escribe, retirarlas (la lectura queda en `ConversationReadState` y `MessageReadReceipt`) | Empezar a escribirlas | Dejarlas | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-MSG-002..005 | v0.1 inv. 2, OR-B4-027 | Todos | Todos | MSG-V01 | `messaging-participation` |
| BR-MSG-006 | v0.1 inv. 4 | P-MSG-02 | `POST :id/messages` | MSG-V01, V03 | `messaging-send-cycle` |
| BR-MSG-011 | OR-B4-037, E5 | P-MSG-03 | `POST :id/attachments` | MSG-V01, V03 | `p13-3-archivos-chat` |
| BR-MSG-012 | E5 | P-MSG-04 | interno | — | `link-preview.spec` |
| BR-MSG-014, 015 | E3 | P-MSG-13 | — | — | `messaging-alerts` |
| BR-MSG-018 | E6b | P-MSG-12 | `/messaging/automaticos` | MSG-V02 | `auto-replies.spec` |
| BR-MSG-019 | Composer 2 | P-MSG-10 | `:id/polls` | MSG-V01, V03 | `p32-encuestas-chat` |
| BR-MSG-022 | — | P-MSG-09 | `:id/cart/items`, `:id/orders` | MSG-V01 | `s-v1-store-05-conversation-order` |

## 39. Diagramas de secuencia

### 39.1 Enviar un mensaje con aviso

```mermaid
sequenceDiagram
  actor C as Cliente
  participant T as Chat de la tienda
  participant A as API (CustomerChatController)
  participant S as MessagingService
  participant G as MessagingGateway
  participant R as Servidor Remix (SSE)
  participant N as MessagingAlertsService
  C->>T: escribe
  T->>A: POST mensajes con clientMessageId
  A->>S: participante activo y no duplicado
  S->>S: guarda con sequence
  S->>G: publishMessageCreated
  G->>R: Socket.IO
  R-->>T: SSE al equipo con la pantalla abierta
  S->>N: avisar a participantes sin pantalla
  N-->>N: push ahora y e-mail si sigue sin leer a los 10 min
```

### 39.2 Pedido desde el chat

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant M as Mensajes
  participant S as MessagingService
  participant O as OrdersService
  participant DB as PostgreSQL
  V->>M: Crear pedido con el carrito
  M->>S: POST :id/orders (MESSAGING_USE + ORDERS_MANAGE)
  S->>O: crear pedido del cliente del chat
  O->>DB: pedido y reserva
  S->>DB: asociación ORDER activa
  O-->>M: pedido creado
  O->>S: aviso SYSTEM al cliente
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-MSG-001-bpmn/MSG-conversacion-a-pedido.bpmn`](SSD-MSG-001-bpmn/MSG-conversacion-a-pedido.bpmn) | P-MSG-01, 02 y 09: del mensaje del cliente al pedido | Cliente, Sistema, Equipo | Conceptual |
| [`SSD-MSG-001-bpmn/MSG-avisos-y-asignacion.bpmn`](SSD-MSG-001-bpmn/MSG-avisos-y-asignacion.bpmn) | P-MSG-08, 12 y 13: automáticos, avisos y asignación | Sistema, Owner o Admin, Equipo | Conceptual |
