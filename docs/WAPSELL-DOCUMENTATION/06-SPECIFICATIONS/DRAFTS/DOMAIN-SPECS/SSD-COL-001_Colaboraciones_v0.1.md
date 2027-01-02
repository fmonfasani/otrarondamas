# SSD-COL-001 — Colaboraciones (campañas entre comercios y creadores)

## 1. Identificación

| Campo | Valor |
|---|---|
| Documento | SSD-COL-001 |
| Versión | 0.1 |
| Estado | **DRAFT** con decisiones **APROBADAS** (Owner, 2026-12-17): D-COL-01..11 = opción A; D-COL-12 = **B** |
| Fecha | 2026-12-17 |
| Módulo | N3 Colaboraciones (`collaborations`) |
| Se usa en | **Ambos**: el panel del negocio (el comercio) y la App Cliente PWA/Android (el creador) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelo: SSD-CASH-001 |
| Depende de | SSD-RED-000 (reglas R-RED), SSD-IAM-002 (persona única), SSD-PRF-001 (capacidad CREADOR), SSD-CRE-001 (vitrina del creador), SSD-ATR-001 (códigos y atribución) |
| Bloquea | SSD-STL-001 (liquidaciones), SSD-REP-001 (reputación profesional), SSD-BST-001 (Impulsa) |
| Decisiones heredadas | D-RED-02 = A (Wapsell no mueve dinero de terceros), D-ATR-02 = A (un código por creador y comercio; las campañas lo reutilizan), D-CRE-03 = A (contacto por participante «persona externa») |
| BPMN | [`SSD-COL-001-bpmn/`](SSD-COL-001-bpmn/) |

## 2. Resumen ejecutivo

Un **comercio** arma una **campaña**: por ejemplo, «Lanzamiento de la cerveza de verano, del 5 al 31 de enero». Después **propone un acuerdo** a uno o varios **creadores** que encontró en la vitrina (CRE-001).

Cada acuerdo dice:
- qué hay que publicar (los **entregables**);
- hasta cuándo;
- cuánto se paga, como dato **informativo**.

El creador acepta, rechaza o contrapropone desde la App Cliente. Una vez aceptado:
- el creador envía cada entregable (el link a su publicación);
- el comercio lo aprueba o pide cambios;
- las **ventas** de la campaña salen solas de la Atribución (ATR-001), con el código que ese creador ya tiene en ese comercio.

**Wapsell no cobra ni paga nada en esta etapa** (D-RED-02 = A). El honorario se acuerda y se muestra, y el comercio lo paga por fuera. Liquidar, es decir registrar pagos o dividir cobros, es tema de STL-001.

**Analogía:** es la **orden de trabajo** que un comercio le da a un fotógrafo. Dice qué fotos quiere, para cuándo y cuánto se paga. El fotógrafo la firma y va entregando. El comercio da el visto bueno a cada entrega. Y el contador de ventas por código dice cuánto vendió esa campaña.

## 3. Contexto del negocio

- Los comercios de barrio ya trabajan con influencers locales «de palabra», por WhatsApp. No tienen registro de qué se acordó, qué se entregó ni qué vendió.
- La Red ya da tres piezas: la vitrina del creador (CRE-001), el código de atribución que mide ventas (ATR-001) y la conversación en el chat (CRE-001, D-CRE-03).
- Falta el **acuerdo** que une esas piezas con un plazo, entregables y un resultado.

## 4. Problema y objetivos

| # | Problema hoy | Objetivo |
|---|---|---|
| P1 | Lo acordado queda en un chat y se pierde | Acuerdo con términos versionados, aceptado explícitamente por las dos partes |
| P2 | No se sabe si el creador cumplió | Entregables con fecha límite, evidencia y aprobación |
| P3 | No se sabe cuánto vendió cada colaboración | Métricas de la campaña leídas de la Atribución, sin cargar nada a mano |
| P4 | No hay historial para elegir creadores | Historial de acuerdos cumplidos e incumplidos, que alimenta REP-001 |

**KPIs:** acuerdos propuestos/aceptados (tasa de aceptación), entregables a tiempo, ventas y monto atribuidos por campaña, días de punta a punta.

## 5. Alcance

**Incluye:**
- campañas del comercio (crear, abrir, cerrar, cancelar);
- acuerdos con un creador (proponer, contraproponer, aceptar, rechazar, retirar, cancelar, cumplir);
- entregables (enviar, aprobar, pedir cambios, vencer);
- métricas por campaña y por acuerdo (lectura de ATR);
- conversación asociada al acuerdo (Mensajería);
- eventos y Process Intelligence.

**Excluye:**
- pagar o cobrar honorarios, es decir registrar o dividir pagos (STL-001, D-RED-02);
- descuentos al comprador por el código (D-ATR-03 = A: solo mide);
- campañas abiertas a postulación de cualquier creador, salvo que D-COL-02 diga otra cosa;
- subir archivos de evidencia (D-COL-08);
- puntaje de reputación (REP-001: este módulo solo emite los hechos).

## 6. Actores, roles y permisos

| Actor | Superficie | Puede |
|---|---|---|
| Dueño / Administrador del comercio | Panel | Todo en campañas y acuerdos de su negocio |
| Encargado | Panel | Según D-COL-04: ver, y aprobar entregables |
| Vendedor / Repartidor | — | Nada |
| Creador (persona con capacidad CREADOR activa, PRF-001) | App Cliente | Ver sus propuestas y acuerdos; aceptar, rechazar o contraproponer; enviar entregables; cancelar con motivo |
| Plataforma (admin Wapsell) | Plataforma | Moderar: suspender una campaña o un acuerdo por denuncia, con AuditLog |

**Permisos canónicos nuevos** (`PROPUESTO`), siguiendo el patrón de `CanonicalPermission` (`EXISTENTE`): `CAMPAIGNS_VIEW`, `CAMPAIGNS_MANAGE`, `CAMPAIGNS_APPROVE_DELIVERABLES`.

El lado del creador **no usa permisos de negocio**. Lo controla la sesión de la persona (`User`) más la regla «el acuerdo es tuyo» (R-RED-008).

## 7. Contexto del dominio (DDD)

- **Agregado `Campaign`** (dueño: el negocio): contiene los acuerdos de la campaña y controla su ventana de fechas.
- **Agregado `CampaignAgreement`** (compartido comercio↔creador): es la raíz de consistencia de términos, versiones y entregables. Cada cambio de estado pasa por él.
- **Entidad `Deliverable`**: vive dentro del acuerdo.
- **Value objects**:
  - `Honorario` (tipo, monto, %; informativo);
  - `Ventana` (desde y hasta);
  - `Evidencia` (URL y nota).
- **Lenguaje ubicuo:** campaña, acuerdo, propuesta, contrapropuesta, entregable, evidencia, cumplido, incumplido.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph ERP[Producto Wapsell — mismo monolito]
    COL[collaborations]
    CRE[creators]
    ATR[attribution]
    PRF[network-profiles]
    MSG[messaging]
    AUD[audit]
    OUT[(ProcessOutbox D2)]
    STL[network-settlements]
    REP[reputation]
  end
  CRE -- CreatorShowcasePort: ¿es creador activo y visible? --> COL
  PRF -- CapabilityPort: ¿CREADOR ACTIVA? --> COL
  ATR -- AttributionCodePort: código vigente del par --> COL
  ATR -- AttributionReadPort: ventas por código y ventana --> COL
  COL -- ConversationPort: abre/asocia conversación --> MSG
  COL -- AuditPort --> AUD
  COL -- eventos collaborations.* --> OUT
  OUT --> STL & REP
