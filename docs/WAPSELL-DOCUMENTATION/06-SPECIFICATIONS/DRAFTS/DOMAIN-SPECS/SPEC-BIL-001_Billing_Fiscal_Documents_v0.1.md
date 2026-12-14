# WAPSELL — SPEC-BIL-001
## Billing & Fiscal Documents

| Campo | Valor |
|---|---|
| Identificador | `SPEC-BIL-001` |
| Dominio | Billing & Fiscal Documents (dominio 21) |
| Versión | 0.1 |
| Estado | DRAFT — dominio aprobado por el Owner el 2026-12-14 (ADR-015), contenido pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Decision Register TO-BE v0.1 (ADR-015) + plan "Wapsell: dónde va la facturación y plan por fases" (2026-12-14) |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado: hoy no existe ningún comprobante fiscal en el código; lo único de ARCA es la consulta de padrón y la validación de CUIT (`apps/api/src/arca/`, VERIFICADO POR CÓDIGO). Los nombres de entidades, estados y eventos son conceptuales. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues. Las reglas fiscales citadas requieren validación del contador del Business antes de implementar.

## 1. Propósito y resultado esperado

Emitir, numerar, autorizar ante ARCA y conservar los comprobantes fiscales de cada Business (factura, nota de crédito y nota de débito) a partir de hechos de otros dominios, y administrar una etapa previa no fiscal que siempre termina en factura o anulación.

## 2. Alcance funcional

**Incluye:** perfil fiscal del emisor (condición frente al IVA, inicio de actividades, variantes de clase A); puntos de venta habilitados para web services; secuencias por punto de venta y tipo; documento previo no fiscal (PreInvoice) con leyenda "Documento no válido como factura"; comprobantes clase A, B y C con sus notas de crédito y débito; líneas, impuestos y comprobantes asociados; pedido y resultado de CAE; representación gráfica (PDF) con CAE, vencimiento, QR (RG 4892) y bloque de transparencia fiscal (RG 5614); tablas de parámetros sincronizadas desde ARCA.

**Excluye:** transporte con ARCA, WSAA, certificados y delegación (Integrations, SPEC-INT-001); libro mayor y asientos (Accounting, SPEC-ACC-001); declaraciones juradas y libro de IVA como obligación (Tax & Fiscal Compliance, WPS-SPEC-TAX-001); cobro (Payments, SPEC-PAY-001); precios y descuentos (Catalog y Cart/Checkout). Fuera del primer alcance: clase E (wsfexv1), T, FCE MiPyME, A con leyenda (códigos 51 a 54), CAEA.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador con permiso de facturación, servicio de aplicación y procesos de sistema que consumen eventos. Actores externos: cliente receptor del comprobante y ARCA a través del adaptador de Integrations. Cada actor actúa dentro de un Business y con permisos explícitos.

Flujos principales: Configurar perfil fiscal y sincronizar puntos de venta y parámetros de ARCA; crear documento previo; emitir factura desde una venta reconocida o un documento previo; conciliar autorización incierta; emitir nota de crédito o débito; anular documento previo con motivo; descargar PDF; consultar pendientes.

## 4. Ownership y límites de contexto

**Owner:** Billing es owner del perfil fiscal del emisor, puntos de venta, secuencias, documentos previos, comprobantes fiscales y sus envíos a ARCA. Sales es owner de la venta; Customers de los datos fiscales del receptor; Catalog de la categoría tributaria del producto; Integrations del transporte con ARCA; Accounting y Tax consumen los comprobantes autorizados.

**Entidades conceptuales:** FiscalIssuerProfile, PointOfSale, FiscalSequence, PreInvoice, FiscalDocument, FiscalDocumentLine, FiscalDocumentTax, FiscalDocumentAssociation, FiscalSubmission, ArcaParameter (tipos de comprobante, condiciones de IVA del receptor, tipos de documento, alícuotas, monedas).

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant. Las tablas de Billing nacen con `businessId` (migración T-12).

## 5. Reglas de negocio e invariantes

