# SSD-MAIL-001 — Correo de la plataforma: un buzón de Wapsell solo para el dueño de la SaaS (v0.1)

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio o en el DNS público), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión o verificación) o **DEPRECADO**. Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, cambios de DNS, cambios en el servidor, merges ni despliegues.

| Campo | Valor |
|---|---|
| Documento | SSD-MAIL-001 |
| Versión | 0.11 (aperturas y clics, fase 7) — sucede a 0.10 |
| Estado | **DRAFT — no mergear**. Decisiones D-MAIL-01..08 **APROBADAS** con la opción sugerida (§9): Owner 2026-12-29 06:00 UTC, «si apruebo». Nada implementado todavía |
| Fecha | 2026-12-29 |
| Tipo | Adenda de SPEC-PLT-001 (Plataforma) y SPEC-INT-001 (Integraciones: correo) |
| Pedido del Owner | 2026-12-29: «quiero poder usar a wapsell como un servidor de correo, no puedo entrar con gmail … (solo propietario de la saas, es decir solo para la saas)». Aclaración del Owner: «no puedo entrar a mi cuenta de gmail de admin@wapsell.com» |
| Alcance | Solo la plataforma (dueño de Wapsell). **No** es correo para los negocios (tenants) |
| Base de código | `origin/main` `7fce67a` (2026-12-29) |
| DNS público | Leído el 2026-12-29 con la API JSON de Google Public DNS (`dns.google/resolve`) |
| Patrón | Formato compacto de adenda (como SSD-IAM-003). El esqueleto `ssd-modulo` de 40 secciones se completa si el Owner aprueba la opción y pasa a implementación |
| BPMN | [`SSD-MAIL-001-bpmn/`](SSD-MAIL-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-29 | AS-IS de código y DNS, opciones comparadas, decisiones D-MAIL-01..08 pendientes |
| 0.2 | 2026-12-29 | El Owner aprueba las 8 decisiones con la opción sugerida. §7 pasa a 3 PRs. Lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO. El Owner elige `business.wapsell.com` como subdominio que recibe (`PLATFORM_MAIL_DOMAIN`) |
| 0.3 | 2026-12-29 | El Owner pasa el DNS de `wapsell.com` a «Custom MX» en Namecheap (se apaga el reenvío gratuito) y aprueba recibir también en la raíz («Sí, armá la 2»): D-MAIL-02 pasa a A + C. `PLATFORM_MAIL_DOMAIN` acepta una lista; al crear un buzón se elige el dominio (§7.2) |
| 0.4 | 2026-12-29 | El Owner pide mejores cuerpos, tipografías, firma y funciones simples de Outlook; elige el editor Tiptap. Fases en §11; esta versión implementa la fase 1 |
| 0.5 | 2026-12-29 | El Owner pide seguir con la fase 2 («Seguir con fase 2»): borradores, deshacer envío y envío programado (§11.4) |
| 0.6 | 2026-12-29 | El Owner pide seguir con la fase 3 («Seguir con fase 3»): adjuntar al enviar y reenviar (§11.5) |
| 0.7 | 2026-12-29 | El Owner pide seguir con la fase 4 («Seguir con fase 4»): plantillas (§11.6) |
| 0.8 | 2026-12-29 | El Owner decide D-MAIL-09..12 (§11.3) y pide la parte 5a («Empezar parte 5a»): listas, campañas y baja de un clic (§11.7). Las automatizaciones quedan para la parte 5b |
| 0.9 | 2026-12-30 | El Owner decide D-MAIL-13..15 (§11.3) y pide la parte 5b («seguir con la parte 5b»): bienvenida y serie por lista, campaña que se repite como borrador (§11.8). Arreglo: sin nombre, «Hola {{nombre}}:» queda «Hola:» |
| 0.10 | 2026-12-30 | El Owner pide «gestión de bandeja de entrada para cada buzón de correo, filtros, etiquetas, borrar correos» y decide D-MAIL-16..19 (§11.3). Fase 6: Papelera, etiquetas y filtros (§11.9). Las aperturas y clics (D-MAIL-19) quedan para la fase 7 |
| 0.11 | 2026-12-30 | El Owner pide seguir con D-MAIL-19 («seguir con aperturas y clics»). Fase 7: aperturas y clics de los envíos masivos (§11.10) y aviso en la política de privacidad |

---

## 1. Resumen

El Owner quiere leer y mandar correo con una dirección `@wapsell.com` **desde Wapsell**, sin depender de una cuenta de Gmail a la que hoy no puede entrar.

Hoy Wapsell **solo envía** correo (invitaciones, recuperación de contraseña, avisos) a través de Resend, con SendGrid y Amazon SES como respaldo. **No recibe** correo: no hay ningún punto de entrada, ni bandeja, ni tablas para mensajes entrantes. El dominio `wapsell.com` tampoco tiene buzones: el MX apunta al **reenvío gratuito de Namecheap**, que solo redirige lo que llega a otra dirección.

Decisión (D-MAIL-01 A y D-MAIL-02 A, aprobadas por el Owner el 2026-12-29): **recibir con Resend**, que ya es el proveedor de envío y ya tiene el dominio verificado, en un **subdominio nuevo** para no tocar el reenvío de `admin@wapsell.com`, guardar los mensajes en Wapsell y mostrarlos en una bandeja nueva de Plataforma, protegida con el mismo guard y la misma MFA que el resto de la plataforma. **No** se recomienda montar un servidor de correo propio en el Hetzner de producción (§6).

## 2. AS-IS verificado

### 2.1 Código

| # | Hecho | Evidencia | Clase |
|---|---|---|---|
| A1 | El correo es **solo de salida**: `EmailService.send()` prueba Resend → SendGrid → SES hasta que uno envía | `apps/api/src/email/email.service.ts:40-65`; orden en `:33` | EXISTENTE |
| A2 | La interfaz de proveedor no tiene recepción: `send`, `getBounceEvents`, `getComplaintEvents` | `apps/api/src/email/providers/email-provider.interface.ts:36-42` | EXISTENTE |
| A3 | Resend se activa con `RESEND_API_KEY` y `RESEND_FROM_EMAIL`; sin ellas el envío se desactiva y la API arranca igual | `apps/api/src/email/providers/resend.provider.ts:24-26`; `docker-compose.prod.yml:53-62`; `.env.prod.example:52-60` | EXISTENTE |
| A4 | `EmailTemplate`, `EmailLog` y `EmailPreference` son **por negocio** (`businessId` obligatorio, FK a `Empresa`) | `apps/api/prisma/schema.prisma:2658-2725` | EXISTENTE |
| A5 | `handleProviderWebhook()` existe pero **nadie lo llama**: el comentario cita `email-webhook.controller.ts`, que no está en el repo | `email.service.ts:293`; `grep` sin otros usos | EXISTENTE (código muerto) |
| A6 | La API no guarda el cuerpo crudo de los pedidos (`NestFactory.create(AppModule)` sin `rawBody: true`). Mercado Pago no lo necesita porque firma con el id | `apps/api/src/main.ts:11`; `apps/api/src/payments/mercadopago/mercadopago-account.controller.ts:114-122` | EXISTENTE |
| A7 | Acceso a Plataforma: lista `PLATFORM_ADMIN_EMAILS` + sesión con MFA; sin lista no entra nadie | `apps/api/src/platform-admin/platform-admin.guard.ts:15-39` | EXISTENTE |
| A8 | El ejemplo de entorno pone `PLATFORM_ADMIN_EMAILS="admin@wapsell.com"`. El valor real de producción no está en el repo | `apps/api/.env.example:12` | EXISTENTE (valor de prod: PENDIENTE verificar) |
| A9 | La recuperación de contraseña de Wapsell manda el enlace **por correo** a la dirección del usuario | `apps/api/src/auth/password-reset.service.ts:98`, `:157` | EXISTENTE |
| A10 | Ya hay tablas de plataforma **sin** `businessId` (precedente): `Dev*`, `CatalogoBase`, `DesignTokenVersion` | `schema.prisma` | EXISTENTE |
| A11 | Los archivos subidos se guardan en el disco local del servidor (fotos de perfil) | `apps/api/src/profile-photo/profile-photo.service.ts:55` | EXISTENTE |
| A12 | Plataforma tiene 28 rutas en `apps/wapsell-remix/app/routes/_platform.$lang.platform-admin.*`; ninguna de correo | listado de `routes/` | EXISTENTE |
| A13 | El chat de Wapsell (`Conversation`, `Message`) es por negocio (`businessId`): no sirve como bandeja de la plataforma sin romper el aislamiento | `schema.prisma:347` | EXISTENTE |
| A14 | El compose de producción vive en el servidor (`/opt/wapsell/docker-compose.wapsell.core.yml`), no en el repo | `scripts/deploy-docker.sh:5`, `:31` | EXISTENTE |

### 2.2 DNS público de `wapsell.com` (2026-12-29)

| Registro | Valor | Qué significa | Clase |
|---|---|---|---|
| NS | `dns1/dns2.registrar-servers.com` | El DNS lo sirve **Namecheap** | EXISTENTE |
| MX raíz | `eforward1..5.registrar-servers.com` (prioridades 10, 15, 20) | **Reenvío gratuito de Namecheap**: lo que llega a `@wapsell.com` se reenvía a otra dirección; no hay buzón ni envío | EXISTENTE |
| SPF raíz | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | Solo autoriza al reenvío de Namecheap | EXISTENTE |
| TXT raíz | dos `resend-domain-verification=…` | El dominio está verificado en Resend (dos veces: ¿dos cuentas o dos altas?) | EXISTENTE (motivo PENDIENTE) |
| DKIM | `resend._domainkey.wapsell.com` con clave pública | Firma de Resend publicada | EXISTENTE |
| `send.wapsell.com` | CNAME a `send.forge.rmta.net` (MX `feedback.forge.rmta.net`) | Subdominio de retorno del envío. El destino no es un host de Resend que yo pueda confirmar en su documentación | EXISTENTE (a quién pertenece: PENDIENTE verificar en el panel de Resend) |
| DMARC | `v=DMARC1; p=none;` | Solo monitoreo, sin política | EXISTENTE |
| Google | No hay MX de Google ni registro de verificación de Google en la raíz | La cuenta `admin@wapsell.com` de Google **no recibe** correo por el dominio: lo que le llega a esa dirección pasa por el reenvío de Namecheap | EXISTENTE |

Consecuencia: **cambiar el MX de la raíz** apaga el reenvío de Namecheap y cambia adónde llega todo lo que se manda a `admin@wapsell.com`, incluidos códigos de recuperación de Google o de Wapsell. Namecheap documenta que el reenvío gratuito no puede convivir con otro servicio de correo en el mismo dominio ([Namecheap](https://www.namecheap.com/support/knowledgebase/article.aspx/308/2214/how-to-set-up-free-email-forwarding)). Un **subdominio** sí convive: hoy `send.wapsell.com` ya tiene registros propios mientras la raíz usa el reenvío.

## 3. Qué pide el Owner, en requisitos

| ID | Requisito | Clase |
|---|---|---|
| RQ-MAIL-01 | Recibir correo en una o más direcciones del dominio de Wapsell | PROPUESTO |
| RQ-MAIL-02 | Leerlo dentro de Wapsell, en Plataforma | PROPUESTO |
| RQ-MAIL-03 | Responder y redactar desde esa dirección | PROPUESTO |
| RQ-MAIL-04 | Solo el dueño de la plataforma; nunca un negocio | PROPUESTO |
| RQ-MAIL-05 | No depender de entrar a la cuenta de Gmail `admin@wapsell.com` | PROPUESTO |

Fuera de alcance: correo para negocios; calendario y contactos; cliente IMAP para Outlook o el celular (solo con la opción B de D-MAIL-01); recuperar el acceso a la cuenta de Gmail.

## 4. Opciones comparadas

| | A. Recibir con Resend (sugerida) | B. Buzón en un proveedor + Wapsell lo lee por IMAP/SMTP | C. Servidor propio en Hetzner (Postfix + Dovecot o similar) |
|---|---|---|---|
| Cómo funciona | MX del (sub)dominio a Resend. Resend avisa por webhook; Wapsell baja el cuerpo y los adjuntos por su API y los guarda. Las respuestas salen por el `ResendProvider` actual | El proveedor (Migadu, Zoho de pago, Google Workspace…) es el buzón real; Wapsell guarda credenciales y sincroniza por IMAP, envía por SMTP | El servidor de producción recibe en el puerto 25, guarda en disco y Wapsell lee de ahí |
| Reusa lo que hay | Sí: proveedor, dominio verificado y DKIM ya existen (A3, §2.2) | No: proveedor nuevo y un cliente IMAP nuevo | No |
| Trabajo de infraestructura | Un registro MX y un webhook | DNS del proveedor + credenciales | Puerto 25 abierto, rDNS, SPF/DKIM/DMARC, antispam, TLS, backups, parches |
| Restricciones verificadas | El webhook trae **solo metadatos**; cuerpo, encabezados y adjuntos se piden aparte ([Resend](https://resend.com/docs/webhooks/emails/received.md)). Cada correo recibido **cuenta en la cuota** de envío: Free 3.000/mes y 100/día; Pro desde USD 20 por 50.000 ([Resend](https://resend.com/pricing.md)). El webhook se valida con firma Svix sobre el **cuerpo crudo** ([Resend](https://resend.com/docs/webhooks/verify-webhooks-requests)) | Zoho Forever Free **no incluye** IMAP/POP; Lite desde USD 1/usuario/mes ([Zoho](https://www.zoho.com/mail/images/mail-pricing-usd.pdf)). Migadu Micro USD 19/año, 200 entrantes y 20 salientes por día ([Migadu](https://migadu.com/pricing/)) | Hetzner bloquea la **salida** por 25 y 465 en todos los cloud servers; se pide desbloqueo después de un mes y una factura pagada, caso por caso; el 587 está abierto ([Hetzner](https://docs.hetzner.com/cloud/servers/faq)). El rDNS se configura en la consola y tiene que coincidir ida y vuelta ([Hetzner](https://docs.hetzner.com/cloud/servers/cloud-server-rdns)). Se puede enviar por Resend como relay SMTP en 587 ([Resend](https://resend.com/docs/send-with-smtp.md)) |
| Riesgo principal | Cuota compartida con el transaccional; dependencia de un proveedor | Dos lugares donde vive el correo; credenciales de un buzón guardadas en Wapsell | Un servidor de correo expuesto en la **misma máquina que producción**; reputación de IP; mantenimiento permanente |
| Se lee desde el celular u Outlook | No (solo Wapsell) | Sí (el proveedor) | Sí, si se agrega IMAP |

Por qué A: cumple los cinco requisitos con lo que ya existe, no abre puertos en producción y deja todo el correo de la plataforma bajo el guard y la MFA de Plataforma. B conviene si el Owner quiere también leer desde el celular o Outlook. C es la que más se parece a «servidor propio», pero es la de más riesgo y la que más trabajo continuo pide.

## 5. TO-BE con la opción A (PROPUESTO)

### 5.1 Flujo

```mermaid
sequenceDiagram
  autonumber
  participant Ext as Remitente
  participant R as Resend (recepción)
  participant API as API Wapsell (correo-plataforma)
  participant DB as PostgreSQL
  participant W as Tarea en segundo plano
  participant UI as Plataforma · Correo
  Ext->>R: Correo a fede@business.wapsell.com
  R->>API: POST /platform-mail/webhook (email.received, solo metadatos)
  API->>API: Verifica firma Svix con el cuerpo crudo
  API->>DB: Guarda aviso (idempotente por email_id), estado RECIBIDO
  API-->>R: 200
  W->>R: GET correo recibido + adjuntos
  W->>DB: Guarda cuerpo, encabezados, hilo y pasa a LISTO
  UI->>API: GET /platform-mail/mensajes (PlatformAdminGuard + MFA)
  API-->>UI: Bandeja
  UI->>API: POST /platform-mail/mensajes/:id/responder
  API->>R: Envío con In-Reply-To y References
  API->>DB: Guarda el saliente en el mismo hilo
```

Alineación: guardar el aviso, responder enseguida y procesarlo una vez con reintentos es lo que aprobó **D-INT-04 A** (SPEC-INT-001 §37.2). La tarea en segundo plano va al worker común de **D-INT-03 A** cuando exista.

### 5.2 Datos (PROPUESTO; tablas de plataforma, sin `businessId`, precedente A10)

```mermaid
erDiagram
  User ||--o{ CorreoPlataformaBuzon : "es dueño"
  CorreoPlataformaBuzon ||--o{ CorreoPlataformaMensaje : "contiene"
  CorreoPlataformaMensaje ||--o{ CorreoPlataformaAdjunto : "trae"
  CorreoPlataformaBuzon {
    uuid id PK
    string direccion UK "fede@sub.wapsell.com"
    uuid usuarioId FK "User de la plataforma"
    boolean activo
    datetime createdAt
  }
  CorreoPlataformaMensaje {
    uuid id PK
    uuid buzonId FK
    enum sentido "ENTRANTE | SALIENTE"
    string proveedorEmailId UK "email_id de Resend"
    string messageIdHeader
    string inReplyTo
    string hiloId "agrupa por References"
    string de
    json para
    json cc
    string asunto
    text texto
    text html "se sanitiza al mostrar"
    enum estado "RECIBIDO | LISTO | ERROR"
    int intentos
    datetime recibidoEn
    datetime leidoEn
    datetime archivadoEn
  }
  CorreoPlataformaAdjunto {
    uuid id PK
    uuid mensajeId FK
    string nombre
    string tipo
    int tamano
    string ruta "disco del servidor (D-MAIL-05 A)"
    string sha256
  }
```

### 5.3 API (PROPUESTO)

| Método | Ruta | Guard | Para qué |
|---|---|---|---|
| POST | `/platform-mail/webhook` | Firma Svix (sin sesión) | Recibir el aviso de Resend |
| GET | `/platform-mail/mensajes?buzon=&estado=&q=` | `PlatformAdminGuard` (MFA) | Bandeja |
| GET | `/platform-mail/mensajes/:id` | ídem | Ver un mensaje y su hilo |
| GET | `/platform-mail/adjuntos/:id` | ídem | Descargar con tipo guardado y `nosniff` (como `send-chat-file.ts`) |
| POST | `/platform-mail/mensajes/:id/responder` | ídem | Responder en el hilo |
| POST | `/platform-mail/mensajes` | ídem | Redactar uno nuevo |
| PATCH | `/platform-mail/mensajes/:id` | ídem | Marcar leído, archivar |

Cambios técnicos que esto implica (todos PROPUESTOS, cada uno en su PR):

- `rawBody: true` en `main.ts` (A6) para validar la firma.
- `RESEND_INBOUND_WEBHOOK_SECRET` como variable nueva, sin `:?` para que su falta no tumbe la API (mismo criterio que A3).
- El envío de respuestas reutiliza `ResendProvider` agregando `headers` (`In-Reply-To`, `References`) y `from` por buzón a `SendEmailOptions` (A2). No pasa por la cascada SendGrid/SES: esos proveedores no tienen el subdominio verificado.
- El HTML entrante **nunca** se muestra tal cual: se sanitiza y las imágenes remotas se bloquean hasta que el Owner las pida.

### 5.4 Vistas (PROPUESTO)

| ID | Vista | Qué muestra | Acciones |
|---|---|---|---|
| MAIL-V01 | Plataforma · Correo (bandeja) | Lista por hilo: remitente, asunto, fecha, no leído, adjuntos | Buscar, filtrar, archivar |
| MAIL-V02 | Hilo | Mensajes del hilo, adjuntos | Responder, reenviar, archivar |
| MAIL-V03 | Redactar | Para, CC, asunto, cuerpo, adjuntos | Enviar, descartar |

Va como una entrada más del menú de Plataforma, con el layout del skill `panel-layout`. Estados de carga, vacío («Todavía no llegó ningún correo») y error («No pudimos traer este correo; se reintenta solo»).

### 5.5 Reglas de negocio

| ID | Regla | Clase |
|---|---|---|
| BR-MAIL-001 | Solo entra a Correo quien pasa `PlatformAdminGuard` con MFA | PROPUESTO |
| BR-MAIL-002 | Un aviso sin firma válida se rechaza con 401 y no se guarda | PROPUESTO |
| BR-MAIL-003 | Un mismo `email_id` se procesa una sola vez | PROPUESTO |
| BR-MAIL-004 | Lo que llega a una dirección sin buzón activo se descarta y solo se registran remitente, destinatario y fecha (D-MAIL-03 A) | PROPUESTO |
| BR-MAIL-005 | Ningún dato de correo de plataforma se mezcla con tablas de negocio (`EmailLog` y compañía siguen siendo solo de negocios) | PROPUESTO |
| BR-MAIL-006 | Leer, responder, archivar y borrar quedan en la auditoría de plataforma | PROPUESTO |

### 5.6 Process Intelligence

Eventos candidatos: `PlatformMailReceived`, `PlatformMailFetched`, `PlatformMailFetchFailed`, `PlatformMailRead`, `PlatformMailReplied`, `PlatformMailArchived`. Solo metadatos (nunca cuerpo ni direcciones completas) hacia PI. Análisis útil: tiempo de primera respuesta y correos sin responder.

## 6. Por qué no servidor propio en el Hetzner de producción

1. Hetzner bloquea la salida por 25 y 465 hasta que aprueba un pedido, caso por caso (fuente en §4). Sin eso, solo se puede enviar a través de un relay (Resend en 587), con lo que el envío igual depende de Resend.
2. La recepción expone el puerto 25 en la misma máquina que corre la API, la base y el panel (A14). Un error de configuración de correo pasa a ser un problema de producción.
3. Reputación de IP, rDNS, antispam, TLS, backups de buzones y parches quedan a cargo del Owner, para un solo buzón.

Si el Owner igual quiere un servidor propio (opción C de D-MAIL-01), la sugerencia es **otra máquina** chica, no la de producción.

## 7. Plan por PRs (después de aprobar)

| PR | Contenido | Requiere |
|---|---|---|
| 1 (#776) | Recepción: schema y migración (EXPAND) de las tres tablas y del registro de descartes; `rawBody`; webhook con firma Svix; guardado idempotente; tarea que baja cuerpo y adjuntos con reintentos | Decisiones aprobadas |
| 2 (#777) | Bandeja: API de lectura (guard + MFA), vistas MAIL-V01/V02, marcar leído y archivar, auditoría de plataforma | PR 1 |
| 3 (#778) | Responder y redactar (MAIL-V03), `headers` y `from` en `SendEmailOptions` | PR 2 |

Los eventos de Process Intelligence (§5.6) quedan para cuando exista el outbox de D2; mientras tanto, solo auditoría. Los tres PRs están en borrador y ninguno está mergeado: nada de esto está en producción.

Configuración nueva (todas opcionales; sin ellas la función queda apagada): `PLATFORM_MAIL_DOMAIN` (dominios que reciben, separados por coma: `business.wapsell.com,wapsell.com`), `RESEND_INBOUND_WEBHOOK_SECRET` (firma del webhook) y `PLATFORM_MAIL_STORAGE_DIR` (carpeta de adjuntos).
| Fuera del repo (Owner) | Alta de recepción en Resend; registro MX del subdominio en Namecheap; secreto del webhook en el servidor | D-MAIL-02; lo hace el Owner o se pide su sí explícito |

Recordatorio: mergear a `main` despliega solo en Hetzner con migraciones.

### 7.1 Subdominio elegido: `business.wapsell.com` (DNS público 2026-12-29)

| Registro | Hoy | Para recibir |
|---|---|---|
| A | `89.167.96.239` (el servidor de Hetzner) | Se queda como está: un MX convive con un A |
| CNAME | No tiene | Bien: un CNAME no podría convivir con el MX |
| MX | No tiene | Agregar el que indique Resend al activar la recepción |

Los buzones quedan como `<usuario>@business.wapsell.com`. Para enviar, Resend tiene que tener verificado `business.wapsell.com` (sus registros de envío), además de `wapsell.com`.

### 7.2 También la raíz: `wapsell.com` (Owner 2026-12-29)

El Owner pasó «Mail Settings» de `wapsell.com` a «Custom MX» en Namecheap. Con eso se apagó el reenvío gratuito y la raíz quedó **sin MX** (DNS público, 2026-12-29): lo que se manda a `admin@wapsell.com` hoy no llega a ningún lado. El Owner aprobó recibirlo en Wapsell.

| Tema | Qué pasa | Clase |
|---|---|---|
| Configuración | `PLATFORM_MAIL_DOMAIN=business.wapsell.com,wapsell.com`: el primero es el que se ofrece por defecto | PROPUESTO |
| Alta de buzón | Plataforma · Correo deja elegir el dominio; la API rechaza uno fuera de la lista (400) | PROPUESTO |
| Recepción | El webhook ya busca la dirección completa entre los buzones activos, sin mirar el dominio (`platform-mail-ingest.service.ts`): no cambia | EXISTENTE |
| Envío transaccional desde `wapsell.com` | No choca. Resend permite activar la recepción en un dominio que ya envía, sin volver a verificarlo ([Resend](https://www.resend.com/docs/dashboard/receiving/custom-domains.md)). El retorno de rebotes vive en `send.wapsell.com` (§2.2), que no se toca. **No** hay que apagar «Enable Sending» en `wapsell.com`: lo usan las invitaciones y la recuperación de contraseña | EXISTENTE |
| Respuestas a la dirección transaccional | Si alguien responde a la dirección de `RESEND_FROM_EMAIL` (p. ej. `noreply@wapsell.com`) y no hay buzón con esa dirección, se descarta y solo queda remitente, destinatario y fecha (D-MAIL-03 A). Cada correo recibido cuenta en la cuota de Resend (R-MAIL-01) | EXISTENTE |
| MX | El de Resend tiene que ser el de menor prioridad del dominio; no hay otro MX en la raíz | PENDIENTE (Owner) |
| SPF de la raíz | Todavía puede nombrar al reenvío de Namecheap (`include:spf.efwd.registrar-servers.com`); ya no hace falta, pero no afecta a Resend | PENDIENTE verificar |

## 8. Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-MAIL-01 | La cuota de Resend la comparten correo recibido e invitaciones/recuperación: un pico de spam puede frenar los correos de negocio | D-MAIL-06; alerta al 80 % |
| R-MAIL-02 | Si se toca el MX de la raíz, se corta el reenvío de `admin@wapsell.com` | D-MAIL-02 sugiere subdominio |
| R-MAIL-03 | HTML malicioso en un correo entrante | Sanitizar, bloquear imágenes remotas, adjuntos con `nosniff` |
| R-MAIL-04 | Dos verificaciones de Resend en la raíz: no está claro qué cuenta es la de producción | Confirmar en el panel de Resend antes del PR 1 |
| R-MAIL-05 | Si `PLATFORM_ADMIN_EMAILS` en producción es `admin@wapsell.com` (como el ejemplo, A8), el acceso a Plataforma y su recuperación de contraseña dependen de una dirección que hoy solo reenvía | Verificar el valor real; D-MAIL-08 A ahora, B después del PR 3 |
| R-MAIL-06 | Sin backup de los mensajes, perderlos es perder el correo | Entran en el backup de PostgreSQL que ya existe (`.github/workflows/backup.yml`); adjuntos según D-MAIL-05 |

## 9. Decisiones (APROBADAS por el Owner 2026-12-29 con la opción sugerida)

| ID | Pregunta | A | B | C | Sugerida y estado |
|---|---|---|---|---|---|
| D-MAIL-01 | ¿Cómo se arma el buzón? | Recibir con Resend, bandeja en Plataforma | Buzón en un proveedor (Migadu, Zoho Lite, Workspace) y Wapsell lo lee por IMAP/SMTP | Servidor propio (en otra máquina, no la de producción) | **A** — **APROBADA 2026-12-29** |
| D-MAIL-02 | ¿Qué dominio recibe? | Un subdominio (el Owner eligió `business.wapsell.com` el 2026-12-29); la raíz sigue con el reenvío de Namecheap | La raíz `wapsell.com`, reemplazando el reenvío (cambia adónde llega `admin@`) | La raíz, pero recién después de resolver el acceso a `admin@wapsell.com` (D-MAIL-08) | **A** para empezar; pasar a C cuando todo funcione — **APROBADA 2026-12-29**. **A + C** desde el 2026-12-29: el Owner apagó el reenvío de Namecheap y recibe en los dos (§7.2) |
| D-MAIL-03 | ¿Qué pasa con lo que llega a una dirección sin buzón? | Se descarta y se registra solo remitente, destinatario y fecha | Se guarda en «Sin destinatario» | Todo entra a la bandeja del Owner | **A** — **APROBADA 2026-12-29** |
| D-MAIL-04 | ¿Desde qué remitente salen las respuestas? | La misma dirección del buzón, por Resend | Otro subdominio solo para correo personal, separado del transaccional | Respuestas por el proveedor de B | **A** — **APROBADA 2026-12-29** |
| D-MAIL-05 | ¿Dónde se guardan cuerpo y adjuntos? | Cuerpo en PostgreSQL; adjuntos en el disco del servidor como las fotos de perfil (A11) | Solo metadatos; el cuerpo se pide a Resend cada vez (depende de cuánto lo guarde Resend, sin verificar) | Todo en almacenamiento de objetos (S3 o compatible) | **A** — **APROBADA 2026-12-29** |
| D-MAIL-06 | ¿Plan de Resend? | Seguir en el plan actual y alertar al 80 % de la cuota | Pasar a Pro (USD 20/mes por 50.000) desde el principio | Cuenta de Resend separada solo para el buzón | **A**, revisando el volumen al mes — **APROBADA 2026-12-29** |
| D-MAIL-07 | ¿Quién ve qué buzón? | Cada buzón tiene un dueño; solo él lo ve | Todos los de `PLATFORM_ADMIN_EMAILS` ven todos los buzones | Dueño más delegados elegidos | **A** — **APROBADA 2026-12-29** |
| D-MAIL-08 | ¿Con qué dirección entra el Owner a Plataforma? | Mantener la actual y verificar adónde reenvía Namecheap `admin@` | Cambiar `PLATFORM_ADMIN_EMAILS` a la dirección nueva del buzón cuando funcione | Usar una dirección personal fuera del dominio | **A** ahora, **B** después del PR 3 — **APROBADA 2026-12-29** |

## 10. Pregunta abierta (no es decisión de diseño)

El Owner dice que no puede entrar a la cuenta de Gmail `admin@wapsell.com`. Su captura del 2026-12-29 muestra la página de Google «Add Gmail to your Google Account» (`accounts.google.com/b/3/AddMailService`): la cuenta es una cuenta de Google **sin Gmail**, creada con `admin@wapsell.com`, y Google ofrece crear una dirección `@gmail.com` nueva y dejar `admin@wapsell.com` como dirección secundaria. Coincide con el DNS (§2.2): el dominio no tiene correo de Google y lo que llega a `admin@wapsell.com` lo reenvía Namecheap. Este documento no intenta recuperar ni modificar esa cuenta.

## 11. Redactar como en un cliente de correo (v0.4, Owner 2026-12-29)

Pedido del Owner: «quiero mejores cuerpos, y agregar fuentes, firma, programación de envío, y algunas features de Outlook sencillas solo para correo». Eligió **Tiptap** como editor y estas funciones: enviados, recibidos, correo con plantilla, automatizaciones (envíos masivos), borradores, reenviar, CCO, adjuntar al enviar, deshacer envío y citar.

### 11.1 Fases

| Fase | Qué trae | Estado |
|---|---|---|
| 1 | Editor con formato (negrita, cursiva, subrayado, tachado, color, listas, cita, enlaces, alineación), tipografías que tienen todos los clientes de correo, tamaños; firma por buzón; CCO; citar el original al responder; carpetas Recibidos, Enviados y Archivados | **Implementada en este PR** |
| 2 | Borradores, deshacer envío (unos segundos de espera antes de salir) y envío programado, con un barrido como el de los mensajes programados (`scheduled-messages.sender.ts`) | **Implementada** (v0.5, §11.4) |
| 3 | Adjuntar al enviar y reenviar (con los adjuntos del original) | **Implementada** (v0.6, §11.5) |
| 4 | Plantillas | **Implementada** (v0.7, §11.6) |
| 5a | Envíos masivos: listas, campañas, baja de un clic | **Implementada** (v0.8, §11.7) |
| 5b | Automatizaciones: bienvenida al entrar, campaña que se repite, serie de correos | **Implementada** (v0.9, §11.8) |
| 6 | Gestión de la bandeja: Papelera, etiquetas y filtros (D-MAIL-16..18) | **Implementada** (v0.10, §11.9) |
| 7 | Aperturas y clics de las campañas (D-MAIL-19) | **Implementada** (v0.11, §11.10) |

### 11.2 Fase 1: reglas (EXISTENTE desde este PR)

| ID | Regla |
|---|---|
| BR-MAIL-010 | El cuerpo que llega del navegador se vuelve a escribir desde una lista cerrada (`platform-mail.html.ts`): solo `p, div, h1–h3, blockquote, ul, ol, li, hr, br, strong, b, em, i, u, s, span, a`; estilos solo `font-family`, `font-size`, `color`, `background-color` y `text-align` con valores acotados; enlaces solo `http`, `https` y `mailto`, siempre con `target="_blank" rel="noopener noreferrer"`. Scripts, formularios, marcos, imágenes, SVG, comentarios y atributos de evento se descartan. Es lo que sale y lo que se guarda |
| BR-MAIL-011 | La versión de texto del correo se deriva del HTML limpio. Límites: 200 000 caracteres de HTML y 50 000 de texto; 20 destinatarios contando Para, CC y CCO |
| BR-MAIL-012 | La firma es HTML limpio con la misma lista, guardada en el buzón (`CorreoPlataformaBuzon.firma`). Solo el dueño del buzón la cambia; el cambio se audita como `PLATFORM_MAIL_SIGNATURE_UPDATE` (solo ids) |
| BR-MAIL-013 | CCO se manda a Resend como `bcc` y se guarda en `CorreoPlataformaMensaje.cco`; solo el dueño del buzón lo ve |
| BR-MAIL-014 | Al responder, el original va citado debajo como **texto** escapado (nunca su HTML), con «El <fecha>, <remitente> escribió:». Se puede borrar como cualquier texto |
| BR-MAIL-015 | Recibidos son los correos entrantes no archivados; Enviados, los salientes no archivados; Archivados, todos los archivados. En Enviados la lista muestra a quién se mandó |

Datos: migración EXPAND `20270104010000_correo_firma_cco` (dos columnas nuevas que aceptan nulo, en tablas de plataforma sin `businessId` ni RLS). Rollback: borrar las dos columnas.

Dependencias nuevas: en la web `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-text-style`, `@tiptap/extension-text-align` (3.35.3, licencia MIT); en la API `htmlparser2` 12.0.0 y `domhandler` 6.0.1 (MIT). Se descartó `sanitize-html`: la 2.17 tiene avisos de seguridad conocidos y la 2.19 no carga en las pruebas de la API.

### 11.4 Fase 2: borradores, deshacer y programar (EXISTENTE desde v0.5)

Todo ocurre en el servidor: funciona aunque se cierre la pestaña.

| ID | Regla |
|---|---|
| BR-MAIL-016 | Un correo saliente pasa por estos estados: `BORRADOR` (guardado, puede estar incompleto), `PROGRAMADO` (espera `programadoPara`), `ENVIANDO` (el barrido lo tomó) y `LISTO` (salió). Recibidos, Enviados, Archivados y el hilo muestran solo `RECIBIDO`, `LISTO` y `ERROR` |
| BR-MAIL-017 | «Enviar» no manda en el momento: deja el correo `PROGRAMADO` para dentro de 10 segundos (`UNDO_SECONDS`). Mientras tanto «Deshacer» lo devuelve a `BORRADOR`. El barrido corre cada 5 segundos, así que sale entre 10 y 15 segundos después |
| BR-MAIL-018 | Programar: entre 1 minuto y 1 año adelante. La hora se elige con el reloj del navegador y se guarda como instante UTC |
| BR-MAIL-019 | El barrido toma cada correo antes de mandarlo (`PROGRAMADO` → `ENVIANDO`, con una actualización condicional), así dos barridos no lo mandan dos veces y deshacer después de ese momento responde «ya salió» (409). Si Resend no lo acepta, o el buzón fue desactivado, vuelve a `BORRADOR` con el motivo. Si quedó `ENVIANDO` más de 10 minutos (se cortó el proceso), vuelve a `BORRADOR` avisando que puede haber llegado |
| BR-MAIL-020 | Cambiar un borrador o un programado primero lo saca de la programación, así no puede salir a medio cambiar. Solo se borran borradores; lo que salió queda. Un borrador de respuesta conserva su hilo y sus encabezados |
| BR-MAIL-021 | Auditoría (solo ids): `PLATFORM_MAIL_DRAFT_SAVE`, `PLATFORM_MAIL_SCHEDULE`, `PLATFORM_MAIL_SEND_CANCEL`, `PLATFORM_MAIL_DRAFT_DELETE`, y `PLATFORM_MAIL_SEND` cuando sale de verdad |

API nueva: `GET`/`PUT`/`DELETE /platform-admin/correo/borradores/:id`, `POST /platform-admin/correo/mensajes/:id/deshacer`, y `modo` (`enviar`, `borrador`, `programar`) y `enviarEn` en redactar y responder. Carpetas `borradores` y `programados`.

Datos: migración EXPAND `20270104020000_correo_borradores_programados` (tres valores del enum, la columna `programadoPara`, que acepta nulo, y un índice `(estado, programadoPara)`). Rollback: borrar el índice y la columna; los valores del enum quedan sin usar.

### 11.5 Fase 3: adjuntar al enviar y reenviar (EXISTENTE desde v0.6)

| ID | Regla |
|---|---|
| BR-MAIL-022 | Un correo saliente lleva hasta 10 archivos, de hasta 10 MB cada uno y 20 MB entre todos (Resend acepta 40 MB ya codificados). No se adjuntan programas ni scripts (`exe`, `bat`, `js`, `ps1`, `sh` y parecidos) ni archivos vacíos |
| BR-MAIL-023 | Los archivos se guardan como los recibidos (D-MAIL-05 A): en la carpeta de correo, `<id del correo>/<id del adjunto>`, con SHA-256. Sin carpeta configurada, adjuntar responde 503. El nombre se toma como lo escribió la persona, sin carpetas ni caracteres de control |
| BR-MAIL-024 | Solo se cambian los archivos de un `BORRADOR` propio. La pantalla primero guarda el correo como borrador, después quita y agrega archivos, y recién entonces lo manda o lo programa (`POST borradores/:id/enviar`), así nunca sale a medio adjuntar. Si un archivo falla, el correo queda en Borradores y la pantalla lo dice |
| BR-MAIL-025 | Al salir, el barrido lee los archivos guardados y los manda con el correo. Si falta alguno, no sale: vuelve a Borradores con el motivo |
| BR-MAIL-026 | Reenviar crea un borrador nuevo (hilo nuevo, sin destinatario) desde el mismo buzón: «RV: asunto», la firma, un bloque con De, Fecha (hora de Argentina), Asunto, Para y CC, y el correo original. Copia los archivos guardados que no son imágenes del cuerpo, mientras entren en los límites; los que no entran se cuentan y la pantalla lo avisa |
| BR-MAIL-027 | Borrar un borrador borra sus archivos. Lo que salió conserva los suyos |
| BR-MAIL-028 | Auditoría (solo ids): `PLATFORM_MAIL_ATTACH`, `PLATFORM_MAIL_DETACH`, `PLATFORM_MAIL_FORWARD` |

API nueva: `POST /platform-admin/correo/borradores/:id/adjuntos` (multipart, campo `adjuntos`), `DELETE /platform-admin/correo/borradores/:id/adjuntos/:adjuntoId`, `POST /platform-admin/correo/borradores/:id/enviar` `{ modo, enviarEn? }`, `POST /platform-admin/correo/mensajes/:id/reenviar`. `GET borradores/:id` suma `adjuntos`.

Sin migración: usa `CorreoPlataformaAdjunto` tal como está. Infraestructura: `infra/nginx/platform.wapsell.com.conf` pasa `client_max_body_size` de 10m a 25m; hay que copiarlo al servidor y recargar nginx.

### 11.6 Fase 4: plantillas (EXISTENTE desde v0.7)

| ID | Regla |
|---|---|
| BR-MAIL-029 | Una plantilla tiene nombre, asunto (opcional) y cuerpo con formato. Es de un solo administrador: solo su dueño la ve, la cambia o la borra (como los buzones, D-MAIL-07 A); la de otro se lee como inexistente |
| BR-MAIL-030 | El cuerpo se limpia igual que el de un correo (mismo sanitizador, mismo máximo). El nombre no se repite entre las plantillas de un administrador (409). Hasta 100 plantillas por administrador |
| BR-MAIL-031 | Al redactar un correo nuevo, «Usar plantilla» abre el editor con su asunto y su cuerpo, y la firma del buzón abajo. Reemplaza lo escrito: se elige al empezar. Después es un correo como cualquier otro; cambiar la plantilla no cambia los correos ya escritos |
| BR-MAIL-032 | Sin variables (como «nombre del cliente»): la única, `{{nombre}}`, existe en las campañas (BR-MAIL-037) |
| BR-MAIL-033 | Auditoría (solo ids): `PLATFORM_MAIL_TEMPLATE_CREATE`, `PLATFORM_MAIL_TEMPLATE_UPDATE`, `PLATFORM_MAIL_TEMPLATE_DELETE` |

API nueva: `GET`/`POST /platform-admin/correo/plantillas`, `GET`/`PUT`/`DELETE /platform-admin/correo/plantillas/:id`, con la misma puerta que el correo (`PlatformAdminGuard` + `PLATFORM_MAIL`). Pantalla: Plataforma · Correo · Plantillas.

Datos: migración EXPAND `20270104030000_correo_plantillas` (tabla `CorreoPlataformaPlantilla`, única por `(usuarioId, nombre)`). Sin `businessId` ni RLS, como el resto del correo: `db-roles/grants.sql` se la quita a `wapsell_app`. Rollback: borrar la tabla.

### 11.7 Fase 5a: listas, campañas y baja de un clic (EXISTENTE desde v0.8)

| ID | Regla |
|---|---|
| BR-MAIL-034 | Una lista es de un solo administrador (D-MAIL-07 A) y tiene solo gente que aceptó recibir novedades de Wapsell, cargada a mano o con un CSV (D-MAIL-09 A, D-MAIL-12 A). Nunca datos de clientes ni de usuarios de los negocios. Hasta 5000 personas por lista; una dirección no se repite en la lista; la carga cuenta lo agregado, lo repetido y las líneas sin un correo válido |
| BR-MAIL-035 | Una campaña es un asunto y un texto (mismo sanitizador que el correo) a una lista. Sale ahora o en un día y hora (hasta un año adelante). Solo se cambia o se borra en borrador; programada, «Frenar» la vuelve a borrador; saliendo, «Frenar» la corta y lo que faltaba queda sin enviar. Una lista con campañas no se borra |
| BR-MAIL-036 | Cuando le llega la hora, la campaña toma una sola vez a la gente de la lista (sin los dados de baja); lo que cambie la lista después no la toca. Sale de a poco: hasta 5 correos cada 10 segundos y nunca más de `MASS_MAIL_DAILY_MAX` en 24 horas (300 si no se configura). Cada correo se toma antes de mandarse, para que no salga dos veces; uno que quedó a medias más de 10 minutos queda con error y no se reintenta (puede haber llegado) |
| BR-MAIL-037 | `{{nombre}}` en el asunto o el texto se cambia por el nombre de cada persona (escapado en el HTML), o por nada si no tiene |
| BR-MAIL-038 | Salen desde `MASS_MAIL_FROM`, una dirección del subdominio de envío `novedades.wapsell.com` (D-MAIL-10 A). Sin remitente, sin clave de baja o sin sitio público configurados, se arman listas y campañas pero no sale nada, y la pantalla lo dice |
| BR-MAIL-039 | Cada correo masivo termina con por qué llega y un enlace «Darme de baja», y lleva `List-Unsubscribe` y `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058) (D-MAIL-11 A). El enlace va al sitio de clientes (`MASS_MAIL_PUBLIC_URL/baja`), que no pide sesión ni certificado, y lleva la dirección y una firma HMAC-SHA256 con `MASS_MAIL_UNSUBSCRIBE_SECRET`: sirve solo para dar de baja esa dirección |
| BR-MAIL-040 | Abrir el enlace solo muestra un botón (los antivirus del correo abren enlaces solos); el botón, o el POST de un clic que mandan Gmail y otros a la misma dirección, da de baja. La baja vale para todas las listas y campañas siguientes, y saca a esa persona de lo que todavía no le salió. Darse de baja dos veces no cambia nada. Los correos de la cuenta (contraseña, invitaciones) siguen llegando |
| BR-MAIL-041 | Auditoría (solo ids): `PLATFORM_MASS_LIST_CREATE`, `PLATFORM_MASS_LIST_DELETE`, `PLATFORM_MASS_CONTACTS_ADD`, `PLATFORM_MASS_CONTACT_REMOVE`, `PLATFORM_MASS_CAMPAIGN_CREATE`, `PLATFORM_MASS_CAMPAIGN_UPDATE`, `PLATFORM_MASS_CAMPAIGN_DELETE`, `PLATFORM_MASS_CAMPAIGN_SCHEDULE`, `PLATFORM_MASS_CAMPAIGN_CANCEL`. La baja no se audita en el negocio de nadie: queda en `CorreoMasivoBaja` |

API nueva, con la misma puerta que el correo (`PlatformAdminGuard` + `PLATFORM_MAIL`), bajo `/platform-admin/correo/masivos`: `GET estado`; `GET`/`POST listas`; `GET`/`DELETE listas/:id`; `POST listas/:id/contactos`; `DELETE listas/:id/contactos/:contactoId`; `GET`/`POST campanas`; `GET`/`PUT`/`DELETE campanas/:id`; `POST campanas/:id/enviar` (`enviarEn` opcional); `POST campanas/:id/frenar`. Pública: `POST /correo-masivo/baja` `{ e, t }` (la firma es la única llave). Pantallas: Plataforma · Correo · Envíos masivos (listas, una lista, una campaña) y `/baja` en el sitio de clientes.

Configuración (API): `MASS_MAIL_FROM`, `MASS_MAIL_UNSUBSCRIBE_SECRET` (32 caracteres o más), `MASS_MAIL_PUBLIC_URL` (sitio de clientes, no `FRONTEND_URL`, que en producción apunta al panel) y `MASS_MAIL_DAILY_MAX`. Antes de mandar, el subdominio `novedades.wapsell.com` tiene que estar verificado en Resend (registros DNS en Namecheap).

Datos: migración EXPAND `20270105020000_correo_masivo` (tablas `CorreoMasivoLista`, `CorreoMasivoContacto`, `CorreoMasivoBaja`, `CorreoMasivoCampana`, `CorreoMasivoEnvio` y dos enums). Sin `businessId` ni RLS: `db-roles/grants.sql` se las quita a `wapsell_app`. Rollback: borrar las tablas y los enums.

Riesgo: el subdominio de envío protege la reputación de `wapsell.com`, pero la cuenta de Resend es la misma (cuota y suspensión compartidas, R-MAIL-01). Por eso el tope diario y la baja obligatoria.

### 11.8 Fase 5b: bienvenida, serie y campaña que se repite (EXISTENTE desde v0.9)

| ID | Regla |
|---|---|
| BR-MAIL-042 | Cada lista tiene una serie: hasta 10 correos, cada uno con los días después de entrar a la lista en que sale (0 a 365; 0 es la bienvenida). Cada correo tiene asunto y texto, con `{{nombre}}` y el pie de baja como en las campañas |
| BR-MAIL-043 | La serie arranca pausada. Activarla pide la configuración de envíos masivos y al menos un correo, todos con asunto y texto. Le llega solo a quien entra a la lista después de activarla y después de que se agregó ese correo (D-MAIL-13 A): la gente que ya estaba no recibe nada |
| BR-MAIL-044 | Una vez por minuto se arma la cola de cada correo de la serie: personas de la lista dentro de esa ventana, que entraron hace al menos esos días, sin las dadas de baja. Cada correo de la serie sale una sola vez por dirección (`@@unique([pasoId, email])`). Salen como las campañas, de a poco y dentro del mismo tope diario |
| BR-MAIL-045 | Pausar la serie deja sin enviar lo que estaba en cola. Volver a activarla cuenta desde ese momento: no recupera a quien entró mientras estaba pausada. Cambiar un correo vale para lo que todavía no salió; sacarlo se lleva sus envíos |
| BR-MAIL-046 | Una campaña puede repetirse cada semana o cada mes (mismo día; el 31 pasa al último día del mes). Cuando empieza a salir guarda la fecha siguiente; dos días antes de esa fecha aparece un borrador nuevo, copia de la última (lista, asunto, texto y repetición), con esa fecha sugerida para programar. Nunca sale sola (D-MAIL-14 A). Frenar una campaña también corta su próxima copia |
| BR-MAIL-047 | Sin nombre, `{{nombre}}` desaparece con el espacio de antes: «Hola {{nombre}}:» queda «Hola:» |
| BR-MAIL-048 | Auditoría (solo ids): `PLATFORM_MASS_STEP_CREATE`, `PLATFORM_MASS_STEP_UPDATE`, `PLATFORM_MASS_STEP_DELETE`, `PLATFORM_MASS_SERIES_ON`, `PLATFORM_MASS_SERIES_OFF`. Los borradores que deja una campaña repetida no se auditan (los hace el sistema; quedan en la tabla) |

No hay página pública para anotarse (D-MAIL-15 A): a la lista se suma gente como en la parte 5a.

API nueva, misma puerta, bajo `/platform-admin/correo/masivos`: `GET listas/:id/serie`; `POST listas/:id/serie/activar` y `.../pausar`; `POST listas/:id/serie/pasos`; `GET`/`PUT`/`DELETE listas/:id/serie/pasos/:pasoId`. `campanas` acepta `repetir` (`NUNCA`, `SEMANAL`, `MENSUAL`). Pantallas: en cada lista, «Bienvenida y serie»; un correo de la serie; en la campaña, «Repetir».

Datos: migración EXPAND `20270106030000_correo_automatizaciones`. Columnas nuevas en `CorreoMasivoLista` (`serieActiva`, `serieActivadaEn`) y `CorreoMasivoCampana` (`repetir`, `siguienteEn`, `sugeridaPara`), enum `CorreoMasivoRepetir`, tabla `CorreoMasivoPaso`, y en `CorreoMasivoEnvio` `campanaId` pasa a opcional y se suma `pasoId` (uno de los dos). `db-roles/grants.sql` le quita `CorreoMasivoPaso` a `wapsell_app`. No pide configuración nueva. Rollback: borrar la tabla, el enum y las columnas (antes, borrar los envíos con `pasoId`).

### 11.9 Fase 6: Papelera, etiquetas y filtros (EXISTENTE desde v0.10)

| ID | Regla |
|---|---|
| BR-MAIL-049 | «Borrar» manda el hilo entero a la Papelera (sus borradores quedan donde estaban). Desde la Papelera se recupera, vuelve adonde estaba (Recibidos o Archivados). La Papelera no aparece en ninguna otra carpeta ni en la búsqueda de las otras (D-MAIL-16 A) |
| BR-MAIL-050 | Lo que lleva más de 30 días en la Papelera se borra solo para siempre, con sus adjuntos del disco; el barrido corre una vez por hora, de a 200 correos. También se puede borrar para siempre un hilo de la Papelera, o vaciarla entera, con una confirmación. Borrar para siempre no se puede deshacer; el backup de PostgreSQL ya existente sigue siendo la única copia (R-MAIL-06) |
| BR-MAIL-051 | Cada administrador tiene sus etiquetas (hasta 30, nombre de hasta 40 letras, sin repetir, y un color de una lista fija) y las usa en todos sus buzones (D-MAIL-17 A). Una etiqueta se pone al hilo entero; la bandeja se puede filtrar por etiqueta. Borrar una etiqueta la saca de los correos, sin moverlos |
| BR-MAIL-052 | Un filtro mira el remitente, el destinatario (Para y CC) o el asunto: si contiene un texto (sin importar mayúsculas), le pone una etiqueta, lo archiva, lo marca como leído o lo manda a la Papelera; puede hacer varias cosas a la vez y valer para un buzón o para todos (D-MAIL-18). Hasta 50 filtros. Se aplica al llegar, solo a lo que llega desde que se creó, una vez por copia; si varios coinciden, se suman sus acciones |
| BR-MAIL-053 | Etiquetas, filtros y Papelera son de cada administrador: los de otro se leen como inexistentes. Auditoría (solo ids): `PLATFORM_MAIL_TRASH`, `PLATFORM_MAIL_RESTORE`, `PLATFORM_MAIL_PURGE`, `PLATFORM_MAIL_TRASH_EMPTY`, `PLATFORM_MAIL_LABEL_CREATE`, `PLATFORM_MAIL_LABEL_UPDATE`, `PLATFORM_MAIL_LABEL_DELETE`, `PLATFORM_MAIL_LABEL_SET`, `PLATFORM_MAIL_FILTER_CREATE`, `PLATFORM_MAIL_FILTER_DELETE`. El borrado automático de los 30 días solo deja una línea en el log, sin direcciones |

API nueva, misma puerta (`PlatformAdminGuard` + `PLATFORM_MAIL`), bajo `/platform-admin/correo`: `GET`/`POST etiquetas`; `PUT`/`DELETE etiquetas/:id`; `PUT mensajes/:id/etiquetas` `{ etiquetas }`; `GET`/`POST filtros`; `DELETE filtros/:id`; `DELETE papelera/:id`; `POST papelera/vaciar`. `PATCH mensajes/:id` acepta `papelera`; `GET mensajes` acepta `carpeta=papelera` y `etiqueta`. Pantallas: pestaña «Papelera», etiquetas en la bandeja y en el hilo, y «Etiquetas y filtros».

Datos: migración EXPAND `20270106040000_correo_bandeja`: columna `CorreoPlataformaMensaje.eliminadoEn`, tablas `CorreoPlataformaEtiqueta`, `CorreoPlataformaMensajeEtiqueta` y `CorreoPlataformaFiltro`, enum `CorreoPlataformaFiltroCampo`. Sin `businessId` ni RLS: `db-roles/grants.sql` se las quita a `wapsell_app`. No pide configuración nueva. Rollback: borrar las tablas, el enum y la columna.

### 11.10 Fase 7: aperturas y clics de los envíos masivos (EXISTENTE desde v0.11)

| ID | Regla |
|---|---|
| BR-MAIL-054 | Resend avisa por el mismo webhook firmado del correo (BR-MAIL-002) cuando se abre un envío masivo (`email.opened`) o se toca un enlace (`email.clicked`). Se busca el envío por el id de Resend; cualquier otro id no cambia nada. Solo cuenta si el Owner activa en Resend el seguimiento de aperturas y clics del subdominio de envíos masivos y suma esos dos eventos al webhook |
| BR-MAIL-055 | De cada envío se guarda solo la primera apertura, el primer clic y cuántos clics hubo: ni IP, ni navegador, ni el enlace. Un clic cuenta también como apertura (la imagen que mide las aperturas pudo estar bloqueada) |
| BR-MAIL-056 | Cada campaña muestra «La abrieron N de M (P %) · K tocaron un enlace» sobre los que salieron, con la aclaración de que es aproximado; la lista de campañas muestra los abiertos y la serie, cuántos abrieron cada correo. El correo de una persona (bandeja, respuestas) no se mide |
| BR-MAIL-057 | La política de privacidad (`/privacidad`, §3) dice que se envían novedades con baja de un clic y que se miden aperturas y clics, sin IP, navegador ni enlace |

Datos: migración EXPAND `20270106050000_correo_aperturas`: columnas `abiertoEn`, `clicEn` y `clics` (0) en `CorreoMasivoEnvio` y un índice por `proveedorEmailId`. No pide configuración nueva en el servidor. Rollback: borrar las columnas y el índice.

### 11.3 Decisiones de la fase 5 (envíos masivos) — DECIDIDAS por el Owner el 2026-12-29

| ID | Decisión |
|---|---|
| D-MAIL-09 | **A — Listas propias.** Se manda solo a listas cargadas en Plataforma (a mano o con un CSV). No se usan datos de clientes ni de usuarios de los negocios: no cruza la separación entre negocios |
| D-MAIL-10 | **A — Subdominio aparte.** Misma cuenta de Resend, pero desde un subdominio de envío propio (por ejemplo `novedades.wapsell.com`, configurable), con envío lento y tope diario, para no dañar la reputación del dominio que manda invitaciones y recuperación de contraseña. Requiere registros DNS del subdominio en Resend |
| D-MAIL-11 | **A — Baja de un clic, para todo.** Cada correo masivo trae un enlace «Darme de baja» y los encabezados `List-Unsubscribe` y `List-Unsubscribe-Post` (RFC 8058). La baja vale para todos los envíos masivos siguientes, de cualquier lista |

Alcance que pidió el Owner (2026-12-29): además de campañas a una lista (ahora o programadas), estas automatizaciones: **bienvenida al entrar a una lista**, **campaña que se repite** (semanal o mensual) y **serie de correos** (por ejemplo día 0, 3 y 7). Subdominio de envío: **`novedades.wapsell.com`**.

| ID | Decisión |
|---|---|
| D-MAIL-12 | **A — Marketing en frío afuera** (Owner, 2026-12-29). El Owner lo pidió, y después de ver los riesgos eligió dejarlo fuera: los envíos masivos y las automatizaciones son solo para listas con permiso. Riesgos considerados: choca con D-MAIL-11; los proveedores de envío suelen exigir consentimiento y pueden suspender la cuenta (la misma que manda invitaciones y recuperación de contraseña); en Argentina rige la Ley 25.326 de datos personales. Si más adelante se quiere, va por otra vía y con consulta legal |
| D-MAIL-13 | **A — Bienvenida y serie, solo a los nuevos** (Owner, 2026-12-30). Le llegan a quien entra a la lista después de activarla (a mano o por CSV); la gente que ya estaba no recibe nada |
| D-MAIL-14 | **A — La campaña que se repite deja un borrador** (Owner, 2026-12-30). Cada semana o mes se arma sola una campaña nueva en borrador, copiada de la anterior, para revisarla y mandarla; no sale sola |
| D-MAIL-15 | **A — Sin página pública para anotarse, por ahora** (Owner, 2026-12-30). A las listas solo se entra desde Plataforma |
| D-MAIL-16 | **A — Papelera de 30 días** (Owner, 2026-12-30). Borrar un hilo lo manda a Papelera, de donde se recupera; a los 30 días se borra solo para siempre, con sus adjuntos del disco. También se puede borrar para siempre un hilo o vaciar la Papelera a mano. Alternativas descartadas: borrar para siempre en el momento; Papelera sin vencimiento |
| D-MAIL-17 | **A — Etiquetas del administrador** (Owner, 2026-12-30). Cada administrador arma sus etiquetas (con color) una vez y las usa en todos sus buzones. Alternativa descartada: etiquetas por buzón |
| D-MAIL-18 | **Filtros con cuatro acciones** (Owner, 2026-12-30). Cuando llega un correo cuyo remitente, destinatario o asunto contiene un texto, el filtro puede ponerle una etiqueta, archivarlo, marcarlo como leído o mandarlo a Papelera |
| D-MAIL-19 | **Aperturas y clics en campañas** (Owner, 2026-12-30). Contar cuántos abrieron cada campaña y cuántos tocaron un enlace, con lo que informa Resend. Pide avisarlo en la política de privacidad y activar el seguimiento en Resend. Va en una fase aparte (§11.1, fase 7) |

Preguntas originales:

| ID | Pregunta | Por qué hace falta |
|---|---|---|
| D-MAIL-09 | ¿A quiénes se manda? ¿Listas cargadas a mano en Plataforma, o datos de clientes de los negocios? | Usar datos de los negocios cruza la separación entre negocios y plataforma (tenancy) y necesita base legal |
| D-MAIL-10 | ¿Por dónde salen? ¿La misma cuenta de Resend, una cuenta o dominio aparte, o Resend Broadcasts? | La cuota se comparte con invitaciones y recuperación de contraseña (R-MAIL-01) y un envío masivo con rebotes puede dañar la reputación del dominio que manda esos correos |
| D-MAIL-11 | ¿Cómo se da de baja quien recibe? | Un envío masivo necesita enlace de baja y encabezado `List-Unsubscribe`, y respetar la baja en los envíos siguientes |