```

| Relación | Tipo | Nota |
|---|---|---|
| COL → ATR | Customer/Supplier | COL **lee** los códigos y las ventas atribuidas y **no escribe** en ATR (R-RED-011). Si el par todavía no tiene código, COL pide a ATR que **proponga** uno (D-COL-06) |
| COL → MSG | Conformist | Usa la asociación de conversación que define MSG (nueva: `CAMPAIGN_AGREEMENT`) |
| COL → STL / REP | Publisher | Solo eventos |

## 9. Dependencias

| Dependencia | Estado | Si no está |
|---|---|---|
| `User` único por persona (IAM-002) | IN_PROGRESS (#585, #586) | No se puede nombrar al creador por `User.id` (R-RED-002) |
| Capacidad CREADOR (PRF-001) | NOT_STARTED | Bloquea programar COL |
| Vitrina y contacto (CRE-001) | NOT_STARTED | Bloquea: el comercio no tiene dónde elegir creador |
| AttributionCode (ATR-001) | NOT_STARTED | Sin métricas. La campaña igual sirve como orden de trabajo (D-COL-06 B lo contempla) |
| ProcessOutbox (D2) | Spec pendiente | Los eventos esperan el outbox o su plan B (como ATR) |
| Mensajería con participante persona externa | NOT_STARTED (CRE-001) | Se ofrece el chat recién cuando exista |

**Orden para programar:** PRF → CRE → ATR → COL.

## 10. Glosario

| Término | Definición |
|---|---|
| Campaña | Iniciativa de un comercio con nombre, objetivo y ventana de fechas |
| Acuerdo | Compromiso entre la campaña y **un** creador, con términos versionados |
| Propuesta / contrapropuesta | Versión de los términos que espera la respuesta de la otra parte |
| Entregable | Publicación comprometida (tipo, descripción, fecha límite) |
| Evidencia | Link público a la publicación hecha |
| Honorario | Lo que el comercio dice que va a pagar. **Informativo**: Wapsell no lo cobra ni lo paga |
| Ventana de medición | Fechas en las que las ventas con el código del creador cuentan para la campaña |

## 11. Procesos AS-IS

No existe nada en el producto: no hay tablas, endpoints ni pantallas de campañas (verificado con búsqueda en `apps/api/prisma/schema.prisma`, sin modelos `Campaign*`, el 2026-12-17).

Proceso real fuera del sistema:

```mermaid
flowchart LR
  A[Comercio ve a un influencer en Instagram] --> B[Le escribe por WhatsApp]
  B --> C[Arreglan precio de palabra]
  C --> D[El influencer publica]
  D --> E[El comercio paga por transferencia]
  E --> F[Nadie sabe cuánto vendió]
```

## 12. Procesos TO-BE

```mermaid
flowchart TD
  A[Comercio crea campaña BORRADOR] --> B[Abre la campaña]
  B --> C[Elige creador en la vitrina]
  C --> D[Propone acuerdo: entregables, fechas, honorario]
  D --> E{Creador responde}
  E -- Acepta --> F[Acuerdo ACEPTADO: se asegura el código de atribución]
  E -- Contrapropone --> G[Nueva versión: decide el comercio]
  G --> E2{Comercio responde}
  E2 -- Acepta --> F
  E2 -- Contrapropone --> D
  E2 -- Retira --> X[RETIRADO]
  E -- Rechaza --> R[RECHAZADO]
  F --> H[Ventana abierta: EN_CURSO]
  H --> I[Creador envía entregable]
  I --> J{Comercio revisa}
  J -- Aprueba --> K[Entregable APROBADO]
  J -- Pide cambios --> I
  K --> L{¿Todos aprobados?}
  L -- Sí --> M[Acuerdo CUMPLIDO]
  L -- No --> H
  H -- Vence una fecha sin envío --> V[Entregable VENCIDO]
  V --> N[Comercio marca INCUMPLIDO o extiende plazo]
  M --> Z[Campaña CERRADA al terminar la ventana]
```

BPMN 2.0: [`SSD-COL-001-bpmn/COL-acuerdo.bpmn`](SSD-COL-001-bpmn/COL-acuerdo.bpmn).

## 13. Catálogo de procesos

| ID | Proceso | Subprocesos | Actor que inicia |
|---|---|---|---|
| PR-COL-01 | Gestionar campaña | Crear, editar, abrir, cerrar, cancelar | Comercio |
| PR-COL-02 | Negociar acuerdo | Proponer, contraproponer, aceptar, rechazar, retirar | Comercio / Creador |
| PR-COL-03 | Ejecutar acuerdo | Enviar entregable, aprobar, pedir cambios, vencer, extender plazo | Creador / Comercio / Sistema |
| PR-COL-04 | Cerrar acuerdo | Cumplido, incumplido, cancelado | Sistema / Comercio / Creador |
| PR-COL-05 | Medir | Métricas por campaña y por acuerdo | Comercio / Creador |

## 14. Casos de uso

| ID | Caso | Escenario principal | Alternativos |
|---|---|---|---|
| UC-COL-01 | Crear campaña | El Dueño carga nombre, objetivo y fechas; queda BORRADOR | Fechas inválidas → error |
| UC-COL-02 | Proponer acuerdo | Desde la campaña o desde la vitrina, elige un creador y carga entregables y honorario | Creador sin capacidad activa → no aparece; ya tiene acuerdo vivo en la campaña → 409 |
| UC-COL-03 | Responder propuesta | El creador ve la propuesta en la App y acepta | Rechaza con motivo opcional; contrapropone (D-COL-01) |
| UC-COL-04 | Enviar entregable | El creador pega el link de la publicación | Link inválido → error; fuera de plazo → se acepta y queda marcado como tarde |
| UC-COL-05 | Revisar entregable | El comercio aprueba | Pide cambios con comentario; vence la revisión (D-COL-07) |
| UC-COL-06 | Ver métricas | Ventas, monto y conversiones de la ventana | Sin código → «Sin medición» |
| UC-COL-07 | Cancelar acuerdo | Cualquiera de las partes, con motivo | El comercio no puede cancelar un acuerdo CUMPLIDO |
| UC-COL-08 | Cerrar campaña | Al terminar la ventana, automática o manual | Con acuerdos vivos → se piden cerrar antes (BR-COL-012) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios (Given/When/Then) |
|---|---|---|
| US-COL-01 | Como Dueño, creo una campaña con fechas | Dada una campaña con `hasta < desde`, cuando guardo, entonces veo «La fecha de fin tiene que ser posterior». Dada una válida, queda BORRADOR y aparece en la lista |
| US-COL-02 | Como Dueño, propongo un acuerdo a un creador | Dado un creador con CREADOR activa, cuando envío entregables (≥1) y honorario, entonces el acuerdo queda PROPUESTO v1 y el creador recibe una notificación |
| US-COL-03 | Como creador, acepto una propuesta | Dado un acuerdo PROPUESTO v1 dirigido a mí, cuando acepto v1, entonces queda ACEPTADO, se registra `aceptadoAt` y el comercio recibe una notificación. Si mientras tanto el comercio cambió a v2, aceptar v1 da 409 «La propuesta cambió» |
| US-COL-04 | Como creador, contrapropongo | Cuando cambio fechas u honorario, nace v2 en PROPUESTO y el turno pasa al comercio |
| US-COL-05 | Como creador, envío un entregable | Dada una URL `https` válida, el entregable queda ENVIADO con `enviadoAt` |
| US-COL-06 | Como Dueño, apruebo un entregable | Queda APROBADO; si era el último, el acuerdo pasa a CUMPLIDO y se emite `AgreementFulfilled` |
| US-COL-07 | Como Dueño, veo cuánto vendió la campaña | Los totales son la suma de `AttributionRecord` VIGENTE del código del creador dentro de la ventana, menos sus ajustes |
| US-COL-08 | Como creador, veo solo lo mío | Pedir un acuerdo de otra persona da 404, no 403 (R-RED-005) |

## 16. Reglas de negocio

| ID | Regla | Vinculada a |
|---|---|---|
| BR-COL-001 | Solo se propone a una persona con capacidad **CREADOR ACTIVA** y perfil no suspendido (PRF-001) | UC-COL-02, `POST /campaigns/:id/agreements` |
| BR-COL-002 | Un creador tiene **como máximo un acuerdo vivo** (PROPUESTO, ACEPTADO o EN_CURSO) por campaña | Índice único parcial |
| BR-COL-003 | Las ventanas de dos acuerdos **vivos** del mismo creador en el mismo comercio **no se superponen**, porque comparten código (D-ATR-02). Así cada venta cae en una sola campaña (D-COL-05) | UC-COL-02, US-COL-07 |
| BR-COL-004 | Los términos se versionan. Aceptar exige mandar la **versión** que se acepta (`expectedVersion`) | US-COL-03 |
| BR-COL-005 | El turno alterna: quien hizo la última versión no puede aceptarla | Máquina de estados |
| BR-COL-006 | El honorario es **informativo** (D-RED-02 A). Se guarda en ARS (`Decimal(18,2)`), `>= 0`, o «a convenir». Ningún flujo genera cobros ni pagos | §18 |
| BR-COL-007 | Un acuerdo tiene entre **1 y 20** entregables. Cada fecha límite tiene que caer dentro de la ventana del acuerdo | DTO + servicio |
| BR-COL-008 | La evidencia es una URL `https` de 10 a 500 caracteres. No se descarga ni se previsualiza desde el servidor (evita SSRF) | UC-COL-04 |
| BR-COL-009 | Un entregable sin envío a su fecha límite pasa a **VENCIDO** por un job diario. El comercio puede **extender** el plazo (una vez, D-COL-07) o marcar el acuerdo **INCUMPLIDO** | Job |
| BR-COL-010 | Cuando todos los entregables quedan APROBADOS, el acuerdo pasa a **CUMPLIDO**, y queda así | Servicio |
| BR-COL-011 | Cancelar un acuerdo ACEPTADO o EN_CURSO exige un **motivo** (catálogo + texto). Queda quién canceló: el dato va a REP-001 | UC-COL-07 |
| BR-COL-012 | Una campaña solo se **cierra** cuando sus acuerdos ya terminaron (CUMPLIDO, INCUMPLIDO, CANCELADO, RECHAZADO o RETIRADO). Al pasar `hasta`, el job la cierra si se cumple esto; si no, la marca «por cerrar» | Job |
| BR-COL-013 | Las métricas se **calculan al leer**, desde ATR. COL no guarda copias de montos | US-COL-07 |
| BR-COL-014 | El creador ve de la campaña solo el nombre del comercio, el nombre de la campaña, su ventana, sus términos y **sus** métricas (cantidad y monto, D-ATR-05). Nunca ve otros acuerdos ni compradores | US-COL-08 |
| BR-COL-015 | La conversación del acuerdo es una sola por acuerdo, asociada `CAMPAIGN_AGREEMENT`, y se abre al proponer (D-COL-09) | MSG |
| BR-COL-016 | Toda transición de estado escribe **AuditLog** y **un evento** en la misma transacción (R-RED-015) | §25, §31 |

## 17. Validaciones y excepciones

| Validación | Capa | Mensaje | HTTP |
|---|---|---|---|
| `nombre` 3–80, `objetivo` 0–500 | DTO | «El nombre tiene entre 3 y 80 caracteres» | 400 |
| `desde <= hasta`, ventana ≤ 180 días (D-COL-10) | DTO + servicio | «La campaña dura como máximo 180 días» | 400 |
| Creador sin capacidad o suspendido | Servicio | «Esa persona no está disponible para campañas» | 409 |
| Acuerdo vivo duplicado o superposición (BR-002/003) | Servicio + índice | «Ya hay un acuerdo con ese creador en esas fechas» | 409 |
| `expectedVersion` distinto | Servicio | «La propuesta cambió. Revisala de nuevo» | 409 |
| Transición no permitida | Máquina de estados | «Este acuerdo ya no admite esa acción» | 409 |
| Acuerdo ajeno (creador) o de otro negocio | Servicio | — | **404** |
| URL de evidencia inválida | DTO | «Pegá el link de tu publicación (https)» | 400 |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Campaign {
    +businessId
    +id
    +nombre
    +objetivo
    +desde
    +hasta
    +estado
    +abrir()
    +cerrar()
    +cancelar(motivo)
  }
  class CampaignAgreement {
    +businessId
    +id
    +campaignId
    +creadorUserId
    +estado
    +version
    +turno
    +proponer(terminos)
    +contraproponer(terminos, expectedVersion)
    +aceptar(expectedVersion)
    +rechazar(motivo)
    +retirar()
    +cancelar(por, motivo)
  }
  class AgreementTerms {
    +version
    +desde
    +hasta
    +honorarioTipo
    +honorarioMonto
    +honorarioPorcentaje
    +notas
    +autor
  }
  class Deliverable {
    +id
    +tipo
    +descripcion
    +fechaLimite
    +estado
    +evidenciaUrl
    +enviar(url)
    +aprobar()
    +pedirCambios(comentario)
    +vencer()
  }
  Campaign "1" o-- "0..*" CampaignAgreement
  CampaignAgreement "1" *-- "1..*" AgreementTerms
  CampaignAgreement "1" *-- "1..20" Deliverable
```