1. Billing no calcula precios: copia la instantánea fija de la venta (ADR-006) y la de los datos fiscales del receptor al momento de emitir.
2. La clase (A, B o C) surge de la condición del emisor y la del receptor; no se elige a mano. Emisor Responsable Inscripto: receptor RI o Monotributista → A; exento, consumidor final o no alcanzado → B. Emisor Monotributista o Exento: cualquier receptor local → C.
3. `CondicionIVAReceptorId` (RG 5616) es obligatorio y debe ser válido para la clase según la tabla sincronizada de ARCA; un valor inválido se rechaza antes de pedir el CAE.
4. Desde $10.000.000 (importe total por cotización, RG 5700) el consumidor final se identifica con CUIT, CUIL, CDI o DNI; si falta, no se pide el CAE. Por debajo, un receptor clase B no identificado va con tipo de documento 99 y número 0.
5. El número se asigna solo al autorizar, bajo bloqueo por (Business, punto de venta, tipo de comprobante), como último autorizado + 1.
6. Todo pedido de emisión lleva clave de idempotencia; repetirlo devuelve el mismo comprobante.
7. Un corte sin respuesta deja el comprobante en AUTHORIZATION_UNKNOWN y se concilia consultando a ARCA antes de reintentar, para no saltear ni duplicar números.
8. Un comprobante autorizado no se edita ni se borra; se compensa con nota de crédito. NC y ND van en la misma clase que el comprobante que corrigen, siempre con comprobante asociado, y la suma de NC nunca supera el total original.
9. El PDF existe solo para comprobantes autorizados y lleva CAE, vencimiento del CAE, QR (RG 4892) y el bloque "Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)" cuando corresponda (RG 5614).
10. Toda venta reconocida termina con un comprobante fiscal autorizado; si la emisión falla, queda en la bandeja de pendientes hasta autorizarse. No existe registro de ventas no informadas ni un segundo plan de cuentas (ADR-015).
11. Un PreInvoice solo termina facturado o anulado con motivo, y nunca se anula si hay venta reconocida o pago confirmado: en ese caso se factura y luego se emite NC.
12. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor; toda consulta filtra por `businessId`.
13. Los cambios confirmados conservan actor, timestamp, motivo y correlación; alta, conversión y anulación quedan en auditoría sin borrado.
14. Los reintentos no duplican efectos: comandos y consumidores son idempotentes.
15. Las reglas fiscales y legales requieren validación del contador antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** PreInvoice OPEN → INVOICED/CANCELLED. FiscalDocument DRAFT → PENDING_AUTHORIZATION → AUTHORIZED/REJECTED; PENDING_AUTHORIZATION → AUTHORIZATION_UNKNOWN → AUTHORIZED o PENDING_AUTHORIZATION tras la consulta a ARCA; REJECTED → DRAFT al corregir datos. AUTHORIZED es inmutable.

**Eventos de dominio candidatos:** PRE_INVOICE_CREATED, PRE_INVOICE_CANCELLED, FISCAL_DOCUMENT_REQUESTED, FISCAL_DOCUMENT_AUTHORIZED, FISCAL_DOCUMENT_REJECTED, FISCAL_AUTHORIZATION_UNCERTAIN, CREDIT_NOTE_AUTHORIZED. Consume SALE_RECOGNIZED, SALE_RETURNED, SALE_VOIDED (Sales) y SUBSCRIPTION_INVOICE_DUE (Platform Administration). Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada comprobante guarda una copia fija de emisor, receptor, líneas, alícuotas y totales. Códigos ARCA del primer alcance (a confirmar en homologación): tipo de comprobante clase A 1/2/3, clase B 6/7/8, clase C 11/12/13 (factura, nota de débito, nota de crédito según `FEParamGetTiposCbte`); tipo de documento del receptor 80 CUIT, 86 CUIL, 87 CDI, 96 DNI, 99 sin identificar. La lista de condiciones de IVA del receptor se sincroniza desde ARCA y no se escribe a mano. Relaciones cross-domain por referencia estable: Sale, Customer, Business, Payment.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación de documento previo, emisión, nota de crédito/débito, reintento y anulación; consultas de comprobantes, pendientes y documentos previos abiertos con antigüedad; eventos de hechos confirmados; errores tipados (incluidos los rechazos de ARCA); idempotency key en emisión; correlationId y tenant context. Endpoints candidatos (no definitivos): `POST/GET /billing/pre-invoices`, `POST /billing/pre-invoices/:id/cancel`, `POST/GET /billing/documents`, `GET /billing/documents/:id/pdf`, `POST /billing/documents/:id/credit-note`, `POST /billing/documents/:id/retry`, `GET/PUT /billing/issuer-profile`, `GET /billing/points-of-sale`, `POST /billing/points-of-sale/sync`, `POST /billing/arca/parameters/sync`, `GET /billing/arca/status`. El transporte con ARCA (WSAA + WSFEv1: último autorizado, solicitud de CAE, consulta de comprobante, parámetros) lo provee el adaptador de Integrations; `ArcaWsaa` existente es reutilizable (VERIFICADO POR CÓDIGO).

