# SSD-BIL-001 — Facturación: de la venta reconocida al comprobante autorizado por ARCA

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR. Las reglas fiscales y legales requieren validación del contador antes de implementarse.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-BIL-001. El archivo conserva el nombre `SPEC-BIL-001_Billing_Fiscal_Documents_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-BIL-01..09 **APROBADAS** por el Owner el 2027-01-02, todas en la opción A (§37.2); quedan a confirmar con el contador, en especial D-BIL-02. Heredadas como aprobadas: ADR-015 (2026-12-14: facturación electrónica en el MVP, dominio Billing, adaptador ARCA en Integraciones, PDF con QR, etapa previa no fiscal, plan de cuentas único), ADR-006 (instantánea fija de la venta), ADR-009, ADR-012, D-SAL-08 **B** (2026-12-15: marcar ventas sin comprobante y emitir en lote cuando exista Billing) |
| Fecha | 2027-01-02 |
| Dominio | Billing & Fiscal Documents (dominio 21) |
| Se usa en | **Panel** del negocio (PROPUESTO); hoy solo el contador «sin comprobante» en Ventas |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | SAL (venta reconocida y su estado de comprobante), CUS (datos fiscales del receptor), CAT (alícuota del producto), INT (transporte con ARCA: WSAA y WSFEv1), negocio (CUIT validado), PLT (suscripción de Wapsell) |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-BIL-001-bpmn/`](SSD-BIL-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC del dominio 21 (ADR-015): reglas fiscales (clase A, B o C, RG 5616, umbral de RG 5700, numeración bajo bloqueo, autorización incierta, NC y ND, PDF con QR y RG 5614), estados y endpoints candidatos |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (no hay comprobantes; existe el puente de D-SAL-08 en `Venta.estadoComprobante`, el CUIT del negocio validado con ARCA y el inicio de sesión WSAA reutilizable), las reglas de v0.1 como `BR-BIL`, 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-BIL-01..09` |
| 0.3 | 2027-01-02 | El Owner aprueba D-BIL-01..09 en la opción A. D-BIL-06 se apoya en `CondicionIvaReceptor`, que D-CUS-03 ya guarda en `Cliente` |

## 2. Resumen ejecutivo

Facturación responde tres preguntas: **qué comprobante corresponde a cada venta**, **cómo se autoriza ante ARCA sin saltear ni repetir números** y **cómo se corrige lo que ya está autorizado**.

Analogía: es el talonario de facturas del negocio, pero el talonario lo numera y lo sella ARCA en el momento. Antes del talonario hay un presupuesto (documento previo) que siempre termina en factura o anulado.

Dónde está hoy (verificado en `26c3d9f`):
- **No existe ningún comprobante fiscal** en el código ni en el schema: ni facturas, ni puntos de venta, ni CAE.
- **Puente de D-SAL-08:** toda `Venta` nace con `estadoComprobante = PENDIENTE` (también existen `EMITIDO` y `NO_CORRESPONDE`, pero ningún código los escribe). Ventas cuenta las ventas confirmadas sin comprobante (`sinComprobante`) y la pantalla de Ventas muestra las de ayer.
- **CUIT del negocio** (OR-B4-058): el Owner lo carga, se valida con la constancia de inscripción de ARCA y contra la cuenta de Mercado Pago; un negocio nuevo tiene 90 días (aviso a los 60) y después no toma pedidos online, salvo los anteriores a la regla.
- **ARCA reutilizable:** `ArcaWsaa` firma el inicio de sesión WSAA con el certificado de Wapsell y guarda un ticket por servicio; hoy lo usan la constancia de inscripción y el padrón A13. Falta WSFEv1 (factura electrónica).
- **Datos del receptor:** `Cliente` tiene `cuit`, `razonSocial` y `condicionIva` como texto libre; `Proveedor` usa un enum de 4 valores. Ninguno usa la tabla de condiciones de IVA del receptor de ARCA (RG 5616).
- **Perfil del emisor:** la condición frente al IVA del negocio no se guarda en `Empresa`; el legajo del Owner pide `condicionIva` como texto.

## 3. Contexto del negocio

ADR-015 metió la factura electrónica en el MVP: un comercio que vende tiene que emitir comprobante. Mientras Billing no existe, D-SAL-08 B decidió marcar cada venta como pendiente para emitir en lote después. La mayoría de los negocios chicos son monotributistas (clase C); los responsables inscriptos emiten A o B según el cliente.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Se venden cosas sin comprobante | Toda venta reconocida termina con factura autorizada (BR-BIL-010) |
| Las ventas viejas quedaron pendientes | Una bandeja para emitir en lote o marcar que no corresponde (D-BIL-04) |
| La condición de IVA del emisor y del receptor no está en un formato que ARCA entienda | Perfil fiscal y tabla sincronizada de ARCA (D-BIL-05, D-BIL-06) |
| Cortes de red con ARCA pueden duplicar o saltear números | Numerar al autorizar y conciliar lo incierto (BR-BIL-005, 007) |
| Quién firma ante ARCA | Elegir delegación o certificado propio (D-BIL-01) |

## 5. Alcance funcional y exclusiones

**Incluye (PROPUESTO salvo lo marcado):**
- Perfil fiscal del emisor, puntos de venta habilitados para web services, secuencias por punto de venta y tipo.
- Documento previo no fiscal con la leyenda «Documento no válido como factura».
- Comprobantes clase A, B y C con sus notas de crédito y débito; CAE; PDF con QR (RG 4892) y transparencia fiscal (RG 5614).
- Bandeja de ventas pendientes de comprobante (el contador existe: EXISTENTE).
- Tablas de parámetros de ARCA sincronizadas.

**Excluye:**
- Transporte con ARCA, WSAA y certificados (Integraciones, SPEC-INT-001); `ArcaWsaa` ya existe.
- Libro mayor y asientos (SPEC-ACC-001); declaraciones juradas y libro IVA como obligación (WPS-SPEC-TAX-001).
- Cobro (SPEC-PAY-001); precios (CAT, CHK).
- Facturas de proveedores: `Compra.numeroFactura` es un dato de Compras, no un comprobante emitido.
- Primer alcance sin clase E, T, FCE MiPyME, A con leyenda (51 a 54) ni CAEA.
- Factura de la suscripción de Wapsell al negocio: la emite Wapsell (SPEC-PLT-001).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso propuesto | Estado |
|---|---|---|---|
| Owner | Configura el perfil fiscal y los puntos de venta; emite; hace notas de crédito | `BILLING_CONFIGURE`, `BILLING_ISSUE`, `BILLING_CREDIT_NOTE` | PROPUESTO (D-BIL-07) |
| Admin | Emite y consulta | `BILLING_VIEW`, `BILLING_ISSUE` | PROPUESTO |
| Vendedor | Emite la factura de su venta de mostrador; crea documentos previos | `BILLING_ISSUE`, `BILLING_PRE_INVOICE` | PROPUESTO |
| Sistema | Emite al reconocerse la venta; concilia lo incierto | — | PROPUESTO |
| ARCA | Autoriza y devuelve CAE | Vía Integraciones | PROPUESTO |
| Owner (hoy) | Carga y verifica el CUIT | `PAYMENTS_CONFIGURE` | EXISTENTE (OR-B4-058) |

Ningún permiso del catálogo canónico cubre Billing todavía; los seis de v0.1 (`BILLING_VIEW`, `BILLING_ISSUE`, `BILLING_CREDIT_NOTE`, `BILLING_CONFIGURE`, `BILLING_PRE_INVOICE`, `BILLING_PRE_INVOICE_CANCEL`) requieren alta en el catálogo y en la matriz (OR-B4-007).

## 7. Contexto del dominio y DDD

Billing es dueño del perfil fiscal del emisor, los puntos de venta, las secuencias, los documentos previos, los comprobantes y sus envíos a ARCA. Agregados propuestos: **Comprobante** (con líneas, impuestos y asociados; inmutable una vez autorizado), **DocumentoPrevio**, **PerfilFiscal** con sus **PuntosDeVenta**. Ventas es dueño de la venta; Clientes de los datos del receptor; Catálogo de la alícuota; Integraciones del transporte.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SAL["Ventas (SAL)"] -- "venta reconocida, devuelta, anulada" --> BIL["Facturación"]
  CUS["Clientes (CUS)"] -- "datos fiscales del receptor" --> BIL
  CAT["Catálogo (CAT)"] -- "alícuota del producto" --> BIL
  NEG["Negocio"] -- "CUIT validado" --> BIL
  BIL -- "pedir CAE, último número, consultar" --> INT["Integraciones (ARCA)"]
  INT -- "WSAA + WSFEv1" --> ARCA["ARCA"]
  BIL -. "comprobante autorizado" .-> ACC["Contabilidad"]
  BIL -. "libro IVA ventas (vista)" .-> RPT["Reportes"]
  PLT["Plataforma"] -. "suscripción a facturar" .-> BIL
```

Relaciones: Billing es **cliente-proveedor** de Ventas (consume la venta reconocida y le devuelve el estado del comprobante); Integraciones es una **capa anticorrupción** frente a ARCA.

## 9. Dependencias con otros dominios

| Dominio | Qué aporta | Estado |
|---|---|---|
| SAL | Venta confirmada con su instantánea; `estadoComprobante` | EXISTENTE (puente) |
| CUS | `cuit`, `razonSocial`, `condicionIva` (texto) del cliente | EXISTENTE; formato a decidir (D-BIL-06, D-CUS-03 propuesta en SSD-CUS-001) |
| CAT | Alícuota de IVA del producto | PENDIENTE (D-CAT-01 propuesta en SSD-CAT-001) |
| Negocio | `Empresa.cuit`, `cuitEstado = VALIDADO` | EXISTENTE |
| INT | `ArcaWsaa` (ticket por servicio); WSFEv1 | EXISTENTE / PROPUESTO |
| PAY | Pago aprobado (para el momento de emisión de lo online) | EXISTENTE; regla a decidir (D-BIL-02) |
| ACC, Tax | Consumen comprobantes autorizados | PROPUESTO |

## 10. Glosario

| Término | Significado |
|---|---|
| CAE | Código de Autorización Electrónico que ARCA devuelve al autorizar un comprobante |
| Punto de venta | Número habilitado en ARCA para emitir por web services |
| Clase A, B, C | Tipo de comprobante según la condición frente al IVA del emisor y del receptor |
| Documento previo | Presupuesto o prefactura no fiscal; termina facturado o anulado con motivo |
| Nota de crédito (NC) | Comprobante que corrige a la baja una factura autorizada |
| Autorización incierta | Se pidió el CAE y no hubo respuesta; hay que consultar a ARCA antes de reintentar |
| WSAA, WSFEv1 | Servicios de ARCA: inicio de sesión y factura electrónica |
| Condición de IVA del receptor | Código de la tabla de ARCA exigido por RG 5616 |

## 11. Procesos AS-IS

| ID | Proceso | Qué pasa hoy | Estado |
|---|---|---|---|
| P-BIL-00 | Marcar la venta sin comprobante | Toda venta nace `PENDIENTE`; Ventas cuenta las confirmadas pendientes y la pantalla muestra las de ayer | EXISTENTE (D-SAL-08 B, migración `20261216150000_venta_estado_comprobante`) |
| P-BIL-CUIT | Validar el CUIT del negocio | El Owner carga el CUIT → constancia de ARCA → compara con Mercado Pago → `VALIDADO`, `PENDIENTE`, `FALTA_MP` o `RECHAZADO` con motivo y avisos | EXISTENTE (OR-B4-058) |
| — | Emitir un comprobante | No existe | — |

## 12. Procesos TO-BE

| ID | Proceso | Pasos | Decisión |
|---|---|---|---|
| P-BIL-01 | Configurar el emisor | Perfil fiscal precargado de ARCA y confirmado → sincronizar puntos de venta y parámetros | D-BIL-05 |
| P-BIL-02 | Emitir desde una venta | Venta reconocida → clase según emisor y receptor → validar receptor y umbral → bloquear (negocio, punto, tipo) → último autorizado + 1 → pedir CAE → autorizado o rechazado → PDF → la venta pasa a `EMITIDO` | D-BIL-02 |
| P-BIL-03 | Conciliar lo incierto | Sin respuesta → `AUTHORIZATION_UNKNOWN` → consultar el comprobante en ARCA → autorizado o volver a pedir | — |
| P-BIL-04 | Nota de crédito | Desde una factura autorizada, misma clase, asociada, sin pasar el total | — |
| P-BIL-05 | Documento previo | Crear → facturar o anular con motivo (nunca anular con venta o pago) | D-BIL-08 |
| P-BIL-06 | Emisión en lote de pendientes | Bandeja → elegir → emitir o marcar `NO_CORRESPONDE` con motivo | D-BIL-04 |
| P-BIL-07 | Entregar el comprobante | PDF al cliente por el canal de la venta | D-BIL-09 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-BIL-00 | Marcar sin comprobante | Venta creada | `PENDIENTE` | EXISTENTE |
| P-BIL-01 | Configurar emisor | Owner | Perfil y puntos de venta | PROPUESTO |
| P-BIL-02 | Emitir | Venta reconocida o pedido manual | Comprobante autorizado | PROPUESTO |
| P-BIL-02.1 | Determinar clase | P-BIL-02 | A, B o C | PROPUESTO |
| P-BIL-02.2 | Numerar y pedir CAE | P-BIL-02 | CAE o rechazo | PROPUESTO |
| P-BIL-03 | Conciliar | Corte | Estado cierto | PROPUESTO |
| P-BIL-04 | Nota de crédito | Devolución o corrección | NC autorizada | PROPUESTO |
| P-BIL-05 | Documento previo | Pedido del negocio | Facturado o anulado | PROPUESTO |
| P-BIL-06 | Lote de pendientes | Activar Billing | Ventas emitidas o sin corresponder | PROPUESTO |
| P-BIL-07 | Entregar PDF | Autorización | Cliente con su comprobante | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-BIL-01 | Facturar una venta de mostrador a consumidor final | Vendedor | Clase B o C, receptor 99 si está bajo el umbral, CAE en segundos | ARCA caído: queda pendiente y reintenta |
| CU-BIL-02 | Facturar a un responsable inscripto | Vendedor | Clase A con CUIT y condición del receptor válidas | Condición inválida para la clase: se rechaza antes de ARCA |
| CU-BIL-03 | Corregir una factura | Owner | Nota de crédito asociada | Supera el saldo: rechazo |
| CU-BIL-04 | Emitir las ventas pendientes | Owner | Lote desde la bandeja | Venta que no lleva factura: `NO_CORRESPONDE` con motivo |
| CU-BIL-05 | Presupuestar | Vendedor | Documento previo con leyenda | Anular con venta: no se permite; se factura y se hace NC |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-BIL-01 | Como dueño quiero que cada venta tenga su factura sin pensar en la clase | La clase sale de las condiciones del emisor y del receptor (BR-BIL-002) |
| HU-BIL-02 | Como dueño quiero que un corte de internet no me haga perder ni repetir números | Lo incierto se concilia antes de reintentar (BR-BIL-007) |
| HU-BIL-03 | Como dueño quiero ver cuántas ventas me faltan facturar | Veo el contador (EXISTENTE) y una bandeja con la antigüedad (PROPUESTO) |
| HU-BIL-04 | Como cliente quiero recibir mi factura | Me llega el PDF con QR por el canal de la compra (D-BIL-09) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-BIL-001 | Billing no calcula precios: copia la instantánea fija de la venta y la de los datos fiscales del receptor al emitir | v0.1 regla 1, ADR-006 | PROPUESTO |
| BR-BIL-002 | La clase sale de las condiciones: emisor RI con receptor RI o monotributista → A; con exento, consumidor final o no alcanzado → B; emisor monotributista o exento → C | v0.1 regla 2 | PROPUESTO (validar con el contador) |
| BR-BIL-003 | La condición de IVA del receptor (RG 5616) es obligatoria y válida para la clase según la tabla sincronizada | v0.1 regla 3 | PROPUESTO |
| BR-BIL-004 | Desde $ 10.000.000 (RG 5700) el consumidor final se identifica con CUIT, CUIL, CDI o DNI; por debajo, clase B sin identificar va con tipo 99 y número 0 | v0.1 regla 4 | PROPUESTO (validar el monto vigente) |
| BR-BIL-005 | El número se asigna al autorizar, bajo bloqueo por (negocio, punto de venta, tipo), como último autorizado + 1 | v0.1 regla 5 | PROPUESTO |
| BR-BIL-006 | Todo pedido de emisión lleva clave de idempotencia | v0.1 regla 6 | PROPUESTO |
| BR-BIL-007 | Un corte sin respuesta deja `AUTHORIZATION_UNKNOWN` y se consulta a ARCA antes de reintentar | v0.1 regla 7 | PROPUESTO |
| BR-BIL-008 | Lo autorizado no se edita ni se borra; NC y ND en la misma clase, con asociado; la suma de NC no supera el original | v0.1 regla 8 | PROPUESTO |
| BR-BIL-009 | El PDF existe solo para autorizados, con CAE, vencimiento, QR y el bloque de RG 5614 cuando corresponda | v0.1 regla 9 | PROPUESTO |
| BR-BIL-010 | Toda venta reconocida termina con comprobante autorizado; no hay ventas no informadas ni segundo plan de cuentas | ADR-015 | PROPUESTO (hoy: `PENDIENTE`) |
| BR-BIL-011 | Un documento previo termina facturado o anulado con motivo, y no se anula con venta o pago | v0.1 regla 11 | PROPUESTO |
| BR-BIL-012 | Toda venta nace con comprobante `PENDIENTE` y se cuentan las confirmadas pendientes | D-SAL-08 | EXISTENTE |
| BR-BIL-013 | Un negocio sin CUIT validado a los 90 días no toma pedidos online (salvo los exentos por ser anteriores) | OR-B4-058, `cuit-deadline.ts` | EXISTENTE |
| BR-BIL-014 | Solo se emite con CUIT `VALIDADO` | — | PROPUESTO |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| ARCA rechaza con observaciones | `REJECTED` con el motivo; vuelve a `DRAFT` al corregir | PROPUESTO |
| Corte sin respuesta | `AUTHORIZATION_UNKNOWN` y conciliación | PROPUESTO |
| ARCA caído | Pendiente en la bandeja; reintento con espera creciente | PROPUESTO |
| Ticket WSAA ya vigente | WSAA rechaza un segundo ticket; `ArcaWsaa` reusa el guardado en `ARCA_TA_DIR` | EXISTENTE |
| Punto de venta no habilitado para web services | Rechazo antes de ARCA | PROPUESTO |
| Receptor sin documento sobre el umbral | No se pide CAE | PROPUESTO |
| Fecha fuera del margen de ARCA | Rechazo; afecta al lote de pendientes viejas | PROPUESTO (D-BIL-04) |
| NC que supera el saldo | Rechazo | PROPUESTO |
| CUIT que ARCA no confirma | `PENDIENTE` y reintento; `RECHAZADO` con motivo | EXISTENTE |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class PerfilFiscal {
    condicionIva
    inicioActividades
    cuit
  }
  class PuntoDeVenta {
    numero
    habilitadoWS
  }
  class Comprobante {
    clase
    tipo
    numero
    estado
    cae
    caeVence
    total
  }
  class LineaDeComprobante {
    descripcion
    cantidad
    precio
    alicuota
  }
  class DocumentoPrevio {
    estado
    motivoAnulacion
  }
  class EnvioArca {
    claveIdempotencia
    resultado
    observaciones
  }
  PerfilFiscal "1" --> "*" PuntoDeVenta
  PuntoDeVenta "1" --> "*" Comprobante
  Comprobante "1" --> "*" LineaDeComprobante
  Comprobante "1" --> "*" EnvioArca
  Comprobante "0..1" --> "*" Comprobante : asociado de NC y ND
  DocumentoPrevio "0..1" --> "0..1" Comprobante : termina en
```

Todo es PROPUESTO. Lo único EXISTENTE del lado de la venta es `Venta.estadoComprobante`.

## 19. Modelo de datos conceptual y lógico

- **EXISTENTE:** `Venta.estadoComprobante` (`PENDIENTE` · `EMITIDO` · `NO_CORRESPONDE`, por defecto `PENDIENTE`, índice por negocio y estado); `Empresa.cuit` único y `cuitEstado`, `cuitRazonSocial`, `cuitMotivo`, `cuitAvisos`, `cuitVerificadoAt`, `cuitValidadoAt`, `cuitExento`; `Cliente.cuit`, `razonSocial`, `condicionIva` (texto); `Proveedor.condicionIva` (enum `CondicionIva`).
- **PROPUESTO** (tablas con `businessId` desde el inicio): `PerfilFiscal`, `PuntoDeVenta`, `SecuenciaFiscal`, `DocumentoPrevio`, `Comprobante`, `LineaDeComprobante`, `ImpuestoDeComprobante`, `ComprobanteAsociado`, `EnvioArca`, `ParametroArca`; `Venta.comprobanteFiscalId` (ya previsto en SSD-SAL-001).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  EMPRESA ||--o| PERFIL_FISCAL : "PROPUESTO"
  PERFIL_FISCAL ||--o{ PUNTO_DE_VENTA : habilita
  PUNTO_DE_VENTA ||--o{ COMPROBANTE : numera
  COMPROBANTE ||--|{ LINEA_DE_COMPROBANTE : tiene
  COMPROBANTE ||--o{ ENVIO_ARCA : intenta
  VENTA ||--o| COMPROBANTE : "comprobanteFiscalId"
  CLIENTE ||--o{ COMPROBANTE : recibe
  DOCUMENTO_PREVIO |o--o| COMPROBANTE : termina
```

| Entidad | Campo | Regla | Estado |
|---|---|---|---|
| `Venta` | `estadoComprobante` | Nace `PENDIENTE`; pasa a `EMITIDO` al autorizarse | EXISTENTE (solo `PENDIENTE` se escribe) |
| `Empresa` | `cuit`, `cuitEstado` | Único; `VALIDADO` para emitir | EXISTENTE |
| `Comprobante` | `businessId`, `puntoVenta`, `tipo`, `numero` | Único por negocio, punto y tipo | PROPUESTO |
| `Comprobante` | `cae`, `caeVence`, `estado` | Inmutable al autorizarse | PROPUESTO |
| `Comprobante` | Copia de emisor, receptor, líneas, alícuotas y totales | Instantánea fija | PROPUESTO |
| `EnvioArca` | `claveIdempotencia` | Única por negocio | PROPUESTO |
| `ParametroArca` | Tipos de comprobante, condiciones del receptor, tipos de documento, alícuotas, monedas | Se sincroniza, no se escribe a mano | PROPUESTO |

Códigos del primer alcance (a confirmar en homologación): clase A 1/2/3, B 6/7/8, C 11/12/13 (factura, nota de débito, nota de crédito); documento 80 CUIT, 86 CUIL, 87 CDI, 96 DNI, 99 sin identificar.

## 21. Estados y transiciones

### 21.1 Comprobante y documento previo (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PENDING_AUTHORIZATION
  PENDING_AUTHORIZATION --> AUTHORIZED
  PENDING_AUTHORIZATION --> REJECTED
  PENDING_AUTHORIZATION --> AUTHORIZATION_UNKNOWN: sin respuesta
  AUTHORIZATION_UNKNOWN --> AUTHORIZED: la consulta lo encuentra
  AUTHORIZATION_UNKNOWN --> PENDING_AUTHORIZATION: la consulta no lo encuentra
  REJECTED --> DRAFT: corregir datos
  AUTHORIZED --> [*]
```

### 21.2 Estado de comprobante de la venta (EXISTENTE el campo)

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: toda venta nace así
  PENDIENTE --> EMITIDO: comprobante autorizado (PROPUESTO)
  PENDIENTE --> NO_CORRESPONDE: con motivo (PROPUESTO, D-BIL-04)
  EMITIDO --> [*]
  NO_CORRESPONDE --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Facturación — contexto
  Person(duenio, "Dueño o vendedor")
  Person(cliente, "Cliente")
  System(sys, "Wapsell", "Panel y API")
  System_Ext(arca, "ARCA", "WSAA y WSFEv1")
  Rel(duenio, sys, "Emite y corrige")
  Rel(sys, arca, "Pide CAE")
  Rel(sys, cliente, "Envía el PDF")
```

```mermaid
C4Container
  title Facturación — contenedores
  Container(panel, "Panel", "Remix", "Comprobantes, pendientes, configuración")
  Container(api, "API", "NestJS", "billing (PROPUESTO), sales, arca")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Venta, Empresa y tablas de Billing")
  System_Ext(arca, "ARCA", "WSAA, WSFEv1")
  Rel(panel, api, "Bearer")
  Rel(api, db, "Por negocio")
  Rel(api, arca, "Certificado de Wapsell (D-BIL-01)")
```

```mermaid
C4Component
  title Facturación — componentes
  Container_Boundary(api, "API") {
    Component(bc, "BillingController", "PROPUESTO", "Comprobantes, previos, perfil")
    Component(bs, "BillingService", "PROPUESTO", "Clase, numeración, NC")
    Component(rec, "Conciliador", "PROPUESTO", "Autorizaciones inciertas")
    Component(wsfe, "ArcaWsfeClient", "PROPUESTO (INT)", "Último autorizado, CAE, consulta, parámetros")
    Component(wsaa, "ArcaWsaa", "EXISTENTE", "Ticket por servicio")
    Component(cuit, "BusinessCuitService", "EXISTENTE", "CUIT del negocio")
  }
  Rel(bc, bs, "")
  Rel(bs, wsfe, "")
  Rel(rec, wsfe, "")
  Rel(wsfe, wsaa, "")
  Rel(bs, cuit, "CUIT validado")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| Inicio de sesión WSAA | `arca/arca-wsaa.ts` (ticket por servicio, `ARCA_CUIT`, `ARCA_CERT_PATH`, `ARCA_KEY_PATH`, `ARCA_ENV` por defecto `homo`, `ARCA_TA_DIR`) | EXISTENTE |
| Constancia de inscripción | `arca/arca-padron.client.ts` (`ws_sr_constancia_inscripcion`): estado, nombre y avisos; no lee la condición frente al IVA | EXISTENTE |
| Padrón A13 | `arca/arca-a13.client.ts` (`ws_sr_padron_a13`, OR-B4-059, usado por legajos) | EXISTENTE |
| CUIT del negocio | `arca/business-cuit.controller.ts`, `business-cuit.service.ts`, `cuit-deadline.ts` | EXISTENTE |
| Estado de comprobante | `sales/sales.service.ts` (`sinComprobante`, filtro `estadoComprobante`) | EXISTENTE |
| Billing | — | PROPUESTO |
| WSFEv1 | — | PROPUESTO (en INT) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

| Método | Ruta | Permiso | Para qué |
|---|---|---|---|
| GET | `/ventas?estadoComprobante=` | Ventas | Filtrar y contar `sinComprobante` |
| GET | `/negocio/cuit` | `PAYMENTS_CONFIGURE` | Estado, días restantes, si está limitado |
| PUT | `/negocio/cuit` | `PAYMENTS_CONFIGURE` | Cargar o cambiar; se valida con ARCA |
| POST | `/negocio/cuit/verificar` | `PAYMENTS_CONFIGURE` | Volver a consultar ARCA y Mercado Pago |

### 24.2 PROPUESTO (candidatos de v0.1)

| Método | Ruta | Permiso |
|---|---|---|
| POST, GET | `/billing/pre-invoices` | `BILLING_PRE_INVOICE`, `BILLING_VIEW` |
| POST | `/billing/pre-invoices/:id/cancel` | `BILLING_PRE_INVOICE_CANCEL` |
| POST, GET | `/billing/documents` (con `Idempotency-Key`) | `BILLING_ISSUE`, `BILLING_VIEW` |
| GET | `/billing/documents/:id/pdf` | `BILLING_VIEW` |
| POST | `/billing/documents/:id/credit-note` | `BILLING_CREDIT_NOTE` |
| POST | `/billing/documents/:id/retry` | `BILLING_ISSUE` |
| GET, PUT | `/billing/issuer-profile` | `BILLING_CONFIGURE` |
| GET, POST | `/billing/points-of-sale`, `/billing/points-of-sale/sync` | `BILLING_CONFIGURE` |
| POST | `/billing/arca/parameters/sync` | `BILLING_CONFIGURE` |
| GET | `/billing/arca/status` | `BILLING_VIEW` |
| GET | `/billing/pendientes` | `BILLING_VIEW` (D-BIL-04) |

Errores tipados: rechazo de ARCA con observaciones, condición del receptor inválida, receptor sin documento sobre el umbral, punto de venta no habilitado, NC que supera el saldo, CUIT no validado.

## 25. Eventos de dominio e integración

| Evento | Dirección | Estado |
|---|---|---|
| `SalesSaleRecognized`, `SalesSaleReturned`, `SalesSaleVoided` | Consume (SSD-SAL-001 §25) | PROPUESTO |
| `SUBSCRIPTION_INVOICE_DUE` | Consume (Plataforma) | PROPUESTO |
| `PRE_INVOICE_CREATED`, `PRE_INVOICE_CANCELLED` | Publica | PROPUESTO |
| `FISCAL_DOCUMENT_REQUESTED`, `FISCAL_DOCUMENT_AUTHORIZED`, `FISCAL_DOCUMENT_REJECTED`, `FISCAL_AUTHORIZATION_UNCERTAIN` | Publica | PROPUESTO |
| `CREDIT_NOTE_AUTHORIZED` | Publica | PROPUESTO |

Todos por el outbox de D2 cuando exista (ADR-013); mientras tanto, Billing actualiza `Venta.estadoComprobante` en su propia transacción.

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.ventas.tsx` | Muestra las ventas de ayer sin comprobante (`pendingReceipts`) | EXISTENTE |
| `_business.panel.cobros.tsx` | CUIT del negocio (`/negocio/cuit`) | EXISTENTE |
| `_business.panel.facturacion*.tsx` | Comprobantes, pendientes y configuración | PROPUESTO, marco `panel-layout`; la configuración sigue D-UI-05 (formulario) |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Fact["Panel · Facturación (PROPUESTO)"]
    V01["BIL-V01 Comprobantes"]
    V02["BIL-V02 Detalle del comprobante"]
    V03["BIL-V03 Pendientes de facturar"]
    V04["BIL-V04 Configuración fiscal"]
  end
  VEN["Ventas (EXISTENTE)"] -- "ventas sin comprobante" --> V03
  V01 --> V02
  V03 --> V02
  V04 -. "requisito para emitir" .-> V01
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Venta confirmada"] --> B{"¿Perfil fiscal y CUIT validado?"}
  B -- No --> C["BIL-V04 Configurar"]
  B -- Sí --> D["Emitir"]
  D --> E{"¿Autorizado?"}
  E -- Sí --> F["BIL-V02 con CAE y PDF"]
  E -- Rechazado --> G["Corregir datos"]
  E -- Sin respuesta --> H["Conciliando"]
```

### 27.3 User journey

```mermaid
journey
  title Primera factura de un monotributista
  section Configurar
    Confirma el perfil precargado de ARCA: 3: Dueño
    Sincroniza el punto de venta: 3: Dueño
  section Vender
    Cobra en el mostrador: 5: Vendedor
    Sale la factura C con CAE: 5: Vendedor
  section Después
    El cliente recibe el PDF: 4: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V03["BIL-V03 Pendientes"]
    K["KPIs: pendientes, más viejas, monto"] --> L["Lista de ventas"] --> S["Emitir seleccionadas"]
  end
  S -- "POST /billing/documents" --> API["API"]
  API -- "CAE" --> V02["BIL-V02 Detalle"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> SinConfigurar
  SinConfigurar --> Lista: perfil y punto de venta listos
  Lista --> Emitiendo
  Emitiendo --> Autorizado
  Emitiendo --> Rechazado
  Emitiendo --> Incierto
  Incierto --> Autorizado: conciliado
```

### BIL-V01 — Comprobantes (PROPUESTO)

| Atributo | Especificación |
|---|---|
| KPIs | Autorizados del período, rechazados, inciertos, documentos previos abiertos |
| Filtros | Período, clase, tipo, estado, cliente |
| Listado | Más nuevo primero, paginado; detalle 7/5 |
| Permiso | `BILLING_VIEW` |

### BIL-V02 — Detalle del comprobante (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Emisor, receptor, líneas, impuestos, CAE y vencimiento, QR, asociados, historial de envíos |
| Acciones | Descargar PDF, nota de crédito, reintentar si está rechazado |

### BIL-V03 — Pendientes de facturar (PROPUESTO; el contador ya EXISTE en Ventas)

| Atributo | Especificación |
|---|---|
| Contenido | Ventas `PENDIENTE` con antigüedad |
| Acciones | Emitir en lote; marcar `NO_CORRESPONDE` con motivo (D-BIL-04) |

### BIL-V04 — Configuración fiscal (PROPUESTO, formulario D-UI-05)

| Atributo | Especificación |
|---|---|
| Contenido | Perfil del emisor, puntos de venta, conexión con ARCA, estado del CUIT |
| Permiso | `BILLING_CONFIGURE` (Owner) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Proceso PI `BIL.EMISION` (caso: comprobante; de pedido a autorizado, rechazado o incierto) y `BIL.PENDIENTE` (caso: venta; de reconocida a emitida).

### 28.B Contrato canónico

`tenant_id` = negocio; `correlation_id` = ventaId; `result` = `AUTHORIZED`, `REJECTED`, `UNKNOWN`; `source` = `api.billing`; sin montos ni datos del receptor en el evento.

### 28.C Análisis

- Tiempo entre venta y comprobante.
- Rechazos por motivo de ARCA.
- Inciertos y tiempo de conciliación.

### 28.D Data Mining

Ninguno al inicio.

### 28.E Process Mining

Conformidad: ninguna venta reconocida sin comprobante después de N días; ningún número salteado por punto de venta y tipo.

### 28.F Visualización

BIL-V01 y Reportes (libro IVA como vista, D-RPT-07).

### 28.G Gobierno de datos

Los comprobantes se conservan según la ley (plazo a confirmar con el contador); certificados y claves solo por referencia, nunca en la base.

## 29. Seguridad y aislamiento multi-tenant

- Tablas de Billing con `businessId` y RLS desde el inicio (PROPUESTO).
- La clave del certificado nunca sale del servidor; se lee desde `ARCA_KEY_PATH` (EXISTENTE).
- El CUIT del negocio es único: un CUIT, un negocio (EXISTENTE).
- Separación entre configurar (Owner) y emitir (D-BIL-07).

## 30. Integridad transaccional y concurrencia

- Numeración bajo bloqueo por (negocio, punto de venta, tipo) y número asignado solo al autorizar (BR-BIL-005).
- Idempotencia por clave en la emisión (BR-BIL-006).
- Conciliación antes de reintentar (BR-BIL-007).
- La venta pasa a `EMITIDO` en la misma transacción que guarda el CAE (PROPUESTO).

## 31. Auditoría y trazabilidad

Hoy se audita `CUIT_CARGADO` y `CUIT_VERIFICADO`. Propuesto: alta, conversión y anulación de documentos previos; emisión, rechazo y NC; cambio del perfil fiscal; cada envío a ARCA con su respuesta guardada en `EnvioArca`.

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Ventas sin comprobante | EXISTENTE (`sinComprobante`) |
| `billing.arca.latency`, rechazos e inciertos | PROPUESTO |
| Fallas de WSAA (`arca.wsaa.failed` en el log) | EXISTENTE |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-BIL-01 | Emisión en mostrador | p95 menor a 5 s con ARCA respondiendo (PROPUESTO) |
| NFR-BIL-02 | Números | Cero saltos y cero duplicados por punto y tipo |
| NFR-BIL-03 | Disponibilidad | Si ARCA cae, la venta no se frena: queda pendiente |
| NFR-BIL-04 | Homologación | Todo se prueba en `homo` antes de `prod` (`ARCA_ENV`) |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `arca/cuit.spec.ts`, `cuit-deadline.spec.ts`, `arca-xml.spec.ts`, `arca-a13.spec.ts`, `identity-match.spec.ts` | CUIT, plazos, lectura de ARCA | EXISTENTE |
| Clase por combinación de condiciones | UAT-BIL-001 | PROPUESTO |
| Emisión concurrente | UAT-BIL-004 | PROPUESTO |
| Corte y conciliación contra un ARCA simulado | UAT-BIL-006 | PROPUESTO |
| QR | UAT-BIL-007 | PROPUESTO |
| Homologación de ARCA | Extremo a extremo | PROPUESTO |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-BIL-001 | Cada combinación de condiciones produce la clase esperada |
| UAT-BIL-002 | Una condición de receptor inválida se rechaza antes de ARCA |
| UAT-BIL-003 | Un consumidor final sobre el umbral sin documento no pide CAE |
| UAT-BIL-004 | Dos emisiones concurrentes no repiten número |
| UAT-BIL-005 | La misma clave devuelve el mismo comprobante |
| UAT-BIL-006 | Un corte se concilia sin duplicar ni saltear |
| UAT-BIL-007 | El QR decodifica a los datos del comprobante |
| UAT-BIL-008 | Lo autorizado no se edita y la NC no supera la factura |
| UAT-BIL-009 | Toda venta reconocida termina con factura autorizada |
| UAT-BIL-010 | Un negocio no ve ni emite con datos de otro |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| Tablas de Billing | Sí, aditiva | Nada existente cambia |
| `Venta.comprobanteFiscalId` | Sí, columna opcional | Ventas viejas sin comprobante |
| Ventas `PENDIENTE` anteriores a Billing | No (datos) | Lote o `NO_CORRESPONDE` (D-BIL-04) |
| `Cliente.condicionIva` a la tabla de ARCA | Sí, con mapeo | D-BIL-06 |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-BIL-01 | Se acumulan ventas sin factura (riesgo legal) | Priorizar Billing (D-SAL-08 dejó A en el roadmap) y bandeja (D-BIL-04) |
| R-BIL-02 | ARCA no acepta fechas viejas para el lote | Validar márgenes en homologación y con el contador |
| R-BIL-03 | Condición de IVA en texto libre imposible de mapear | D-BIL-06 |
| R-BIL-04 | Delegación al CUIT de Wapsell: un certificado para todos | D-BIL-01; rotación y custodia del certificado |
| R-BIL-05 | OR-B4-058 y OR-B4-059 están citadas en el código, pero no las encontré en `docs/` | Registrarlas (A verificar) |

### 37.2 Decisiones

Heredadas: ADR-006, 009, 012, 015; D-SAL-08 B. Siguen OPEN desde v0.1 y se reparten abajo: credenciales, momento de emisión, envío, proveedor externo, alcance de RG 5614 en clase C, lista de condiciones del receptor, emisor de la suscripción.

Nuevas, **APROBADAS** por el Owner el 2027-01-02, todas en la opción A. Quedan a confirmar con el contador antes de emitir en producción; D-BIL-02 choca con CON-015 y es la primera a confirmar:

| ID | Pregunta | A | B | C | Decisión |
|---|---|---|---|---|---|
| D-BIL-01 | ¿Con qué credenciales se habla con ARCA? | Delegación del servicio de factura electrónica al CUIT de Wapsell, con el certificado que `ArcaWsaa` ya usa | Certificado propio de cada negocio | Proveedor externo de facturación | **A** (Owner, 2027-01-02) |
| D-BIL-02 | ¿Cuándo se emite la factura de lo vendido online, que se paga antes? | Al aprobarse el pago | Al entregarse, cuando nace la venta (OR-B4-056) | Al confirmar el pedido | **A** (Owner, 2027-01-02) |
| D-BIL-03 | ¿Quién factura el envío (`costoEnvio`)? | El negocio, como línea del mismo comprobante, cuando el envío lo presta el negocio | Lo factura quien presta el envío | No se factura | **A** (Owner, 2027-01-02) |
| D-BIL-04 | ¿Qué pasa con las ventas `PENDIENTE` de antes de Billing? | Bandeja: el negocio emite en lote lo que ARCA acepte por fecha y marca `NO_CORRESPONDE` con motivo lo que no lleva factura | Emitir todo en automático | Dejarlas sin factura | **A** (Owner, 2027-01-02) |
| D-BIL-05 | ¿De dónde sale el perfil fiscal del emisor? | Lo guarda Billing, precargado desde la constancia de ARCA, y el Owner lo confirma | El legajo del Owner | A mano | **A** (Owner, 2027-01-02) |
| D-BIL-06 | ¿Cómo se guarda la condición de IVA del receptor? | Con el código de la tabla de ARCA (RG 5616) sincronizada; Clientes guarda el código | Mapear el enum de 4 valores de Proveedor | Texto libre como hoy | **A** (Owner, 2027-01-02) |
| D-BIL-07 | ¿Cómo se reparten los permisos? | Owner configura y hace NC; Owner y Admin emiten y ven; Vendedor emite su venta y crea previos | Un solo permiso de facturación | Solo el Owner | **A** (Owner, 2027-01-02) |
| D-BIL-08 | ¿Los documentos previos vencen? | Plazo por negocio, 30 días por defecto, con alerta; nunca se anulan con venta o pago | Sin plazo | Se anulan solos | **A** (Owner, 2027-01-02) |
| D-BIL-09 | ¿Cómo recibe el cliente su comprobante? | PDF con QR guardado al autorizar y enviado por el canal de la venta (mail o chat), con link | Se genera al pedirlo | Solo descarga en el panel | **A** (Owner, 2027-01-02) |

Notas: D-BIL-05 — la constancia de ARCA hoy no trae la condición frente al IVA del emisor, así que ese dato lo elige el Owner al confirmar. D-BIL-06 — queda alineada con D-CUS-03, que ya guarda `CondicionIvaReceptor` en `Cliente`; falta sincronizar la tabla de ARCA (RG 5616).

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-BIL-001..004 | ADR-006, RG 5616, RG 5700 | P-BIL-02.1 | `/billing/documents` | BIL-V02 | UAT-BIL-001..003 |
| BR-BIL-005..007 | v0.1 | P-BIL-02.2, P-BIL-03 | `/billing/documents`, `/retry` | BIL-V01 | UAT-BIL-004..006 |
| BR-BIL-008, 009 | RG 4892, RG 5614 | P-BIL-04, 07 | `/credit-note`, `/pdf` | BIL-V02 | UAT-BIL-007, 008 |
| BR-BIL-010, 012 | ADR-015, D-SAL-08 | P-BIL-00, 06 | `/ventas?estadoComprobante`, `/billing/pendientes` | BIL-V03 | UAT-BIL-009 |
| BR-BIL-011 | v0.1 | P-BIL-05 | `/pre-invoices` | BIL-V01 | UAT-BIL-009 |
| BR-BIL-013, 014 | OR-B4-058 | P-BIL-CUIT | `/negocio/cuit` | BIL-V04 | `cuit-deadline.spec` |

## 39. Diagramas de secuencia

### 39.1 Emitir una factura (PROPUESTO)

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant B as BillingService
  participant DB as PostgreSQL
  participant W as ArcaWsfeClient
  participant A as ARCA
  V->>B: emitir venta con clave de idempotencia
  B->>B: clase, receptor y umbral
  B->>DB: bloqueo por negocio, punto y tipo
  B->>W: último autorizado
  W->>A: FECompUltimoAutorizado
  B->>W: pedir CAE con número + 1
  W->>A: FECAESolicitar
  A-->>W: CAE o rechazo
  B->>DB: comprobante y venta EMITIDO
  B-->>V: PDF con QR
```

### 39.2 Conciliar un corte (PROPUESTO)

```mermaid
sequenceDiagram
  participant R as Conciliador
  participant W as ArcaWsfeClient
  participant A as ARCA
  participant DB as PostgreSQL
  R->>DB: comprobantes en AUTHORIZATION_UNKNOWN
  R->>W: consultar el número pedido
  W->>A: FECompConsultar
  alt lo encuentra
    R->>DB: AUTHORIZED con el CAE
  else no lo encuentra
    R->>DB: volver a PENDING_AUTHORIZATION
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-BIL-001-bpmn/BIL-emision-con-arca.bpmn`](SSD-BIL-001-bpmn/BIL-emision-con-arca.bpmn) | P-BIL-02 y 03: emisión, numeración y conciliación | Vendedor, Sistema, ARCA | TO-BE conceptual |
| [`SSD-BIL-001-bpmn/BIL-ventas-pendientes.bpmn`](SSD-BIL-001-bpmn/BIL-ventas-pendientes.bpmn) | P-BIL-00 y 06: venta pendiente y lote | Dueño, Sistema | AS-IS (marca y conteo) y TO-BE (bandeja) |