## 19. Modelo de datos (conceptual y lógico)

Todo es `PROPUESTO`. Tipos de dueño según R-RED-006: **N** = negocio, **C** = compartido.

| Tabla | Tipo | Clave | Aislamiento |
|---|---|---|---|
| `Campaign` | N | `(businessId, id)` | RLS por `app.business_id` (`EXISTENTE` como patrón) |
| `CampaignAgreement` | C | `(businessId, id)` | RLS por negocio **o** por persona: `businessId = app.business_id OR creadorUserId = app.user_id` (D-COL-11) |
| `AgreementTerms` | C | `(businessId, agreementId, version)` | Igual que el acuerdo |
| `Deliverable` | C | `(businessId, id)` | Igual que el acuerdo |

Claves compuestas y FKs compuestas con `onDelete: Restrict` (R-RED-007, ADR-DAT-020).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Campaign : "tiene"
  Campaign ||--o{ CampaignAgreement : "incluye"
  User ||--o{ CampaignAgreement : "creador"
  CampaignAgreement ||--|{ AgreementTerms : "versiones"
  CampaignAgreement ||--|{ Deliverable : "compromete"
  AttributionCode ||--o{ CampaignAgreement : "mide (opcional)"
  Campaign {
    string businessId PK "FK Empresa"
    string id PK "uuid"
    string nombre "3-80"
    string objetivo "0-500, nullable"
    date desde
    date hasta "desde <= hasta, max 180 dias"
    string estado "BORRADOR|ABIERTA|POR_CERRAR|CERRADA|CANCELADA"
    string creadoPorUsuarioId FK "Usuario"
    datetime createdAt
    datetime updatedAt
  }
  CampaignAgreement {
    string businessId PK
    string id PK
    string campaignId FK "(businessId, campaignId)"
    string creadorUserId FK "User (R-RED-002)"
    string codeId FK "AttributionCode, nullable"
    string estado "PROPUESTO|ACEPTADO|EN_CURSO|CUMPLIDO|INCUMPLIDO|RECHAZADO|RETIRADO|CANCELADO"
    int version "version vigente de los terminos"
    string turno "COMERCIO|CREADOR"
    datetime aceptadoAt "nullable"
    string canceladoPor "COMERCIO|CREADOR|PLATAFORMA, nullable"
    string motivoCodigo "nullable"
    string motivoTexto "0-300, nullable"
    string conversationId "nullable (MSG)"
    datetime createdAt
    datetime updatedAt
  }
  AgreementTerms {
    string businessId PK
    string agreementId PK
    int version PK
    date desde
    date hasta
    string honorarioTipo "FIJO|POR_VENTA|MIXTO|A_CONVENIR"
    decimal honorarioMonto "18,2 >= 0, nullable"
    decimal honorarioPorcentaje "5,2 0-100, nullable"
    string notas "0-1000"
    string autor "COMERCIO|CREADOR"
    datetime createdAt
  }
  Deliverable {
    string businessId PK
    string id PK
    string agreementId FK
    int orden "1-20"
    string tipo "POST|HISTORIA|VIDEO|RESENA|OTRO"
    string descripcion "3-300"
    date fechaLimite
    int extensiones "0-1"
    string estado "PENDIENTE|ENVIADO|CAMBIOS_PEDIDOS|APROBADO|VENCIDO"
    string evidenciaUrl "https, nullable"
    string comentarioRevision "0-500, nullable"
    datetime enviadoAt
    datetime revisadoAt
  }
```

**Restricciones en la base (`PROPUESTO`):**
- CHECK de cada enum de texto, igual que `Pago_medio_catalogo` (`EXISTENTE`, #578).
- CHECK `desde <= hasta`.
- CHECK `honorarioMonto >= 0`.
- CHECK `honorarioPorcentaje BETWEEN 0 AND 100`.
- Índice único parcial `(businessId, campaignId, creadorUserId) WHERE estado IN ('PROPUESTO','ACEPTADO','EN_CURSO')`, que implementa BR-COL-002.
- La superposición de BR-COL-003 se valida en el servicio, dentro de una transacción `SERIALIZABLE`, igual que en la confirmación de pedidos (`EXISTENTE`, SV6-H-10b).

**Deliberadamente no se crean:**
- ninguna tabla de pagos ni de saldos (STL-001);
- ninguna tabla de métricas (BR-COL-013).

## 21. Estados y transiciones

### 21.1 Campaña

```mermaid
stateDiagram-v2
  [*] --> BORRADOR
  BORRADOR --> ABIERTA: abrir (Dueño/Admin)
  BORRADOR --> CANCELADA: cancelar
  ABIERTA --> POR_CERRAR: job, pasó "hasta" con acuerdos vivos
  ABIERTA --> CERRADA: cerrar (sin acuerdos vivos) / job
  POR_CERRAR --> CERRADA: último acuerdo termina
  ABIERTA --> CANCELADA: cancelar (cancela propuestas pendientes)
  CERRADA --> [*]
  CANCELADA --> [*]
```

### 21.2 Acuerdo

```mermaid
stateDiagram-v2
  [*] --> PROPUESTO: comercio propone v1
  PROPUESTO --> PROPUESTO: contrapropuesta (v+1, cambia turno)
  PROPUESTO --> ACEPTADO: acepta la parte con turno
  PROPUESTO --> RECHAZADO: rechaza el creador
  PROPUESTO --> RETIRADO: retira el comercio
  ACEPTADO --> EN_CURSO: job / llega "desde"
  ACEPTADO --> CANCELADO: cualquiera, con motivo
  EN_CURSO --> CUMPLIDO: último entregable aprobado
  EN_CURSO --> INCUMPLIDO: comercio, con entregable vencido
  EN_CURSO --> CANCELADO: cualquiera, con motivo
  CUMPLIDO --> [*]
  INCUMPLIDO --> [*]
  RECHAZADO --> [*]
  RETIRADO --> [*]
  CANCELADO --> [*]
```

| Transición | Actor | Condición | Efectos | Evento |
|---|---|---|---|---|
| → PROPUESTO v1 | Comercio (`CAMPAIGNS_MANAGE`) | Campaña ABIERTA; BR-001/002/003 | Crea v1, entregables y conversación | `AgreementProposed` |
| PROPUESTO → PROPUESTO v+1 | Parte con turno | `expectedVersion` = vigente | Nueva versión; cambia turno | `AgreementCounterProposed` |
| PROPUESTO → ACEPTADO | Parte con turno | `expectedVersion` = vigente | `aceptadoAt`; asegura el código (D-COL-06) | `AgreementAccepted` |
| PROPUESTO → RECHAZADO | Creador | — | Motivo opcional | `AgreementRejected` |
| PROPUESTO → RETIRADO | Comercio | — | — | `AgreementWithdrawn` |
| ACEPTADO → EN_CURSO | Sistema | `hoy >= desde` | — | `AgreementStarted` |
| EN_CURSO → CUMPLIDO | Sistema | Todos los entregables APROBADO | — | `AgreementFulfilled` |
| EN_CURSO → INCUMPLIDO | Comercio | Al menos un entregable VENCIDO | Motivo | `AgreementBreached` |
| ACEPTADO/EN_CURSO → CANCELADO | Comercio, creador o plataforma | Motivo (BR-011) | `canceladoPor` | `AgreementCancelled` |

### 21.3 Entregable

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE
  PENDIENTE --> ENVIADO: creador envía link
  PENDIENTE --> VENCIDO: job, pasó fechaLimite
  VENCIDO --> PENDIENTE: comercio extiende (1 vez)
  VENCIDO --> ENVIADO: creador envía tarde (queda marcado)
  ENVIADO --> APROBADO: comercio aprueba
  ENVIADO --> CAMBIOS_PEDIDOS: comercio pide cambios
  CAMBIOS_PEDIDOS --> ENVIADO: creador reenvía
  APROBADO --> [*]
```

## 22. Arquitectura C4

```mermaid
C4Context
  title Colaboraciones — contexto
  Person(com, "Comercio", "Dueño / Admin / Encargado en el panel")
  Person(cre, "Creador", "Persona con capacidad CREADOR en la App Cliente")
  System(ws, "Wapsell", "Monolito NestJS + Postgres")
  System_Ext(red, "Red social externa", "Instagram, TikTok… (solo un link)")
  Rel(com, ws, "Crea campañas, propone, aprueba")
  Rel(cre, ws, "Responde, entrega")
  Rel(cre, red, "Publica")
```

```mermaid
C4Container
  title Colaboraciones — contenedores
  Person(com, "Comercio")
  Person(cre, "Creador")
  Container(panel, "Panel web", "Remix", "Tab Red > Campañas")
  Container(app, "App Cliente", "PWA / Android TWA", "Mis colaboraciones")
  Container(api, "API", "NestJS", "Módulo collaborations")
  ContainerDb(db, "PostgreSQL", "RLS por negocio y por persona")
  Rel(com, panel, "usa")
  Rel(cre, app, "usa")
  Rel(panel, api, "HTTPS, sesión de trabajo")
  Rel(app, api, "HTTPS, sesión de persona")
  Rel(api, db, "Prisma, forCompany / forPerson")
```

```mermaid
C4Component
  title collaborations — componentes
  Container_Boundary(api, "API") {
    Component(cc, "CampaignsController", "REST /campaigns (panel)")
    Component(mc, "MyAgreementsController", "REST /me/collaborations (persona)")
    Component(svc, "AgreementService", "Máquina de estados + versiones")
    Component(job, "CollaborationsJob", "Cron diario: vencer, iniciar, cerrar")
    Component(met, "CampaignMetricsQuery", "Lee AttributionReadPort")
    Component(pub, "OutboxWriter", "Eventos collaborations.*")
  }
  Rel(cc, svc, "usa")
  Rel(mc, svc, "usa")
  Rel(job, svc, "usa")
  Rel(cc, met, "usa")
  Rel(mc, met, "usa")
  Rel(svc, pub, "misma transacción")
```

## 23. Arquitectura backend

- **Módulo** `apps/api/src/collaborations/` (`PROPUESTO`):
  - `campaigns.controller.ts` (panel);
  - `my-agreements.controller.ts` (persona);
  - `agreement.service.ts`;
  - `agreement-state.ts` (tabla de transiciones pura, con test unitario por transición);
  - `campaign-metrics.query.ts`;
  - `collaborations.job.ts`;
  - `ports/`.
- **Panel:** `CompanyScopedPrismaService.forCompany(businessId)` (`EXISTENTE`). El `businessId` sale de la sesión, nunca del body (R-RED-008).
- **Creador:** `PersonScopedPrismaService.forPerson(userId)` (`PROPUESTO` en PRF-001). Con D-COL-11 = A, la política de las tablas C deja ver las filas donde `creadorUserId = app.user_id`.
- **Concurrencia:** cada transición hace `updateMany` con `where: { id, estado, version }` y exige `count = 1`. Si no, devuelve 409. Es el mismo patrón que `ensureBuyerPerson` (`EXISTENTE`, #585).
- **Sin imports del ERP** (R-RED-011). Se usan puertos:
  - `CreatorAvailabilityPort` (PRF/CRE);
  - `AttributionCodePort.ensureForPair(tx, businessId, creadorUserId)`;
  - `AttributionReadPort.totals(businessId, codeId, desde, hasta)`;
  - `ConversationPort.openForAgreement(...)`.
- **Job diario:** usa el cliente de sistema, porque recorre negocios. Se agrega a `system-client-allowlist.json` con justificación (R-RED-010). Es idempotente: cada transición vuelve a comprobar el estado.

## 24. APIs, DTOs y contratos

Todos `PROPUESTO`. Montos como string decimal y fechas en ISO-8601.

**Panel** (sesión de trabajo + `CanonicalPermission`):

| Método y ruta | Permiso | Request | Respuesta |
|---|---|---|---|
| `GET /campaigns?estado=&q=&page=` | CAMPAIGNS_VIEW | — | `{ items: CampaignSummary[], total }` |
| `POST /campaigns` | CAMPAIGNS_MANAGE | `{ nombre, objetivo?, desde, hasta }` | 201 `Campaign` |
| `PATCH /campaigns/:id` | CAMPAIGNS_MANAGE | campos editables (solo BORRADOR/ABIERTA) | `Campaign` |
| `POST /campaigns/:id/abrir` · `/cerrar` · `/cancelar` | CAMPAIGNS_MANAGE | `{ motivo? }` | `Campaign` |
| `GET /campaigns/:id` | CAMPAIGNS_VIEW | — | `CampaignDetail` (acuerdos + métricas) |
| `POST /campaigns/:id/agreements` | CAMPAIGNS_MANAGE | `ProposeAgreementDto` | 201 `Agreement` |
| `POST /agreements/:id/contrapropuesta` | CAMPAIGNS_MANAGE | `{ expectedVersion, terminos }` | `Agreement` |
| `POST /agreements/:id/aceptar` · `/retirar` · `/cancelar` · `/incumplido` | CAMPAIGNS_MANAGE | `{ expectedVersion }` / `{ motivoCodigo, motivoTexto? }` | `Agreement` |
| `POST /deliverables/:id/aprobar` · `/pedir-cambios` · `/extender` | CAMPAIGNS_APPROVE_DELIVERABLES | `{ comentario? }` / `{ nuevaFecha }` | `Deliverable` |

**Persona** (sesión de persona, App Cliente):

| Método y ruta | Request | Respuesta |
|---|---|---|
| `GET /me/collaborations?estado=` | — | `MyAgreementSummary[]` |
| `GET /me/collaborations/:id` | — | `MyAgreementDetail` (BR-COL-014) |
| `POST /me/collaborations/:id/aceptar` · `/rechazar` · `/contrapropuesta` · `/cancelar` | `{ expectedVersion }` / `{ motivo? }` / `{ expectedVersion, terminos }` / `{ motivoCodigo, motivoTexto? }` | `MyAgreementDetail` |
| `POST /me/deliverables/:id/enviar` | `{ evidenciaUrl, nota? }` | `Deliverable` |

**DTO principal:**

```ts
// PROPUESTO
type ProposeAgreementDto = {
  creadorUserId: string;          // el comercio lo toma de la vitrina (CRE)
  terminos: {
    desde: string; hasta: string; // dentro de la ventana de la campaña
    honorarioTipo: 'FIJO' | 'POR_VENTA' | 'MIXTO' | 'A_CONVENIR';
    honorarioMonto?: string;      // "15000.00", >= 0
    honorarioPorcentaje?: string; // "10.00", 0-100
    notas?: string;               // <= 1000
  };
  entregables: { tipo: 'POST' | 'HISTORIA' | 'VIDEO' | 'RESENA' | 'OTRO';
                 descripcion: string; fechaLimite: string }[]; // 1..20
};
type CampaignMetrics = {
  ventas: number; montoAtribuido: string; reversiones: string; neto: string;
  porAcuerdo: { agreementId: string; ventas: number; neto: string }[];
  medicion: 'ACTIVA' | 'SIN_CODIGO';
};
```

**Errores:** 400 (validación), 401, 403 (falta permiso en el panel), **404** (recurso ajeno), 409 (estado, versión o superposición).

## 25. Eventos

Sobre del evento v1 de SSD-RED-000 §9. Sin datos personales (R-RED-019). Los IDs van como `entity_id`; `tenant_id = businessId` y `owner_user_id = creadorUserId`.

| Evento | Cuándo | Payload (además del sobre) | Consumidores |
|---|---|---|---|
| `collaborations.CampaignCreated` / `CampaignOpened` / `CampaignClosed` / `CampaignCancelled` | Cada transición de campaña | `campaignId, desde, hasta, estado` | PI, BST |
| `collaborations.AgreementProposed` / `AgreementCounterProposed` | Nueva versión | `agreementId, campaignId, version, autor, honorarioTipo, entregables(n)` | PI, Notificaciones |
| `collaborations.AgreementAccepted` | Aceptación | `agreementId, version, codeId?` | STL, REP, PI, Notificaciones |
| `collaborations.AgreementRejected` / `AgreementWithdrawn` | — | `agreementId, motivoCodigo?` | PI |
| `collaborations.AgreementStarted` | Llega `desde` | `agreementId` | PI |
| `collaborations.DeliverableSubmitted` / `DeliverableApproved` / `DeliverableChangesRequested` / `DeliverableOverdue` | — | `agreementId, deliverableId, tarde: bool` | REP, PI, Notificaciones |
| `collaborations.AgreementFulfilled` / `AgreementBreached` / `AgreementCancelled` | Cierre | `agreementId, canceladoPor?, motivoCodigo?` | STL, REP, PI |
| `collaborations.CampaignListViewed` / `CampaignViewed` / `AgreementViewed` / `DeliverableReviewOpened` (D-COL-12 B) | Al abrir V01, V03, V05/V08 o V06 | `campaignId?, agreementId?, superficie: panel\|app-cliente` | **Solo PI** |

## 26. Arquitectura frontend

- **Panel:**
  - rutas `_business.panel.red.campanas*.tsx`, dentro del ítem «Red», en la tab **Campañas** (D-RED-13b, CRE-001);
  - layout según el skill `panel-layout`: `PageHeader`, `SectionTabs`, `KpiCards`, `FilterBar` y tabla con `<thead>`.
- **App Cliente:**
  - rutas `_customer.colaboraciones*.tsx`;
  - se entra desde **Perfil → Mis colaboraciones**, visible solo si la capacidad CREADOR está activa;
  - la barra de 5 ítems (D01) no cambia.
- **Datos:** los `loader` y `action` de Remix llaman a la API. Los tokens quedan en el servidor de Remix (`EXISTENTE`, `buyer-session.server`).
- **Estados de pantalla comunes:** cargando (skeleton), vacío (con CTA), error (alerta con reintentar) y éxito (`<output>` con el mensaje).

## 27. Especificación de vistas

### COL-V01 — Campañas (panel, principal)
- **Proceso:** PR-COL-01, PR-COL-05.
- **Actor:** Dueño, Admin y Encargado (`CAMPAIGNS_VIEW`).
- **Entrada:** sidebar «Red» → tab «Campañas».
- **Layout:** encabezado «RED · Campañas», con el botón «Nueva campaña» (`CAMPAIGNS_MANAGE`).
- **KPIs (4):** campañas activas, acuerdos en curso, ventas atribuidas del mes y entregables por revisar.
- **Filtros:** estado y búsqueda.
- **Tabla:** nombre, fechas, estado (`StatusPill`), acuerdos (n), ventas, neto y acción «Ver».
- **Vacío:** «Todavía no tenés campañas. Creá una y proponésela a un creador.» + CTA.
- **Endpoints:** `GET /campaigns`.
- **Eventos PI:** `collaborations.CampaignListViewed` (D-COL-12 B).
- **Responsive:** en pantallas de menos de 768 px la tabla pasa a tarjetas.
- **Accesibilidad:** la tabla tiene `<caption>` y los KPI usan `aria-label` con su valor.
- **Criterios de aceptación:** sin permiso de gestión no aparece el botón; los totales coinciden con la suma de las filas.

### COL-V02 — Nueva / editar campaña (panel, drawer)
- **Campos:** nombre, objetivo, desde y hasta (date pickers).
- **Validaciones:** las de §17, en vivo.
- **Acciones:** «Guardar borrador» y «Guardar y abrir».
- **Flujo:** Guardar → validación del frontend → `POST /campaigns` → BR (fechas) → persistencia BORRADOR → 201 → cierra el drawer y muestra un toast → evento `CampaignCreated` (más `CampaignOpened` si se eligió abrir).
- **Error:** el mensaje del servidor aparece junto al campo.

### COL-V03 — Detalle de campaña (panel)
- **Secciones:**
  - encabezado con estado y acciones (abrir, cerrar, cancelar, con confirmación en el modal propio de la página: no se usa `confirm()`);
  - **Métricas** (ventas, monto, reversiones y neto; o «Sin medición» cuando no hay código);
  - **Acuerdos** (tabla: creador con @alias y foto, versión, turno, estado, entregables aprobados sobre el total, neto);
  - botón «Proponer a un creador».
- **Endpoints:** `GET /campaigns/:id`.
- **Estados deshabilitados:**
  - «Proponer» deshabilitado si la campaña no está ABIERTA;
  - «Cerrar» deshabilitado mientras haya acuerdos vivos (con un tooltip que explica BR-012).

### COL-V04 — Proponer acuerdo (panel, drawer)
- **Pasos:**
  1. elegir creador: buscador de la vitrina (CRE), que solo muestra los disponibles;
  2. términos: fechas, honorario y notas, con la leyenda «Wapsell no cobra ni paga este honorario: lo arreglan entre ustedes»;
  3. entregables: lista editable, de 1 a 20;
  4. resumen y «Enviar propuesta».
- **Flujo:** `POST /campaigns/:id/agreements` → BR-001/002/003 → crea v1, entregables y conversación → 201 → la fila aparece en COL-V03 → `AgreementProposed`.
- **Errores:** 409 por superposición, con las fechas en conflicto.

### COL-V05 — Acuerdo (panel, detalle)
- **Contenido:**
  - términos vigentes y el historial de versiones con su autor;
  - lista de entregables con estado, evidencia (link externo con `rel="noopener noreferrer"`) y acciones aprobar, pedir cambios o extender;
  - botón «Abrir chat»;
  - métricas de este acuerdo.
- **Acciones según el turno:** «Aceptar contrapropuesta», «Contraproponer» o «Retirar».
- **Acciones en curso:** «Marcar incumplido» (solo con algún entregable vencido) y «Cancelar» (con motivo).
- **Endpoints:** §24, panel.
- **Eventos:** los de §25 según la acción.

### COL-V06 — Revisar entregable (panel, drawer)
- **Muestra:** tipo, descripción, fecha límite, evidencia, la marca «Entregado tarde» si corresponde, y el comentario.
- **Acciones:** «Aprobar» y «Pedir cambios» (con comentario obligatorio de 3 a 500 caracteres).
- **Resultado:** al aprobar el último entregable aparece el aviso «Acuerdo cumplido» y el estado del acuerdo se actualiza.

### COL-V07 — Mis colaboraciones (App Cliente)
- **Actor:** creador.
- **Entrada:** Perfil → «Mis colaboraciones», con una insignia que cuenta las que tienen el turno del creador.
- **Layout:** dos pestañas, **Propuestas** (el turno es mío) y **En curso / historial**.
- **Tarjeta:** logo y nombre del comercio, campaña, fechas, honorario (o «a convenir»), estado y próximo vencimiento.
- **Vacío:** «Cuando un comercio te proponga una campaña, la vas a ver acá.»
- **Endpoint:** `GET /me/collaborations`.

### COL-V08 — Propuesta / acuerdo (App Cliente)
- **Muestra:** los términos, los entregables y, si existe, la versión anterior tachada.
- **Acciones con turno:** «Aceptar», «Contraproponer» (formulario de fechas, honorario y notas) y «Rechazar» (motivo opcional).
- **Acciones con el acuerdo aceptado:** «Cancelar» (con motivo y confirmación en página) y «Abrir chat».
- **Métricas propias:** cantidad y monto (D-ATR-05).
- **Flujo de aceptar:** tocar «Aceptar» → `POST /me/collaborations/:id/aceptar {expectedVersion}` → BR-004/005 → ACEPTADO y código asegurado → 200 → el estado cambia y aparece el aviso «Listo, quedó aceptado» → `AgreementAccepted`.
- **409 «La propuesta cambió»:** se recarga y se muestra la versión nueva.

### COL-V09 — Enviar entregable (App Cliente, hoja inferior)
- **Campos:** link de la publicación (`type="url"`, `inputmode="url"`) y una nota opcional.
- **Validación:** `https://` y largo correcto.
- **Flujo:** `POST /me/deliverables/:id/enviar` → ENVIADO → aviso «Le avisamos al comercio» → `DeliverableSubmitted`.
- **Accesibilidad:** el foco va al campo, con mensajes de error asociados (`aria-describedby`).

### 27.1 Mapa de navegación

```mermaid
flowchart LR
  subgraph Panel
    R[Red] --> V01[COL-V01 Campañas]
    V01 --> V02[COL-V02 Nueva campaña]
    V01 --> V03[COL-V03 Detalle]
    V03 --> V04[COL-V04 Proponer]
    V03 --> V05[COL-V05 Acuerdo]
    V05 --> V06[COL-V06 Revisar entregable]
    V05 --> CH1[Chat]
  end
  subgraph App Cliente
    P[Perfil] --> V07[COL-V07 Mis colaboraciones]
    V07 --> V08[COL-V08 Propuesta/acuerdo]
    V08 --> V09[COL-V09 Enviar entregable]
    V08 --> CH2[Chat]
  end
```

### 27.2 User journey

```mermaid
journey
  title Primera campaña de un comercio con una creadora
  section Comercio
    Crea la campaña: 4: Dueño
    Elige creadora en la vitrina: 4: Dueño
    Propone acuerdo: 3: Dueño
  section Creadora
    Recibe aviso y revisa: 4: Creadora
    Contrapropone honorario: 3: Creadora
  section Comercio
    Acepta la contrapropuesta: 4: Dueño
  section Ejecución
    Creadora publica y pega el link: 4: Creadora
    Comercio aprueba: 5: Dueño
    Ve ventas de la campaña: 5: Dueño
```

### 27.3 Secuencia crítica: aceptar con control de versión

```mermaid
sequenceDiagram
  participant A as App Cliente
  participant API as collaborations
  participant DB as PostgreSQL
  participant ATR as AttributionCodePort
  A->>API: POST /me/collaborations/:id/aceptar {expectedVersion: 2}
  API->>DB: BEGIN (forPerson)
  API->>DB: updateMany where id, estado=PROPUESTO, version=2, turno=CREADOR
  alt count = 0
    API-->>A: 409 La propuesta cambió
  else count = 1
    API->>ATR: ensureForPair(tx, businessId, creadorUserId)
    ATR-->>API: codeId (o null si D-COL-06 B)
    API->>DB: AuditLog + ProcessOutbox(AgreementAccepted)
    API->>DB: COMMIT
    API-->>A: 200 MyAgreementDetail
  end
```

## 28. Process Intelligence

**Caso** = el acuerdo (`process_instance_id = agreementId`). La campaña es el proceso padre (`correlation_id = campaignId`).

| Campo del contrato canónico | Valor |
|---|---|
| `tenant_id` | businessId |
| `process_id` | `collaborations.agreement` |
| `process_version` | 1 |
| `activity_id` | Nombre del evento (§25) |
| `entity_type` / `entity_id` | `CampaignAgreement` / `Deliverable` + id |
| `previous_state` / `current_state` | Estados de §21 |
| `actor_id` | Usuario o User (nunca el email) |
| `causation_id` | `event_id` que la disparó (por ejemplo el job) |
| `source` | `panel` · `app-cliente` · `job` · `plataforma` |

**Análisis:**
- días de propuesta a aceptación;
- cantidad de contrapropuestas (variantes);
- entregables a tiempo frente a tardíos;
- tiempo de revisión del comercio;
- tasa de incumplimiento y de cancelación por parte;
- neto atribuido por campaña y por día de ventana.

**Eventos de vista (D-COL-12 B):**
- Se registran como **actividades del mismo caso**, pero con la marca `activity_type = VIEW`. Así el análisis puede incluirlas (por ejemplo, «cuántas veces abrió la propuesta antes de aceptar») o filtrarlas para el conformance, que solo usa los hechos de negocio.
- No llevan datos personales (R-RED-019) y van por el outbox, igual que los demás.
- Para no inflar el volumen, se registra como máximo **una vista por actor, por entidad y por 10 minutos**: se deduplica por `(actor_id, entity_id, ventana)` antes de escribir.
- No pasan por AuditLog: no son cambios.
- Una vista nunca bloquea la pantalla: si falla el registro, la vista se muestra igual y se registra la falla.

**Process mining:**
- se reconstruye el AS-IS desde los eventos y se compara con [`COL-acuerdo.bpmn`](SSD-COL-001-bpmn/COL-acuerdo.bpmn);
- conformance: aceptaciones sin turno o entregables aprobados sin envío deberían dar 0;
- cuellos de botella: revisiones de más de 3 días.

**Data mining:**
- asociación entre el tipo de entregable y el neto atribuido. Es correlación, no causalidad.
- **No** se calculan puntajes sobre personas en este módulo: es tarea de REP-001, con su propia decisión ética.

**Visualización:**
- en COL-V03 y COL-V05 solo se muestran los totales de la campaña y del acuerdo;
- los tableros de proceso viven en el módulo PI.

**Gobierno:**
- idempotencia por `event_id`;
- orden por `entity_id`;
- eventos tardíos ordenados por `occurred_at`;
- retención según D-RED-16;
- reprocesamiento desde el outbox.

## 29. Seguridad y aislamiento

- Las tablas N y C llevan RLS:
  - `Campaign` por negocio;
  - las C por negocio **o** por la persona creadora (D-COL-11).
- Test obligatorio en `shadow` y `enforce`: el negocio A no ve las campañas del B; el creador X no ve los acuerdos del creador Y (404).
- `businessId` siempre sale de la sesión o del recurso (R-RED-008).
- El creador no puede tocar campos del comercio (estado de campaña, aprobación) ni a la inversa.
- Las URLs de evidencia nunca se descargan en el servidor (SSRF) y se muestran con `rel="noopener noreferrer"`.
- Las notas y los motivos son texto plano: React los escapa y no se renderiza HTML.
- Hay límite de propuestas por negocio por hora (D-COL-10), contra el spam a creadores.

## 30. Integridad transaccional y concurrencia

- Cada transición ocurre en **una** transacción: actualización condicional (estado y versión), AuditLog y outbox.
- Las propuestas validan BR-003 (superposición) en `SERIALIZABLE`. Si hay conflicto de serialización, se reintenta igual que en `retryOnConflict` (`EXISTENTE`).
- El job es idempotente: `updateMany ... where estado = 'PENDIENTE' and fechaLimite < hoy`.
- Una falla de COL nunca afecta una venta: COL no participa de la transacción de venta (R-RED-014).

## 31. Auditoría y trazabilidad

**AuditLog** (`EXISTENTE` como mecanismo): `CAMPANA_CREADA`, `CAMPANA_ABIERTA`, `CAMPANA_CERRADA`, `CAMPANA_CANCELADA`, `ACUERDO_PROPUESTO`, `ACUERDO_CONTRAPROPUESTO`, `ACUERDO_ACEPTADO`, `ACUERDO_RECHAZADO`, `ACUERDO_RETIRADO`, `ACUERDO_CANCELADO`, `ACUERDO_INCUMPLIDO`, `ENTREGABLE_APROBADO`, `ENTREGABLE_CAMBIOS`, `ENTREGABLE_EXTENDIDO`.

Las versiones de `AgreementTerms` son inmutables: son el historial de «quién propuso qué».

## 32. Observabilidad y métricas

- **Métricas Prometheus** (`EXISTENTE` como stack):
  - `collaborations_transitions_total{evento}`;
  - `collaborations_conflicts_total{motivo=version|superposicion}`;
  - `collaborations_job_duration_seconds`.
- **Logs estructurados:** IDs y estado, sin texto libre de notas ni URLs (R-RED-019).
- **Alertas:** el job no corrió en 26 h; más de 5 % de 409 por versión en un día.

## 33. Requisitos no funcionales

| ID | Requisito |
|---|---|
| NFR-COL-01 | `GET /campaigns` p95 < 300 ms con 200 campañas por negocio |
| NFR-COL-02 | Métricas de una campaña p95 < 500 ms. Se agregan en SQL sobre `AttributionRecord` con índice `(businessId, codeId, createdAt)` (ATR) |
| NFR-COL-03 | App Cliente usable en 360 px; acciones a un toque; textos en español rioplatense |
| NFR-COL-04 | Accesibilidad WCAG 2.1 AA en las vistas de §27 |
| NFR-COL-05 | Sin dependencia nueva de terceros |

## 34. Testing y QA

| Nivel | Qué |
|---|---|
| Unitario | `agreement-state.ts`: cada transición válida e inválida, el turno y la versión |
| Integración (DB tipo CI, `shadow` + `enforce`) | Ciclo completo; contrapropuesta con versión vieja → 409; superposición → 409; aislamiento entre negocios y entre creadores (404); job: vencer, iniciar y cerrar, de forma idempotente; métricas = suma de ATR menos los ajustes; «venta sin Red», donde una venta funciona aunque COL falle |
| Frontend (vitest `--pool=vmThreads`) | Estados vacío, error y deshabilitado de V01, V03 y V08; aceptar con 409 recarga la propuesta |
| E2E | Comercio propone → creador acepta en la App → envía link → comercio aprueba → CUMPLIDO |
| Sonar | Sin contraseñas en texto, `.sort()` con comparador, tablas con `<thead>` (patrones conocidos) |

## 35. UAT

- [ ] Un Dueño crea una campaña, propone a una creadora de prueba y la ve aceptar desde un Android.
- [ ] La creadora contrapropone el honorario y el Dueño acepta la versión 2.
- [ ] Una venta con el código de la creadora, dentro de la ventana, aparece en las métricas de la campaña. Una fuera de la ventana, no.
- [ ] Un entregable vencido se puede extender una vez.
- [ ] El Encargado puede aprobar entregables pero no crear campañas (según D-COL-04).
- [ ] Ningún texto sugiere que Wapsell cobra o paga el honorario.

## 36. Migración y compatibilidad

- Tablas nuevas, sin cambios en las existentes.
- Agrega el valor `CAMPAIGN_AGREEMENT` a la asociación de conversaciones (MSG). Se coordina con el participante «persona externa» de CRE-001, en la misma migración o en una anterior.
- Permisos nuevos sembrados por migración, con su asignación a roles según D-COL-04.
- Rollback: borrar las tablas nuevas y los permisos. No hay datos previos.
- Se lanza detrás de un flag por negocio (`red.campanas`) hasta la UAT.

**Estado (2027-01-02): tablas implementadas** (`20270123010000_colaboraciones`) **y API implementada** (`apps/api/src/collaborations/`)**, y pantallas del panel y de la App Cliente implementadas**. Precisiones al programarlo, a confirmar por el Owner al revisar el PR:

- La clave de cada tabla es `id`, con único `(businessId, id)` para las FKs compuestas, como en Atribución. `AgreementTerms` usa `(businessId, agreementId, version)`.
- D-COL-11 A se aplica con políticas separadas: el creador **lee y responde** sus acuerdos, agrega versiones con autor `CREADOR` y envía sus entregables. No puede crear acuerdos ni entregables, borrar nada, ni leer la campaña: el servicio le muestra solo lo que dice BR-COL-014.
- Las versiones de los términos no se editan ni se borran, tampoco desde el negocio (`grants.sql`).
- El largo máximo de 180 días (D-COL-10) y que las ventanas no se superpongan (BR-COL-003) se validan en el servicio, no en la base.
- El valor `CAMPAIGN_AGREEMENT` se agrega con el chat del acuerdo (D-COL-09), sin la columna `conversationId`; los permisos, con la API.

**Precisiones de la API**, también a confirmar por el Owner:

- Las rutas siguen el patrón de Atribución: `/red/campanas`, `/red/acuerdos/:id` y `/red/entregables/:id` para el panel; `/red/creador/colaboraciones` y `/red/creador/entregables/:id/enviar` para el creador. El comercio nombra al creador por su **alias**, nunca por su id.
- Proponer respeta «acepta propuestas» de la vitrina (BR-CRE-008): si el creador lo tiene apagado, responde 409.
- **Código al aceptar (D-COL-06 A):** se usa el que el par ya tiene; si estaba propuesto, queda activo; si no hay, se crea uno con el alias del creador. Uno pausado por el comercio sigue pausado.
- Si la fecha de inicio ya llegó al aceptar, el acuerdo pasa directo a EN_CURSO.
- **BR-COL-003** también cuenta los acuerdos CUMPLIDOS (su código sigue midiendo hasta el último día) y los cortados antes, hasta el día en que se cortaron. Así ninguna venta cae en dos campañas.
- **Motivos de BR-COL-011:** cambio de planes, falta de respuesta, desacuerdo u otro (con texto).
- **Extender (D-COL-07 A):** el nuevo plazo va de hoy a 30 días y puede pasar el final del acuerdo, porque muchas fechas límite caen ese mismo día. La ventana que mide ventas no se mueve.
- Una contrapropuesta cambia fechas, honorario y notas, no las publicaciones. Las fechas límite tienen que seguir dentro de las nuevas fechas.
- Cancelar una campaña retira las propuestas sin responder; los acuerdos ya aceptados se cancelan antes, uno por uno y con motivo.
- «Entregado tarde» se decide con el primer envío, no con los reenvíos por cambios.
- La `nota` de `enviar` no se implementó: no tiene columna.
- El control del calendario corre cada 10 minutos en lugar de una vez por día. No se guarda ninguna marca: busca lo que falta hacer.
- Los eventos de §25 y las métricas de §32 esperan el paso D; mientras tanto, cada transición queda en AuditLog.

**Precisiones de las pantallas**, también a confirmar por el Owner:

- Rutas: `/panel/campanas` y `/panel/campanas/:id` en el panel; `/cuenta/red/colaboraciones` y `/cuenta/red/colaboraciones/:id` en la App Cliente, junto a «Mis códigos y ventas». El acuerdo (COL-V05) y la revisión (COL-V06) se abren al costado del detalle de la campaña, no en un drawer.
- COL-V01 suma un quinto indicador, «Propuestas por responder».
- Las acciones que no se deshacen se confirman en la página, desplegando la acción.
- COL-V04 es un solo formulario: el creador se elige por alias, con los favoritos que aceptan propuestas como sugerencia. Falta la foto del creador en la tabla de COL-V03.
- En el celular, la tabla se desliza de costado, como en el resto del panel.
- **Sin flag `red.campanas`:** publicar las pantallas las habilita para todos los negocios.

**Precisiones de los avisos**, también a confirmar por el Owner:

- Se avisa a la otra parte, por el navegador (si activó los avisos) y por email, cuando hay propuesta, contrapropuesta, aceptación, publicación enviada, cambios pedidos, publicación aprobada, acuerdo cumplido o plazo vencido (este último, a las dos partes).
- Se suman la cancelación y el incumplimiento, que §25 no listaba, para que nadie siga trabajando en algo que terminó. Rechazar, retirar y extender el plazo no avisan.
- **En el negocio:** el aviso al navegador llega a quienes pueden actuar (`CAMPAIGNS_APPROVE_DELIVERABLES` para revisar, `CAMPAIGNS_MANAGE` para lo demás). El email va a quien creó la campaña; si ya no está o perdió el permiso, a los demás que lo tienen.
- **Al creador:** el email va solo a una dirección confirmada. Como en Atribución, hay a lo sumo un aviso de propuesta por día de cada negocio; las demás se ven en «Mis colaboraciones».
- Los comentarios, las notas y los motivos no viajan en el aviso: se leen en Wapsell.
- Salen después de guardar el cambio y pueden perderse: no hay reintento hasta que exista el outbox.

**Precisiones del chat del acuerdo (BR-COL-015)**, también a confirmar por el Owner:

- Se abre vacío al proponer, con quien propuso y el creador, y es distinto del chat general de «Contactar». «Abrir chat» está en COL-V05 y COL-V08, en cualquier estado del acuerdo.
- En las dos bandejas lleva el nombre de la campaña, para distinguirlo del general. Si la campaña cambia de nombre después, el chat conserva el que tenía.
- En el negocio lo abre quien tiene `CAMPAIGNS_MANAGE`; otra persona del equipo que lo abre se suma.
- Si el creador abre el de un acuerdo anterior a esta versión, del otro lado queda quien creó la campaña o, si ya no está, otra persona con el permiso.
- No se agregó la columna `conversationId`: el vínculo es la asociación `CAMPAIGN_AGREEMENT`, con un índice que permite uno solo por acuerdo.
- No cuenta para el límite de 20 contactos por día (BR-CRE-013): lo limita el de propuestas por hora (D-COL-10).
- Como en el chat general, los mensajes nuevos no avisan al creador por navegador ni por email.

**Process Intelligence (§28), implementado el 2027-01-02.** Precisiones, también a confirmar por el Owner:

- Como en Atribución (D-PI-09 A y D-RED-17 A), el registro se reconstruye de solo lectura desde AuditLog: `collaborations-event-log.ts` y `collaborations-process.service.ts`. Un caso por acuerdo, con lo que pasa en sus publicaciones. No hay tablas ni migraciones nuevas.
- Entra en el control semanal (`process-check.cli.ts`), con `--collaborations-log` para exportarlo, y como «Acuerdos con creadores» en Plataforma › Uso › Flujos.
- El `actor` es la parte (comercio, creador, plataforma o sistema), nunca la persona. No lleva textos.
- `DeliverableExtended` se suma a los eventos de §25: sin él, no se explica un envío a tiempo después de un vencimiento.
- **Revisión lenta:** más de 3 días entre el envío y la respuesta del comercio; cuenta también las que siguen esperando.
- **Neto por día:** lo atribuido a la campaña, dividido por los días ya medidos de sus acuerdos, sumados.
- Las aceptaciones sin turno y las aprobaciones sin envío se informan en `conformidad`. No hacen fallar el control semanal.
- **Pendiente del outbox:** los eventos de vista (D-COL-12 B), que hoy no se guardan en ningún lado, y publicar los eventos de §25 a otros módulos.
- **Pendiente:** la asociación entre tipo de publicación y neto, que necesita campañas terminadas para decir algo.

## 37. Riesgos y decisiones

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Se interprete que Wapsell garantiza el pago | Leyenda fija en V04 y V08, y en los términos de uso; nada de botones «Pagar» |
| Spam de propuestas | Límite por hora (D-COL-10) y el creador puede bloquear al comercio (CRE-001) |
| Atribución ambigua entre campañas | BR-COL-003: no superponer ventanas del mismo par |
| Publicación borrada después de aprobada | Fuera de alcance: la aprobación es del momento. Se puede denunciar desde REP |
| PRF, CRE y ATR no están programados | Orden de §9; COL espera |

### 37.2 Decisiones (APROBADAS 2026-12-17)

El Owner eligió la opción sugerida en D-COL-01..11. En **D-COL-12** eligió **B**: las vistas también se registran como eventos de proceso (ver §28).

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-COL-01 | ¿Se puede contraproponer? | A) Sí, las dos partes, con versiones · B) No: solo aceptar o rechazar · C) Solo el creador | **A** (es como se negocia en la vida real) |
| D-COL-02 | ¿Cómo llega un creador a una campaña? | A) Solo por invitación del comercio · B) La campaña se publica y los creadores se postulan · C) Ambas | **A** para empezar (B depende de SOC/Explorer) |
| D-COL-03 | ¿Qué ventana cuenta para las métricas? | A) Las fechas del acuerdo · B) Las fechas de la campaña · C) Desde la aceptación hasta el cierre | **A** (cada creador tiene su período) |
| D-COL-04 | ¿Quién aprueba los entregables? | A) Dueño, Admin y Encargado · B) Solo Dueño y Admin · C) Configurable por negocio | **A** (el Encargado es quien sigue el día a día) |
| D-COL-05 | Dos campañas a la vez con el mismo creador | A) No se permite superponer ventanas · B) Se permite y la venta va a la más reciente · C) Un código por campaña (cambia D-ATR-02) | **A** (simple y sin ambigüedad) |
| D-COL-06 | ¿Qué pasa si el par no tiene código de atribución al aceptar? | A) Al aceptar se propone uno (el creador ya aceptó el acuerdo) · B) El acuerdo sigue sin medición hasta que exista · C) No se puede proponer sin código | **A** (aceptar el acuerdo cuenta como aceptar el código, D-ATR-01) |
| D-COL-07 | Vencimientos | A) VENCIDO a la fecha, el comercio extiende una vez o marca incumplido · B) Gracia automática de 48 h · C) Sin vencimiento | **A** |
| D-COL-08 | Evidencia del entregable | A) Solo link · B) Link + captura subida · C) Solo captura | **A** (B cuando exista el almacenamiento de fotos de la Red) |
| D-COL-09 | ¿La conversación se abre al proponer? | A) Sí, una por acuerdo · B) Solo al aceptar · C) Se reutiliza el chat comercio↔creador de CRE | **A** |
| D-COL-10 | Límites | A) Campaña ≤ 180 días, 30 propuestas por negocio y por hora · B) Sin límites · C) Configurable por plataforma | **A** |
| D-COL-11 | Cómo ve el creador sus acuerdos con RLS | A) Política OR (negocio **o** persona) en las tablas C · B) Una vista proyectada por persona · C) Solo con el cliente de sistema + allowlist | **A** (mismo patrón que pide RED-000 para las tablas C) |
| D-COL-12 | Medir el uso de las pantallas | A) Analytics de frontend sin datos personales · B) Eventos de proceso también para vistas · C) No medir | **B (aprobada por el Owner; la sugerida era A)** |