## 9. Seguridad, permisos y auditoría

Ningún permiso del catálogo canónico aprobado ([`05-AUTHORIZATION-SPEC.md`](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md)) cubre todavía este dominio. Permisos nuevos propuestos, que requieren alta en ese catálogo y en la matriz Role→Permission antes de usarse (OR-B4-007): BILLING_VIEW, BILLING_ISSUE, BILLING_CREDIT_NOTE, BILLING_CONFIGURE, BILLING_PRE_INVOICE, BILLING_PRE_INVOICE_CANCEL. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos (certificados y claves solo por referencia en Integrations), minimización de datos personales y segregación de funciones entre configurar y emitir. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId.

## 10. Excepciones y recuperación

Rechazo de ARCA con observaciones (queda REJECTED con el motivo y vuelve a DRAFT al corregir); corte sin respuesta (AUTHORIZATION_UNKNOWN y conciliación); servicio ARCA caído (pendiente en bandeja, reintento con backoff); ticket de acceso no disponible para un Business recién delegado (espera y reintento; a probar en homologación); punto de venta no habilitado para web services; receptor sin documento por encima del umbral; fecha fuera del margen admitido por ARCA; nota de crédito que supera el saldo; tenant suspendido; actor sin permiso. No dejar estados ambiguos.

## 11. Reportes e indicadores

Comprobantes autorizados, rechazados e inciertos por período; ventas reconocidas pendientes de facturar con antigüedad; documentos previos abiertos con antigüedad y alerta por plazo del Business; libro de IVA ventas como vista (la obligación declarativa es de Tax). Cada indicador define fórmula, fuente owner, moneda, zona horaria y ventana. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-BIL-001: cada combinación de condición de emisor y receptor produce la clase esperada.
- UAT-BIL-002: una condición de IVA del receptor inválida para la clase se rechaza antes de llamar a ARCA.
- UAT-BIL-003: un consumidor final desde $10.000.000 sin documento no genera pedido de CAE.
- UAT-BIL-004: dos emisiones concurrentes en el mismo punto de venta y tipo no repiten número.
- UAT-BIL-005: repetir un pedido con la misma clave devuelve el mismo comprobante.
- UAT-BIL-006: un corte después de enviar se concilia con la consulta a ARCA sin duplicar ni saltear números.
- UAT-BIL-007: el QR decodifica a los datos del comprobante autorizado.
- UAT-BIL-008: un comprobante autorizado no se puede editar y una nota de crédito no supera la factura.
- UAT-BIL-009: un documento previo no se anula con venta reconocida o pago confirmado, y toda venta reconocida termina con factura autorizada.
- UAT-BIL-010: un Business no ve ni emite con datos de otro.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-015 (2026-12-14: facturación electrónica en el MVP, dominio Billing, adaptador ARCA en Integrations, PDF con QR, etapa previa no fiscal, plan de cuentas único; revierte OR-B4-043 en lo fiscal); ADR-006, ADR-009, ADR-012.

**Fuentes de referencia (no son decisiones aprobadas):** WPS-SPEC-TAX-001 (`CANONICAL/09-TAX-AND-FISCAL-COMPLIANCE-SPEC.md`, Draft); `08-TOBE/13-FISCAL.md`; manual WSFEv1 (RG 4291) y RG 4892, 5614, 5616, 5700 y 5762 según el plan del 2026-12-14.

