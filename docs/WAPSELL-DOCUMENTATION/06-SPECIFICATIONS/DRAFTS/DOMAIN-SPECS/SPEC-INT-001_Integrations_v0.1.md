# SSD-INT-001 — Integraciones: Mercado Pago, ARCA, correo, Google y Georef

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-INT-001. El archivo conserva el nombre `SPEC-INT-001_Integrations_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-INT-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: OR-B4-032 y OR-B4-033 (cuenta de Mercado Pago del negocio, solo el Owner), OR-B4-055 (todo pedido online se paga antes de existir), ADR-015 (adaptador ARCA en Integraciones), ADR-013 (contrato de eventos), D-SAL-11 C |
| Fecha | 2026-12-19 |
| Dominio | Integrations |
| Se usa en | **Panel** (Cobros: conectar Mercado Pago y CUIT) y, por debajo, PAY, BIL, IAM, TEN y avisos por correo |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | PAY (checkout y reembolsos), TEN (`configuracion.mercadoPago`, CUIT), IAM (ingreso con Google), BIL (WSFEv1, PROPUESTO), ORG (padrón A13) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-INT-001-bpmn/`](SSD-INT-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (IntegrationConnection, CredentialReference, WebhookEndpoint, IntegrationMessage, SyncJob, MappingProfile) |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (Mercado Pago con OAuth, tokens cifrados y webhook firmado; ARCA con WSAA, constancia y padrón A13; correo con tres proveedores en cascada; Google; Georef; SMS y notificaciones diferidos; Kafka sin uso; once tareas con temporizador propio), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-INT-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-INT con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Integraciones responde tres preguntas: **con qué sistemas de afuera habla Wapsell**, **cómo guarda las llaves de cada uno** y **qué pasa cuando uno de ellos no contesta o avisa algo**.

Analogía: es la portería del edificio. Recibe a los mensajeros (webhooks), verifica que sean quienes dicen ser, guarda las llaves de cada departamento en una caja fuerte y sale a hacer trámites afuera (ARCA, Georef) cuando un vecino lo pide.

Dónde está hoy (verificado en `26c3d9f`):
- **Mercado Pago** (OR-B4-032/033): el Owner conecta su cuenta por OAuth; el `state` va firmado; los tokens se guardan cifrados con AES-256-GCM en `Empresa.configuracion.mercadoPago` con `MERCADOPAGO_TOKEN_KEY`; una cuenta no puede estar en dos negocios. Las notificaciones entran por un webhook público que se valida con `x-signature`; el pago se lee después desde Mercado Pago, nunca de la URL de vuelta. Las preferencias van con `X-Idempotency-Key`.
- **ARCA:** `ArcaWsaa` firma el inicio de sesión con el certificado de Wapsell y guarda un ticket por servicio; hoy lo usan la constancia de inscripción (CUIT del negocio) y el padrón A13 (legajos). Falta WSFEv1 para facturar.
- **Correo:** `EmailService` prueba Resend, después SendGrid y después Amazon SES.
- **Google:** ingreso del equipo y de compradores de la tienda.
- **Georef** (`apis.datos.gob.ar`): búsqueda de la dirección del negocio.
- **Diferidos o sin uso:** `SMSNotificationsModule` (Twilio) y `NotificationsModule` están comentados en `AppModule`; `kafka/` no lo importa nadie; Stripe, nombrado en v0.1, no tiene código.
- **Tareas programadas:** once servicios tienen su propio `@Cron` o `setInterval` (vencimiento de checkouts, reembolsos, CUIT, mensajes programados, retenciones, rendimiento), sin un worker común.

## 3. Contexto del negocio

El comercio cobra online con su propia cuenta de Mercado Pago (la plata no pasa por Wapsell) y en Argentina necesita a ARCA para validar el CUIT y, pronto, facturar. Cada conexión con afuera es un punto donde algo puede fallar sin que el negocio lo note.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Cada integración guarda su configuración a su manera | Un registro común de conexiones (D-INT-01) |
| Once temporizadores sueltos | Un worker de tareas con reintentos (D-INT-03, D2) |
| No se ve la salud de cada conexión | Panel de salud por conector (D-INT-05) |
| Webhooks que se pierden o se repiten | Guardar cada mensaje recibido y procesarlo una vez (D-INT-04) |
| Módulos diferidos y sin uso | Decidir si se retiran (D-INT-06, D-INT-07) |

## 5. Alcance funcional y exclusiones

**Incluye:** conexión de Mercado Pago, webhook y llamadas a su API; ARCA (WSAA, constancia, A13 y, PROPUESTO, WSFEv1); correo transaccional; Google; Georef; guardado de credenciales; reintentos; salud de conectores (PROPUESTO).

**Excluye:** las reglas de cobro, checkout y reembolso (SPEC-PAY-001, SPEC-CHK-001); los comprobantes (SPEC-BIL-001); qué se avisa y a quién (cada dominio); importación de catálogo (SPEC-CAT-001).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso | Estado |
|---|---|---|---|
| Owner | Conecta y desconecta Mercado Pago; carga el CUIT | `PAYMENTS_CONFIGURE` | EXISTENTE |
| Mercado Pago | Llama al webhook | Firma `x-signature` | EXISTENTE |
| Sistema | Llama a ARCA, Georef, correo | Credenciales de plataforma en variables de entorno | EXISTENTE |
| Administrador de Wapsell | Ve la salud de conectores | Plataforma | PROPUESTO |

## 7. Contexto del dominio y DDD

Integraciones es una **capa anticorrupción**: traduce los contratos de afuera al lenguaje de cada dominio. No es dueña del pago ni del comprobante; es dueña de las **conexiones** (cuenta de Mercado Pago de un negocio), las **credenciales** (por referencia) y, PROPUESTO, los **mensajes recibidos** y su procesamiento.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  MP["Mercado Pago"] -- "OAuth, webhook" --> INT["Integraciones"]
  INT -- "preferencia, pago, reembolso" --> MP
  INT -- "WSAA, constancia, A13" --> ARCA["ARCA"]
  INT -- "correo" --> MAIL["Resend, SendGrid, SES"]
  INT -- "dirección" --> GEO["Georef"]
  GOO["Google"] -- "identidad" --> INT
  INT -- "pago aprobado" --> PAY["Pagos"]
  INT -- "CUIT validado" --> TEN["Negocios"]
  INT -. "CAE (PROPUESTO)" .-> BIL["Facturación"]
```

## 9. Dependencias con otros dominios

| Dominio | Usa | Estado |
|---|---|---|
| PAY y CHK | Preferencia, notificación, reembolso, vencimiento | EXISTENTE |
| TEN | Guarda la conexión en `configuracion.mercadoPago`; CUIT | EXISTENTE |
| ORG | Padrón A13 para legajos | EXISTENTE |
| IAM | Google | EXISTENTE |
| Todos | Correo | EXISTENTE |
| BIL | WSFEv1 | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| OAuth | Autorización por la que el Owner deja que Wapsell use su cuenta de Mercado Pago |
| Webhook | Aviso que Mercado Pago manda a Wapsell cuando cambia un pago |
| `x-signature` | Firma HMAC del aviso; sin ella, se ignora |
| WSAA | Inicio de sesión de ARCA; da un ticket por servicio |
| Ticket | Permiso de ARCA por unas horas; WSAA no da otro mientras haya uno vigente |
| Cascada de correo | Si un proveedor falla, se prueba el siguiente |

## 11. Procesos AS-IS

| ID | Proceso | Pasos | Estado |
|---|---|---|---|
| P-INT-01 | Conectar Mercado Pago | Owner → `POST /cobros/mercadopago/conectar` → URL con `state` firmado → autoriza en Mercado Pago → `GET /callback` → verifica `state` → la cuenta no está en otro negocio → tokens cifrados → el CUIT se vuelve a comparar | EXISTENTE |
| P-INT-02 | Recibir un aviso de Mercado Pago | `POST /cobros/mercadopago/webhook` → valida `x-signature` → identifica la cuenta → lee el pago con el token del negocio → `closeCheckout` (PAY) | EXISTENTE |
| P-INT-03 | Hablar con ARCA | Ticket por servicio (memoria y `ARCA_TA_DIR`) → llamada SOAP → si falla, `unavailable` y se reintenta en el barrido | EXISTENTE |
| P-INT-04 | Mandar un correo | Resend → SendGrid → SES | EXISTENTE |
| P-INT-05 | Buscar una dirección | Georef → candidatos → el Owner elige | EXISTENTE |
| P-INT-06 | Tareas programadas | Cada servicio con su temporizador | EXISTENTE |

## 12. Procesos TO-BE

| ID | Proceso | Cambio | Decisión |
|---|---|---|---|
| P-INT-02 | Aviso de Mercado Pago | Se guarda el aviso, se responde enseguida y se procesa una vez con reintentos | D-INT-04 |
| P-INT-06 | Tareas | Worker común con reintentos e incidentes (D2 §6.4) | D-INT-03 |
| P-INT-07 | Facturar con ARCA | WSFEv1: último autorizado, CAE, consulta, parámetros | D-INT-08 |
| P-INT-08 | Salud | Estado de cada conector visible en Plataforma | D-INT-05 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-INT-01 | Conectar Mercado Pago | Owner | Cuenta conectada | EXISTENTE |
| P-INT-01.1 | Desconectar | Owner | Tokens borrados | EXISTENTE |
| P-INT-02 | Aviso de pago | Mercado Pago | Pago leído y checkout cerrado | EXISTENTE |
| P-INT-03 | ARCA | Otro dominio | Respuesta o `unavailable` | EXISTENTE |
| P-INT-04 | Correo | Otro dominio | Enviado por el primer proveedor que responde | EXISTENTE |
| P-INT-05 | Georef | Owner | Candidatos | EXISTENTE |
| P-INT-06 | Tareas | Reloj | Trabajo hecho | EXISTENTE |
| P-INT-07, 08 | WSFEv1, salud | — | — | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-INT-01 | Cobrar online | Owner | Conecta su cuenta y la tienda cobra | Cuenta ya usada en otro negocio: rechazo |
| CU-INT-02 | Mercado Pago avisa un pago | Mercado Pago | Se cierra el checkout una vez | Firma inválida: se ignora; cuenta desconocida: se registra en el log |
| CU-INT-03 | Validar el CUIT | Owner | ARCA lo confirma | ARCA no responde: `PENDIENTE` y reintento |
| CU-INT-04 | Mandar un correo | Sistema | Resend lo envía | Falla: SendGrid; falla: SES |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-INT-01 | Como Owner quiero cobrar en mi cuenta sin darle mi clave a nadie | OAuth y tokens cifrados (EXISTENTE) |
| HU-INT-02 | Como Owner quiero que un aviso repetido no me cree dos pedidos | `closeCheckout` es idempotente (EXISTENTE) |
| HU-INT-03 | Como Wapsell quiero ver si Mercado Pago o ARCA están fallando | Salud por conector (D-INT-05) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-INT-001 | Los tokens de Mercado Pago se guardan cifrados (AES-256-GCM) y nunca se devuelven | `mercadopago-crypto.ts`, OR-B4-032 | EXISTENTE |
| BR-INT-002 | El callback de OAuth solo termina una conexión que esta API empezó (`state` firmado) | ídem | EXISTENTE |
| BR-INT-003 | Una cuenta de Mercado Pago no puede estar conectada a dos negocios | `mercadopago-account.service.ts` | EXISTENTE |
| BR-INT-004 | Un aviso sin `x-signature` válida se ignora; el pago se lee desde Mercado Pago, nunca de la URL de vuelta | `mercadopago-checkout.service.ts` | EXISTENTE |
| BR-INT-005 | Las preferencias van con `X-Idempotency-Key` | ídem | EXISTENTE |
| BR-INT-006 | La clave privada de ARCA nunca sale del servidor; un ticket se reusa hasta 10 minutos antes de vencer | `arca-wsaa.ts` | EXISTENTE |
| BR-INT-007 | Si un proveedor de correo falla, se prueba el siguiente | `email.service.ts` | EXISTENTE |
| BR-INT-008 | Conectar Mercado Pago vuelve a comparar el CUIT | OR-B4-058 | EXISTENTE |
| BR-INT-009 | Todo aviso recibido se guarda antes de procesarse y se procesa una sola vez | — | PROPUESTO (D-INT-04) |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| `state` inválido en el callback | No conecta | EXISTENTE |
| Cuenta en otro negocio | 409 «Esa cuenta de Mercado Pago ya está conectada a otro negocio» | EXISTENTE |
| Firma del aviso inválida | Se ignora | EXISTENTE |
| Aviso de una cuenta desconocida | `mercadopago.webhook.unknown_account` en el log | EXISTENTE |
| ARCA sin configurar | «La consulta a ARCA todavía no está habilitada» | EXISTENTE |
| WSAA falla | `arca.wsaa.failed` en el log; `unavailable` | EXISTENTE |
| Todos los proveedores de correo fallan | Error registrado (A verificar si se reintenta) | EXISTENTE |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class ConexionMercadoPago {
    mpUserId
    tokenCifrado
    refreshCifrado
    conectadaPor
    conectadaAt
  }
  class TicketArca {
    servicio
    token
    sign
    expiresAt
  }
  class ProveedorCorreo {
    nombre
    orden
  }
  class AvisoRecibido {
    origen
    idExterno
    estado
    intentos
  }
  ConexionMercadoPago ..> AvisoRecibido : PROPUESTO
```

`ConexionMercadoPago` vive hoy dentro de `Empresa.configuracion.mercadoPago`; `TicketArca` en memoria y en archivos; `AvisoRecibido` es PROPUESTO.

## 19. Modelo de datos conceptual y lógico

- **EXISTENTE:** `Empresa.configuracion.mercadoPago` (cifrado); tickets de ARCA en `ARCA_TA_DIR/<servicio>.xml`; credenciales de plataforma en variables de entorno (`MERCADOPAGO_TOKEN_KEY`, `ARCA_CUIT`, `ARCA_CERT_PATH`, `ARCA_KEY_PATH`, `ARCA_ENV`, claves de los proveedores de correo, `GEOREF_URL`).
- **PROPUESTO:** `ConexionIntegracion` (negocio, proveedor, estado, referencia a la credencial), `AvisoRecibido` (origen, id externo único, cuerpo, estado, intentos) y salud por conector (D-INT-01, D-INT-04, D-INT-05).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  EMPRESA ||--o| CONEXION_MERCADO_PAGO : "configuracion.mercadoPago"
  EMPRESA ||--o{ CONEXION_INTEGRACION : "PROPUESTO"
  CONEXION_INTEGRACION ||--o{ AVISO_RECIBIDO : "PROPUESTO"
```

| Dato | Dónde | Regla | Estado |
|---|---|---|---|
| Tokens de Mercado Pago | `configuracion.mercadoPago` | Cifrados `v1.<iv>.<tag>.<ciphertext>` | EXISTENTE |
| `mpUserId` | ídem | Único entre negocios (se verifica en el código, no en la base) | EXISTENTE |
| Ticket de ARCA | Archivo por servicio | Reusar mientras sea válido | EXISTENTE |
| Aviso recibido | — | Id externo único por proveedor | PROPUESTO |

## 21. Estados y transiciones

### 21.1 Conexión de Mercado Pago (EXISTENTE)

```mermaid
stateDiagram-v2
  [*] --> Desconectada
  Desconectada --> Autorizando: conectar
  Autorizando --> Conectada: callback válido y cuenta libre
  Autorizando --> Desconectada: state inválido o cuenta en otro negocio
  Conectada --> Desconectada: el Owner desconecta
```

### 21.2 Aviso recibido (PROPUESTO, D-INT-04)

```mermaid
stateDiagram-v2
  [*] --> Recibido: firma válida
  Recibido --> Procesado
  Recibido --> Reintentando: falla
  Reintentando --> Procesado
  Reintentando --> Incidente: agota reintentos
  Procesado --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Integraciones — contexto
  Person(owner, "Owner")
  System(sys, "Wapsell", "API")
  System_Ext(mp, "Mercado Pago", "Cobros")
  System_Ext(arca, "ARCA", "WSAA, constancia, A13")
  System_Ext(mail, "Correo", "Resend, SendGrid, SES")
  System_Ext(geo, "Georef", "Direcciones")
  System_Ext(goo, "Google", "Identidad")
  Rel(owner, sys, "Conecta su cuenta")
  Rel(sys, mp, "OAuth y API")
  Rel(mp, sys, "Webhook")
  Rel(sys, arca, "SOAP")
  Rel(sys, mail, "Envía")
  Rel(sys, geo, "Busca")
  Rel(goo, sys, "Ingreso")
```

```mermaid
C4Container
  title Integraciones — contenedores
  Container(api, "API", "NestJS", "payments/mercadopago, arca, email, auth (Google), negocio/georef")
  ContainerDb(db, "PostgreSQL", "Prisma", "Empresa.configuracion")
  ContainerDb(fs, "Archivos", "Volumen", "Tickets de ARCA, certificado")
  Rel(api, db, "Conexiones cifradas")
  Rel(api, fs, "Tickets y clave")
```

```mermaid
C4Component
  title Integraciones — componentes
  Container_Boundary(api, "API") {
    Component(mpa, "MercadoPagoAccountService", "Servicio", "OAuth, cifrado")
    Component(mpc, "MercadoPagoCheckoutService", "Servicio", "Preferencia, webhook, vencimiento")
    Component(ref, "OrderRefundsService", "Servicio", "Reembolsos")
    Component(wsaa, "ArcaWsaa", "Servicio", "Tickets")
    Component(pad, "ArcaPadronClient y ArcaA13Client", "Clientes", "Constancia y A13")
    Component(mail, "EmailService", "Servicio", "Cascada de proveedores")
    Component(geo, "GeorefService", "Servicio", "Direcciones")
  }
  Rel(mpc, mpa, "token del negocio")
  Rel(pad, wsaa, "ticket")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| Mercado Pago | `payments/mercadopago/*` (cuenta, checkout, cifrado, reembolsos) | EXISTENTE |
| ARCA | `arca/*` | EXISTENTE |
| Correo | `email/*` (`providers/resend`, `sendgrid`, `aws-ses`) | EXISTENTE |
| Google | `auth/auth.google.service.ts`, `google.strategy.ts`, `store-google.service.ts` | EXISTENTE |
| Georef | `negocio/georef.service.ts` | EXISTENTE |
| SMS (Twilio) y notificaciones | `sms-notifications/*`, `notifications/*` | Diferidos: comentados en `AppModule` por dependencias faltantes |
| Kafka | `kafka/*` | Sin uso |
| Stripe | — | Sin código (v0.1 lo nombraba) |
| Tareas programadas | 11 servicios con `@Cron` o `setInterval` | EXISTENTE (D-INT-03) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

| Método | Ruta | Permiso | Qué hace |
|---|---|---|---|
| GET | `/cobros/mercadopago` | `PAYMENTS_CONFIGURE` | Estado (nunca tokens) |
| POST | `/cobros/mercadopago/conectar` | `PAYMENTS_CONFIGURE` | URL de autorización |
| GET | `/cobros/mercadopago/callback` | Sin sesión, `state` firmado | Termina la conexión |
| DELETE | `/cobros/mercadopago` | `PAYMENTS_CONFIGURE` | Desconecta |
| POST | `/cobros/mercadopago/webhook` | Sin sesión, `x-signature` | Aviso de pago |
| GET, PUT, POST | `/negocio/cuit`, `/verificar` | `PAYMENTS_CONFIGURE` | CUIT con ARCA |

### 24.2 PROPUESTO

| Método | Ruta | Para qué | Decisión |
|---|---|---|---|
| GET | `/platform-admin/integraciones/salud` | Salud de conectores | D-INT-05 |
| — | Cliente WSFEv1 interno | Para Billing | D-INT-08 |

## 25. Eventos de dominio e integración

Hoy Integraciones llama directo al dominio (por ejemplo, el webhook termina en `closeCheckout`). PROPUESTO: `IntegrationWebhookReceived`, `IntegrationConnectionChanged` y `IntegrationHealthChanged`; los avisos se convierten en eventos de PAY por el outbox de D2.

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.cobros.tsx` | Conectar Mercado Pago y cargar el CUIT | EXISTENTE |
| Plataforma → Integraciones | Salud | PROPUESTO |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel"]
    V01["INT-V01 Cobros: Mercado Pago"]
    V02["INT-V02 Cobros: CUIT y ARCA"]
  end
  subgraph Plat["Plataforma (PROPUESTO)"]
    V03["INT-V03 Salud de conectores"]
    V04["INT-V04 Avisos recibidos"]
  end
  V01 -- "callback" --> MP["Mercado Pago"]
  V03 --> V04
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Cobros"] --> B["Conectar Mercado Pago"]
  B --> C["Mercado Pago autoriza"]
  C --> D{"¿Cuenta libre y state válido?"}
  D -- Sí --> E["Conectada"]
  D -- No --> F["Mensaje con el motivo"]
```

### 27.3 User journey

```mermaid
journey
  title Empezar a cobrar online
  section Conectar
    Toca Conectar Mercado Pago: 4: Owner
    Autoriza en Mercado Pago: 3: Owner
  section Cobrar
    Un cliente paga en la tienda: 5: Cliente
    Llega el pedido pagado: 5: Owner
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["INT-V01 Cobros"]
    S["Estado"] --> C["Conectar"]
  end
  C -- "POST /cobros/mercadopago/conectar" --> API["API"]
  API -- "URL con state" --> MP["Mercado Pago"]
  MP -- "GET /callback" --> API
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> SinConectar
  SinConectar --> Conectando
  Conectando --> Conectada
  Conectando --> ConError
  Conectada --> SinConectar: desconectar
```

### INT-V01 — Cobros: Mercado Pago

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/cobros` |
| Contenido | Estado de la conexión, sin tokens |
| Acciones | Conectar, desconectar |
| Permiso | `PAYMENTS_CONFIGURE` (Owner) |

### INT-V02 — Cobros: CUIT y ARCA

| Atributo | Especificación |
|---|---|
| Contenido | CUIT, estado, días restantes, motivo, avisos de ARCA |
| Acciones | Cargar, verificar |

### INT-V03 — Salud de conectores (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Por conector: último éxito, últimos errores, latencia |

### INT-V04 — Avisos recibidos (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Avisos con estado, intentos y error; reprocesar |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `INT.AVISO` (caso: aviso de Mercado Pago; de recibido a procesado) e `INT.CONEXION`.

### 28.B Contrato canónico

`tenant_id` = negocio; `correlation_id` = id del pago en Mercado Pago; `result` = `PROCESADO`, `FIRMA_INVALIDA`, `CUENTA_DESCONOCIDA`, `INCIDENTE`; sin tokens ni datos del pagador.

### 28.C Análisis

- Avisos rechazados por firma.
- Tiempo entre aviso y pedido.
- Caídas de ARCA por hora.

### 28.D Data Mining

Ninguno.

### 28.E Process Mining

Conformidad: ningún checkout pagado sin aviso procesado.

### 28.F Visualización

INT-V03, INT-V04.

### 28.G Gobierno de datos

Nunca guardar tokens en logs ni en eventos; cuerpos de aviso con retención corta.

## 29. Seguridad y aislamiento multi-tenant

- Tokens cifrados con una clave que solo vive en el entorno de la API.
- Webhook público con firma; `state` firmado en OAuth.
- Certificado y clave de ARCA en archivos del servidor, ruta absoluta de `openssl`.
- Una cuenta de Mercado Pago no se comparte entre negocios.
- La unicidad de `mpUserId` se verifica en el código, no con un índice (D-INT-01).

## 30. Integridad transaccional y concurrencia

- El cierre del checkout es idempotente por `checkout:${id}` (SSD-CHK-001).
- Dos callbacks simultáneos de la misma cuenta a dos negocios podrían pasar la verificación del código a la vez (A verificar; D-INT-01 lo resuelve con un índice único).
- WSAA no da un segundo ticket: `ArcaWsaa` reusa el guardado.

## 31. Auditoría y trazabilidad

Hoy: logs estructurados (`mercadopago.connected`, `mercadopago.disconnected`, `mercadopago.webhook.unknown_account`, `arca.wsaa.failed`). La conexión y desconexión de Mercado Pago no están en la auditoría del negocio (pendiente de OR-B4-041). PROPUESTO: auditar conexión y desconexión.

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Logs estructurados por evento | EXISTENTE |
| Latencia y errores por conector | PROPUESTO (D-INT-05) |
| Avisos pendientes | PROPUESTO |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-INT-01 | Respuesta al webhook | Menos de 5 s (Mercado Pago reintenta si no) (PROPUESTO como meta) |
| NFR-INT-02 | Secretos | Nunca en logs, respuestas ni base sin cifrar |
| NFR-INT-03 | ARCA caído | No frena la venta |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `mercadopago-crypto.spec.ts`, `mercadopago-checkout.spec.ts` | Cifrado, firma, checkout | EXISTENTE |
| `test/integration/p11-5-mercadopago-checkout` | Checkout completo | EXISTENTE |
| `arca/*.spec.ts` | Lectura de ARCA, CUIT, A13 | EXISTENTE |
| `auth/auth.google.service.spec.ts`, `google.strategy.spec.ts`, `store-google.service.spec.ts` | Google | EXISTENTE |
| `negocio/ubicacion.spec.ts` | Georef | EXISTENTE |
| Cascada de correo | — | A verificar |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-INT-01 | Una cuenta de Mercado Pago no se conecta a un segundo negocio |
| UAT-INT-02 | Un aviso con firma inválida no cierra nada |
| UAT-INT-03 | Un aviso repetido no crea dos pedidos |
| UAT-INT-04 | La API nunca devuelve tokens |
| UAT-INT-05 | Si Resend falla, el correo sale por SendGrid |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| Registro de conexiones (D-INT-01) | Sí, con copia desde `configuracion.mercadoPago` | Leer de los dos lados durante la transición |
| Avisos guardados (D-INT-04) | Sí, aditiva | El webhook sigue igual hacia afuera |
| Worker común (D-INT-03) | La de D2 | Un temporizador por vez |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-INT-01 | Perder `MERCADOPAGO_TOKEN_KEY` deja todas las conexiones inservibles | Respaldo de la clave fuera del servidor y procedimiento de rotación |
| R-INT-02 | Un aviso que falla al procesarse se pierde | D-INT-04 |
| R-INT-03 | Once temporizadores en varias réplicas corren duplicados | D-INT-03 |
| R-INT-04 | Módulos diferidos que se rompen sin que nadie lo note | D-INT-06 |

### 37.2 Decisiones

Heredadas: OR-B4-032, 033, 055, 058; ADR-013, ADR-015; D-SAL-11 C.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-INT-01 | ¿Dónde viven las conexiones? | Tabla `ConexionIntegracion` con índice único por proveedor y cuenta externa | Seguir en `configuracion` | — | **A — APROBADA 2026-12-28** |
| D-INT-02 | ¿Cómo se rota la clave de cifrado de Mercado Pago? | Versión de clave en el texto cifrado (`v1`, `v2`) y re-cifrado en segundo plano | No se rota | — | **A — APROBADA 2026-12-28** |
| D-INT-03 | ¿Las tareas programadas? | Pasar al worker común de D2 con reintentos e incidentes | Seguir con temporizadores | Cron del sistema operativo | **A — APROBADA 2026-12-28** |
| D-INT-04 | ¿Se guardan los avisos recibidos? | Sí: guardar, responder enseguida y procesar una vez con reintentos | Como hoy (procesar en la misma llamada) | — | **A — APROBADA 2026-12-28** |
| D-INT-05 | ¿Salud de conectores? | Pantalla en Plataforma con último éxito, errores y latencia | Solo logs | — | **A — APROBADA 2026-12-28** |
| D-INT-06 | ¿Qué hacemos con SMS y notificaciones diferidos? | Retirarlos del repositorio y escribirlos cuando se pidan | Arreglar las dependencias y montarlos | Dejarlos comentados | **A — APROBADA 2026-12-28** |
| D-INT-07 | ¿Y con `kafka/`? | Retirarlo: el outbox de D2 cubre los eventos | Usarlo | — | **A — APROBADA 2026-12-28** |
| D-INT-08 | ¿Quién escribe el cliente WSFEv1? | Integraciones, sobre `ArcaWsaa`, con contratos para Billing | Billing directamente | Proveedor externo | **A — APROBADA 2026-12-28** |
| D-INT-09 | ¿Se audita conectar y desconectar Mercado Pago? | Sí, en la auditoría del negocio | Solo logs | — | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-INT-001..003 | OR-B4-032, 033 | P-INT-01 | `/cobros/mercadopago/*` | INT-V01 | `mercadopago-crypto.spec` |
| BR-INT-004, 005 | OR-B4-055 | P-INT-02 | `/cobros/mercadopago/webhook` | — | `mercadopago-checkout.spec`, `p11-5` |
| BR-INT-006 | ADR-015 | P-INT-03 | `/negocio/cuit` | INT-V02 | `arca/*.spec` |
| BR-INT-007 | — | P-INT-04 | — | — | A verificar |
| BR-INT-008 | OR-B4-058 | P-INT-01 | callback | INT-V02 | A verificar |

## 39. Diagramas de secuencia

### 39.1 Conectar Mercado Pago

```mermaid
sequenceDiagram
  actor O as Owner
  participant A as API
  participant MP as Mercado Pago
  participant DB as PostgreSQL
  O->>A: POST /cobros/mercadopago/conectar
  A-->>O: URL con state firmado
  O->>MP: autoriza
  MP->>A: GET /callback con code y state
  A->>A: verifica state
  A->>MP: canjea el code por tokens
  A->>DB: cuenta libre, tokens cifrados
  A->>DB: CUIT a comparar de nuevo
  A-->>O: conectada
```

### 39.2 Aviso de pago

```mermaid
sequenceDiagram
  participant MP as Mercado Pago
  participant A as API
  participant P as Pagos
  MP->>A: POST /webhook con x-signature
  A->>A: valida la firma e identifica la cuenta
  A->>MP: lee el pago con el token del negocio
  A->>P: closeCheckout una sola vez
  A-->>MP: 200
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-INT-001-bpmn/INT-conectar-mercado-pago.bpmn`](SSD-INT-001-bpmn/INT-conectar-mercado-pago.bpmn) | P-INT-01: conectar la cuenta | Owner, Sistema, Mercado Pago | AS-IS |
| [`SSD-INT-001-bpmn/INT-aviso-de-pago.bpmn`](SSD-INT-001-bpmn/INT-aviso-de-pago.bpmn) | P-INT-02: aviso de pago con firma | Mercado Pago, Sistema | AS-IS |