## 38. Matriz de trazabilidad

| Requisito | Regla | Entidad | Endpoint | Vista | Evento | Test |
|---|---|---|---|---|---|---|
| P1 Acuerdo explícito | BR-004, 005 | AgreementTerms | aceptar / contrapropuesta | V05, V08 | AgreementAccepted | Unit + integ. versión |
| P2 Cumplimiento | BR-007..010 | Deliverable | enviar, aprobar | V06, V09 | Deliverable* | Integ. ciclo + job |
| P3 Ventas por campaña | BR-003, 013 | (ATR) | GET campaign | V01, V03 | — | Integ. métricas |
| P4 Historial | BR-011 | CampaignAgreement | cancelar, incumplido | V05 | AgreementCancelled / Breached | Integ. |
| Aislamiento | BR-014, R-RED-008 | todas | todos | todas | — | Integ. 404 en ambos modos |
| Sin dinero | BR-006, D-RED-02 | AgreementTerms | — | V04, V08 | — | UAT |

## 39. Diagramas de secuencia (proponer y aprobar)

```mermaid
sequenceDiagram
  participant P as Panel
  participant API as collaborations
  participant CRE as CreatorAvailabilityPort
  participant MSG as ConversationPort
  participant DB as PostgreSQL
  P->>API: POST /campaigns/:id/agreements
  API->>CRE: ¿creador disponible?
  CRE-->>API: sí
  API->>DB: BEGIN SERIALIZABLE (forCompany)
  API->>DB: ¿acuerdo vivo o ventana superpuesta?
  API->>DB: insert Agreement v1 + Terms + Deliverables
  API->>MSG: openForAgreement(tx, …)
  API->>DB: AuditLog + Outbox(AgreementProposed)
  API->>DB: COMMIT
  API-->>P: 201
```

```mermaid
sequenceDiagram
  participant P as Panel
  participant API as collaborations
  participant DB as PostgreSQL
  P->>API: POST /deliverables/:id/aprobar
  API->>DB: BEGIN (forCompany)
  API->>DB: updateMany deliverable where estado=ENVIADO
  API->>DB: ¿quedan entregables sin aprobar?
  alt ninguno
    API->>DB: agreement EN_CURSO → CUMPLIDO
    API->>DB: Outbox(DeliverableApproved, AgreementFulfilled)
  else quedan
    API->>DB: Outbox(DeliverableApproved)
  end
  API->>DB: AuditLog, COMMIT
  API-->>P: 200
```

## 40. BPMN 2.0

- [`SSD-COL-001-bpmn/COL-acuerdo.bpmn`](SSD-COL-001-bpmn/COL-acuerdo.bpmn): ciclo del acuerdo con dos carriles (comercio y creador) y el job. Es un **modelo conceptual**, no ejecutable, y trae diagram interchange (`bpmndi`) para abrirlo en un visor BPMN.