**OPEN — completar antes del diseño técnico:** modelo de credenciales (delegación al CUIT de Wapsell o certificado propio de cada Business); momento legal de emisión por tipo de operación, en especial ventas online pagadas por adelantado (validar con el contador; ver CON-015); quién factura `costoEnvio`; proveedor externo o integración directa; alcance de RG 5614 en comprobantes clase C y su campo en el WS; lista de condiciones de IVA del receptor confirmada en homologación; emisor de la suscripción SaaS (Platform). Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Catálogo de dominios: dominio 21, agregado al catálogo original de 20 (ADR-015).
- Decision Register: [`DECISION-REGISTER-TOBE-v0.1.md`](../../00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md).
- AS-IS: [`05-ASIS/`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/README.md) y evidencia del repositorio fuente `fmonfasani/otrarondamas` (`apps/api/prisma/schema.prisma`, `apps/api/src/arca/`, `apps/api/src/sales/`).
- Procesos end-to-end: [`END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md).
- Invariantes transversales: [`MASTER-BUSINESS-INVARIANTS-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md). Aplicables a este dominio: INV-SALE-001, INV-SALE-002, INV-SALE-003; INV-SEC-001…005 e INV-EVT-002 aplican a todos los dominios.
- Ownership: [`ENTITY-OWNERSHIP-MATRIX.md`](../../00-ARQUITECTURA-DOCUMENTAL/04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md).
- Conflictos: CON-013 (Tax vs Billing), CON-014 (comprobantes fiscales: Sales vs Billing), CON-015 (momento de reconocimiento).

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, validación del contador, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS (Venta, VentaItem, Cliente y Producto todavía en migración a `businessId`), contratos, migración, plan de compatibilidad/rollback, pruebas en homologación de ARCA, tenant isolation, observabilidad y autorización específica.

## 16. Diagramas de arquitectura, datos y procesos (TO-BE conceptual)

> Diagramas conceptuales derivados del alcance de esta SPEC. No representan schema físico ni código implementado.

### 16.1 ERD conceptual

```mermaid
erDiagram
    FISCALISSUERPROFILE ||--o{ POINTOFSALE : habilita
    POINTOFSALE ||--o{ FISCALSEQUENCE : numera
    POINTOFSALE ||--o{ FISCALDOCUMENT : emite
    PREINVOICE |o--o| FISCALDOCUMENT : se_convierte
    FISCALDOCUMENT ||--|{ FISCALDOCUMENTLINE : contiene
    FISCALDOCUMENT ||--o{ FISCALDOCUMENTTAX : discrimina
    FISCALDOCUMENT ||--o{ FISCALDOCUMENTASSOCIATION : asocia
    FISCALDOCUMENT ||--o{ FISCALSUBMISSION : envia
    %% FiscalIssuerProfile referencia Business; FiscalDocument referencia Sale y Customer por ID y guarda su copia fija.
    %% ArcaParameter (tablas sincronizadas) se referencia por código.
```

### 16.2 Flujo funcional principal

```mermaid
flowchart TD
    A([SALE_RECOGNIZED o pedido de emisión]) --> B[Tomar copia fija de venta y receptor]
    B --> C{Clase, condición IVA, umbral RG 5700, idempotencia}
    C -->|Válido| D[Pedir CAE vía Integrations con número bajo bloqueo]
    C -->|Inválido| E[Rechazar, auditar y dejar pendiente]
    D --> R{Respuesta ARCA}
    R -->|Autorizado| F[AUTHORIZED: PDF con QR y RG 5614]
    R -->|Rechazado| E
    R -->|Sin respuesta| U[AUTHORIZATION_UNKNOWN: consultar comprobante]
    U --> R
    F --> G[Publicar FISCAL_DOCUMENT_AUTHORIZED]
    G --> H([Fin])
    E --> H
```

### 16.3 Secuencia entre actor, dominio y dependencias

```mermaid
sequenceDiagram
    participant S as Sales
    participant D as Billing Domain
    participant I as Integrations (adaptador ARCA)
    participant A as ARCA WSFEv1
    S-->>D: SALE_RECOGNIZED
    D->>D: Validar tenant, clase, receptor e idempotencia
    D->>I: Solicitar último autorizado y CAE
    I->>A: FECompUltimoAutorizado / FECAESolicitar
    A-->>I: CAE y vencimiento, o rechazo
    I-->>D: Resultado
    D->>D: Persistir, auditar y generar PDF
    D-->>S: FISCAL_DOCUMENT_AUTHORIZED (también Accounting, Tax, Reporting)
```

### 16.4 Máquina de estados

```mermaid
stateDiagram-v2
    state "Documento previo (PreInvoice)" as PRE {
      [*] --> OPEN
      OPEN --> INVOICED : factura autorizada
      OPEN --> CANCELLED : anulación con motivo
      INVOICED --> [*]
      CANCELLED --> [*]
    }
    state "Comprobante (FiscalDocument)" as FD {
      [*] --> DRAFT
      DRAFT --> PENDING_AUTHORIZATION
      PENDING_AUTHORIZATION --> AUTHORIZED
      PENDING_AUTHORIZATION --> REJECTED
      PENDING_AUTHORIZATION --> AUTHORIZATION_UNKNOWN : sin respuesta
      AUTHORIZATION_UNKNOWN --> AUTHORIZED : consulta confirma
      AUTHORIZATION_UNKNOWN --> PENDING_AUTHORIZATION : consulta no lo encuentra
      REJECTED --> DRAFT : corregir datos
      AUTHORIZED --> [*]
    }
```

### 16.5 C4 — Contexto del dominio

```mermaid
C4Context
    title Billing & Fiscal Documents — Contexto TO-BE conceptual
    Person(actor, "Usuario / proceso", "Actor autenticado y autorizado")
    System_Boundary(wapsell, "Wapsell") {
      System(domain, "Billing", "Owner de comprobantes fiscales")
      System(neighbor, "Sales / Customers / Catalog / Accounting / Tax", "Dominios relacionados por contratos")
      System(integrations, "Integrations", "Adaptador ARCA")
    }
    System_Ext(arca, "ARCA", "WSAA y WSFEv1")
    Rel(actor, domain, "Solicita operaciones")
    Rel(domain, neighbor, "Comandos/eventos")
    Rel(domain, integrations, "Pedidos de autorización")
    Rel(integrations, arca, "Web services")
```

### 16.6 C4 — Contenedores lógicos

```mermaid
C4Container
    title Billing & Fiscal Documents — Contenedores lógicos TO-BE
    Person(actor, "Actor", "Usuario o proceso autorizado")
    System_Boundary(boundary, "Wapsell") {
      Container(ui, "Panel del negocio", "Web", "Ventas, bandeja de pendientes, documentos previos")
      Container(api, "Application boundary", "API / Application service", "Autorización y coordinación")
      Container(domain, "Billing domain", "Domain component", "Reglas, numeración y estados")
      Container(pdf, "Generador de PDF", "Domain component", "Representación gráfica con QR")
      Container(store, "Persistencia del dominio", "Logical data store", "Comprobantes y parámetros")
      Container(events, "Event interface", "Logical messaging", "Outbox / inbox")
    }
    Rel(actor, ui, "Interactúa")
    Rel(ui, api, "Contrato")
    Rel(api, domain, "Commands / queries")
    Rel(domain, pdf, "Genera")
    Rel(domain, store, "Read/write owner data")
    Rel(domain, events, "Publish/consume events")
```

### 16.7 Pendientes de validación

- Confirmar en homologación los códigos de tipo de comprobante, condiciones de IVA del receptor y la espera del ticket de acceso tras una delegación.
- Validar con el contador el momento legal de emisión, `costoEnvio` y RG 5614 en clase C.
- Definir el bloqueo de numeración y la conciliación de AUTHORIZATION_UNKNOWN en la SPEC técnica.
- Aprobar topología física, persistencia, mensajería y despliegue en arquitectura técnica posterior.
