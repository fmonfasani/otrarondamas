# SSD-CUS-001 — Clientes: ficha del cliente, mayoristas, legajo, fidelización y etiquetas

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-CUS-001. El archivo conserva el nombre `SPEC-CUS-001_Customers_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.4 (D-CUS-03 implementado) — sucede a 0.3 |
| Estado | **DRAFT**. Decisiones nuevas D-CUS-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-011, ADR-013, ADR-015, OR-B4-021, OR-B4-022, OR-B4-027, OR-B4-051, las fases 1 a 5 de fidelización confirmadas con el Owner y la cuenta del cliente por tienda (7A, Owner 2026-12-11) |
| Fecha | 2026-12-19 |
| Dominio | Customers |
| Se usa en | **Panel** (Clientes) y, del lado del cliente, cuenta y legajo en la tienda |
| Absorbe | Fidelización (`loyalty/`, sin SSD propio) y, según D-MSG-07, las etiquetas de cliente |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | IAM (cuenta del comprador y de la tienda), SAL, ORD, MSG, PAY (cuenta corriente), BIL, Auditoría |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-CUS-001-bpmn/`](SSD-CUS-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (ficha, nivel calculado, mayoristas con invitación y legajo, reglas de fidelización, etiquetas, cuenta por tienda, vínculo con el comprador), 3 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-CUS-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-CUS con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC): 01 A, 02 A, 03 A, 04 C, 05 C, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO (o FUERA DEL MVP, DESCARTADO o EXISTENTE donde la opción lo dice) |
| 0.4 | 2027-01-02 | D-CUS-03 implementado (PR aparte): la ficha guarda tipo de documento (`CUIT`, `CUIL`, `CDI`, `DNI` = 80, 86, 87, 96), número y condición frente al IVA de la lista cerrada de ARCA (`CondicionIvaReceptor`), más la razón social, para todos los clientes. El número se valida (dígito verificador en CUIT, CUIL y CDI; 7 u 8 números en DNI). Migración aditiva: `cuit` y `condicionIva` en texto quedan; las columnas nuevas se completan donde el dato viejo se lee sin dudas, y el legajo aprobado completa lo que falta en la ficha |

## 2. Resumen ejecutivo

Clientes responde tres preguntas: **quién compra**, **cuánto compra** y **qué condiciones tiene**.

Analogía: es el fichero de clientes del almacén. Cada ficha tiene nombre y teléfono; algunos son mayoristas, con su carpeta de papeles aprobada; y los que vuelven seguido suben de nivel y reciben descuentos.

Dónde está hoy (verificado en `26c3d9f`):
- **Ficha** (`Cliente`, una por negocio): nombre, email (único por negocio), teléfono, dirección en texto, activo y marca de mayorista. Alta y edición desde el panel; los demás clientes nacen solos al registrarse en la tienda o al escribir por el chat.
- **Nivel** `NUEVO`, `FRECUENTE` o `VIP`, calculado al vuelo por cantidad de ventas confirmadas y pedidos confirmados (umbrales 3 y 10, configurables por variables de entorno); nunca se guarda.
- **Reglas de fidelización:** descuento por nivel mínimo, con alcance opcional por categoría, marca y cantidad mínima; gana la regla de mayor descuento y no se suman; solo API, sin pantalla.
- **Mayoristas:** invitación, activación que crea el cliente mayorista con legajo pendiente, legajo con CUIT, razón social, condición frente al IVA y documentos, y aprobación con `CUSTOMERS_MANAGE`. Marcar o desmarcar a alguien como mayorista exige `PRICING_CHANGE` y se audita.
- **Cuenta en la tienda:** la ficha guarda la contraseña o Google de la cuenta por tienda (7A) y el vínculo con la cuenta universal del comprador (`compradorId`); la vista del equipo nunca muestra credenciales.
- **Huecos:** no hay forma de desactivar un cliente desde el panel; `limiteCredito` existe en la tabla y nadie lo usa; la condición frente al IVA es texto libre (Billing pide lista cerrada); no hay unión de fichas duplicadas ni consentimientos; la lista sin búsqueda trae todos los clientes y calcula el nivel de a uno.

## 3. Contexto del negocio

El comercio chico conoce a sus clientes por nombre. Wapsell suma la ficha automática (tienda y chat), el mayorista con precio propio y un programa de fidelización simple por cantidad de compras.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-CUS-01 | Que el equipo nunca vea credenciales del cliente | Toda respuesta pasa por `toCustomerView` |
| O-CUS-02 | Que el precio mayorista solo lo dé quien puede cambiar precios | `CUSTOMER_WRITE` exige `PRICING_CHANGE` para `esMayorista` |
| O-CUS-03 | Que el nivel nunca quede desactualizado | Nivel calculado, no guardado |
| O-CUS-04 | Que un mayorista compre con datos fiscales verificados | Legajo aprobado antes de operar (A verificar el bloqueo) |
| O-CUS-05 | Que facturar a un cliente tenga sus datos de receptor | Documento y condición frente al IVA de lista cerrada (D-CUS-03) |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- perfil (`EXISTENTE`); contactos (`EXISTENTE` parcial: un email y un teléfono); direcciones (`EXISTENTE` parcial: texto en la ficha; las direcciones de envío son del comprador, `CompradorDireccion`);
- datos fiscales del receptor (`EXISTENTE` parcial: CUIT, razón social y condición frente al IVA en texto, solo desde el legajo mayorista: D-CUS-03);
- etiquetas (`EXISTENTE`, hoy en Mensajería: D-CUS-06);
- actividad e historial referenciado (`EXISTENTE` parcial: el nivel cuenta ventas y pedidos; no hay línea de tiempo);
- tareas de CRM (`no existe`); consentimientos (`no existe`, D-CUS-05);
- fidelización (`EXISTENTE`).

**Excluye:**
- saldos y deudas (`CuentaCorriente`, `Deuda`): Cuentas por Cobrar, documentadas en SSD-PAY-001 y SSD-SAL-001 (ADR-011);
- conversaciones (MSG);
- la cuenta universal del comprador y su unión (SSD-IAM-001 e IAM-002);
- direcciones de envío del comprador (`store/addresses.service.ts`, CHK).

## 6. Actores, roles y permisos

| Actor | Qué hace |
|---|---|
| OWNER, ADMIN | Todo: ficha, mayoristas, legajos, reglas de fidelización |
| VENDEDOR | Ve y edita fichas (`CUSTOMERS_VIEW`, `CUSTOMERS_MANAGE`); no marca mayoristas |
| GESTOR_DE_STOCK, REPARTIDOR | Nada de clientes |
| Cliente de la tienda | Su cuenta y, si es mayorista, su legajo (`CUSTOMER_POLICY`) |
| Sistema | Crea fichas desde la tienda y el chat; calcula el nivel; aplica reglas |

| Permiso | Para qué | Quién (matriz AUTH-04) |
|---|---|---|
| `CUSTOMERS_VIEW` | Lista y ficha | OWNER, ADMIN, VENDEDOR |
| `CUSTOMERS_MANAGE` | Alta y edición; legajos mayoristas pendientes y aprobación | OWNER, ADMIN, VENDEDOR |
| `PRICING_CHANGE` | Marcar mayorista (`CUSTOMER_WRITE`); reglas de fidelización | OWNER, ADMIN |
| `USERS_MANAGE` | Invitar a un cliente mayorista (`POST /invitaciones/mayorista`, IAM) | OWNER, ADMIN |
| `CUSTOMER_POLICY` | Legajo propio del cliente mayorista | Cliente con sesión |

v0.1 proponía `CUSTOMER_EXPORT` y `CONSENT_MANAGE`: no existen (D-CUS-05, D-CUS-09). La aprobación de legajos con `CUSTOMERS_MANAGE` deja que un VENDEDOR apruebe un mayorista, aunque no pueda marcarlo como tal desde la ficha (D-CUS-02).

## 7. Contexto del dominio y DDD

Subdominio **de soporte**. Lenguaje: cliente, ficha, mayorista, legajo, nivel, regla de fidelización, etiqueta, cuenta en la tienda.

v0.1 separaba identidad y consentimiento como dimensiones. En el AS-IS la identidad del cliente está repartida: `Cliente` (por negocio), la cuenta por tienda dentro de la misma ficha (`passwordHash`, `googleId`) y la cuenta universal `Comprador` (IAM), unida por `compradorId`.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  CUS["Clientes (CUS)<br/>Cliente, nivel, reglas de fidelización, legajo mayorista"]
  IAM["IAM<br/>Comprador, cuenta por tienda"]
  SAL["Ventas (SAL)"]
  ORD["Pedidos (ORD)"]
  CAT["Catálogo (CAT)<br/>precio mayorista, best-price"]
  MSG["Mensajería (MSG)<br/>etiquetas, lastSeenAt"]
  AR["Cuentas por Cobrar<br/>CuentaCorriente, Deuda"]
  BIL["Facturación (BIL)"]
  ORG["Organización (ORG)<br/>Legajo"]
  IAM -->|"compradorId, credenciales de la tienda"| CUS
  CUS -->|"nivel y mayorista"| CAT
  SAL -->|"ventas confirmadas"| CUS
  ORD -->|"pedidos confirmados"| CUS
  CUS -->|"customerId"| MSG
  CUS -->|"clienteId"| AR
  CUS -. "receptor (D-CUS-03)" .-> BIL
  ORG -->|"Legajo del cliente mayorista"| CUS
```

| Relación | Tipo | Estado |
|---|---|---|
| CUS → CAT | `best-price.ts` usa el precio mayorista y el descuento del nivel | EXISTENTE |
| SAL, ORD → CUS | Cuentan para el nivel | EXISTENTE |
| IAM ↔ CUS | Cuenta por tienda en `Cliente`; `Comprador` unido por `compradorId` | EXISTENTE (D-IAM-03) |
| ORG ↔ CUS | `Legajo.clienteId`: el legajo mayorista usa la tabla del legajo del personal | EXISTENTE (D-CUS-08) |
| CUS → BIL | Datos del receptor | EXISTENTE en la ficha (D-CUS-03 A); falta que Facturación lo lea |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| IAM | Cuenta por tienda, comprador, invitación mayorista | EXISTENTE |
| SAL, ORD | Historial para el nivel; descuento aplicado | EXISTENTE |
| CAT | Precio mayorista y regla de fidelización en el precio de la línea | EXISTENTE |
| MSG | Etiquetas, último visto en el chat | EXISTENTE |
| ORG | Tabla `Legajo` y documentos | EXISTENTE |
| ARCA | Validación de CUIT (`arca/`) | EXISTENTE (A verificar si el legajo del cliente la usa) |
| Auditoría | `CLIENTE_MAYORISTA` | EXISTENTE |
| BIL | Receptor de la factura | PROPUESTO (D-CUS-03 A, aprobada 2026-12-28) |

## 10. Glosario

| Término | Significado |
|---|---|
| Cliente | Ficha de una persona o empresa que compra en un negocio |
| Mayorista | Cliente que paga el precio mayorista (`esMayorista`) |
| Legajo del cliente | Carpeta del mayorista: CUIT, razón social, condición frente al IVA y documentos |
| Nivel | NUEVO, FRECUENTE o VIP, según cuántas compras confirmadas tiene |
| Regla de fidelización | Descuento para un nivel mínimo, con alcance opcional |
| Etiqueta | Marca de color sobre el cliente, visible en Mensajes |
| Cuenta en la tienda | Usuario del cliente en la tienda de un negocio (7A) |
| Comprador | Cuenta universal para todas las tiendas (IAM) |

## 11. Procesos AS-IS

**P-CUS-01 Ver clientes.** `/panel/clientes` → `GET /clientes?search=` (`CUSTOMERS_VIEW`): orden por nombre; con búsqueda (nombre o email) hasta 50; sin búsqueda, todos. Cada uno con su nivel calculado (`customers.service.ts:40-80`). Ficha: `GET /clientes/:id`.

**P-CUS-02 Alta y edición.** Intents `create`, `update` → `POST /clientes`, `PATCH /clientes/:id` (`CUSTOMER_WRITE`): nombre, email, teléfono, dirección, mayorista. Email único por negocio («Ya existe un cliente con el email …»). Marcar o desmarcar mayorista suma `PRICING_CHANGE` y audita `CLIENTE_MAYORISTA` (OR-B4-051). No se puede desactivar ni borrar.

**P-CUS-03 Fichas automáticas.** La cuenta en la tienda crea o completa la ficha (`/auth/cliente/negocio/:slug/*`, IAM P-IAM-10), con confirmación de email (7A); el comprador universal queda unido por `compradorId` (IAM-002). El chat guarda `lastSeenAt` (MSG).

**P-CUS-04 Nivel.** `calculateLevel`: ventas `CONFIRMADA` + pedidos `CONFIRMADO` del cliente; ≥ 10 VIP, ≥ 3 FRECUENTE, si no NUEVO (`FIDELIZACION_UMBRAL_VIP`, `FIDELIZACION_UMBRAL_FRECUENTE`).

**P-CUS-05 Reglas de fidelización.** `/reglas-fidelizacion` (`PRICING_CHANGE`): listar, ver, crear, editar. Nivel mínimo, descuento, alcance opcional (familia, subfamilia, tipo, subtipo, marca) y cantidad mínima por ítem. En la venta, gana la regla de mayor descuento; sin cliente no aplica ninguna; compite con oferta y demás en `best-price.ts` (OR-B4-051). **Sin pantalla en el panel.**

**P-CUS-06 Mayorista por invitación.** `POST /invitaciones/mayorista` (IAM) → el cliente activa (`mayorista/activar`) y nace como mayorista con `estadoLegajo = PENDIENTE` → completa su legajo en la tienda (`/legajo/cliente/mi-legajo`: CUIT, razón social, condición frente al IVA y documentos) → el negocio ve los pendientes (`GET /legajo/cliente/pendientes`) y aprueba (`PATCH /legajo/cliente/:clienteId/aprobar`, `CUSTOMERS_MANAGE`). **Sin pantalla en el panel** para pendientes y aprobación (A verificar).

**P-CUS-07 Etiquetas.** Crear, renombrar y borrar (`MESSAGING_MANAGE`, hasta 30) y asignar a un cliente (`MESSAGING_USE`), desde Mensajes (SSD-MSG-001 P-MSG-08).

**P-CUS-08 Escribirle.** Intent `message` en Clientes abre una conversación (`POST /messaging/conversations`).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-CUS-02 | Desactivar un cliente | PROPUESTO (D-CUS-01 A, aprobada 2026-12-28) |
| P-CUS-06 | Quién aprueba un legajo mayorista | PROPUESTO (D-CUS-02 A, aprobada 2026-12-28) |
| P-CUS-02, 06 | Datos del receptor para facturar | EXISTENTE en la ficha (D-CUS-03 A); falta que Facturación lo lea |
| Ficha | Unir duplicados | PROPUESTO (D-CUS-04 C, aprobada 2026-12-28) |
| Ficha | Consentimientos | PROPUESTO (D-CUS-05 C, aprobada 2026-12-28) |
| P-CUS-07 | Etiquetas en Clientes | PROPUESTO (D-CUS-06 A, aprobada 2026-12-28) |
| P-CUS-05, 06 | Pantallas de reglas y legajos | PROPUESTO (D-CUS-07 A, aprobada 2026-12-28) |
| Datos | `limiteCredito` sin uso | PROPUESTO (D-CUS-08 A, aprobada 2026-12-28) |
| P-CUS-01 | Paginación y nivel en lote | PROPUESTO (D-CUS-09 A, aprobada 2026-12-28) |
| Todos | Eventos por outbox | PROPUESTO (§25) |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-CUS-01 | Ver clientes | CUSTOMERS_VIEW | — |
| P-CUS-02 | Alta y edición | CUSTOMERS_MANAGE (+ PRICING_CHANGE) | — |
| P-CUS-03 | Fichas automáticas | Sistema | — |
| P-CUS-04 | Nivel | Sistema | `CUS-nivel-y-descuento.bpmn` |
| P-CUS-05 | Reglas de fidelización | PRICING_CHANGE | `CUS-nivel-y-descuento.bpmn` |
| P-CUS-06 | Mayorista por invitación | USERS_MANAGE, cliente, CUSTOMERS_MANAGE | `CUS-mayorista.bpmn` |
| P-CUS-07 | Etiquetas | MESSAGING_* | — |
| P-CUS-08 | Escribirle | MESSAGING_USE | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-CUS-01 | Cargar un cliente | Ficha creada | Email repetido → 400 |
| UC-CUS-02 | Marcarlo mayorista | Paga precio mayorista | Sin `PRICING_CHANGE` → 403 |
| UC-CUS-03 | Ver su nivel | VIP después de 10 compras | Ventas sin cliente no cuentan |
| UC-CUS-04 | Regla «VIP 10 % en bebidas» | Se aplica en la venta | Hay oferta mejor → gana la oferta |
| UC-CUS-05 | Invitar un mayorista | Activa y completa el legajo | Legajo incompleto → no se aprueba |
| UC-CUS-06 | Dar de baja a un cliente | — | Hoy no se puede (D-CUS-01) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-CUS-01 | Como dueño quiero premiar a los clientes que vuelven | Dado una regla VIP de 10 %, cuando un VIP compra, entonces paga con 10 % si no hay un precio mejor |
| HU-CUS-02 | Como dueño quiero vender a precio mayorista solo a quien aprobé | Dado un mayorista con legajo aprobado, entonces ve y paga el precio mayorista |
| HU-CUS-03 | Como vendedor quiero cargar un cliente rápido | Dado nombre y teléfono, entonces la ficha queda creada |
| HU-CUS-04 | Como cliente quiero que nadie del negocio vea mi contraseña | Dado mi cuenta en la tienda, entonces la ficha del equipo no muestra credenciales |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-CUS-001 | Clientes es dueño de la ficha; saldos y deudas son de Cuentas por Cobrar (v0.1 inv. 1, ADR-011) | `customers.service.ts:33-35` | EXISTENTE |
| BR-CUS-002 | Toda operación valida negocio, actor y permiso (v0.1 inv. 2) | `@CanonicalPermission`; cliente Prisma por negocio | EXISTENTE |
| BR-CUS-003 | El equipo nunca ve credenciales del cliente | `toCustomerView` | EXISTENTE |
| BR-CUS-004 | Email único por negocio | `@@unique([businessId, email])` y control previo | EXISTENTE |
| BR-CUS-005 | Un comprador universal se une a lo sumo a una ficha por negocio | `@@unique([businessId, compradorId])` | EXISTENTE |
| BR-CUS-006 | Marcar mayorista exige `PRICING_CHANGE` y se audita | `CUSTOMER_WRITE`, `CLIENTE_MAYORISTA` | EXISTENTE |
| BR-CUS-007 | El nivel se calcula al vuelo y nunca se guarda | `calculateLevel` | EXISTENTE |
| BR-CUS-008 | Umbrales: FRECUENTE desde 3 y VIP desde 10 compras confirmadas | Variables de entorno con esos valores por defecto | EXISTENTE (D-CUS-09) |
| BR-CUS-009 | El nivel requerido de una regla es un mínimo: un VIP recibe también las reglas de FRECUENTE y NUEVO | `loyalty.service.ts:9` | EXISTENTE |
| BR-CUS-010 | Si varias reglas aplican, gana la de mayor descuento; nunca se suman | `calculateApplicableDiscount` | EXISTENTE |
| BR-CUS-011 | Sin cliente identificado no aplica ninguna regla | Ídem | EXISTENTE |
| BR-CUS-012 | La cantidad mínima de una regla se compara con el ítem, no con el carrito | Ídem | EXISTENTE |
| BR-CUS-013 | El descuento de fidelización compite con los demás y gana el menor precio | `best-price.ts` (OR-B4-051) | EXISTENTE |
| BR-CUS-014 | Un mayorista invitado nace con legajo PENDIENTE y lo aprueba el negocio | `activate-wholesale-invitation.dto.ts`, `dossier.customer.controller.ts` | EXISTENTE |
| BR-CUS-015 | El legajo del mayorista exige CUIT, razón social y condición frente al IVA | `dossier.service.ts:413` | EXISTENTE |
| BR-CUS-016 | Los datos del receptor siguen la lista de ARCA (documentos 80, 86, 87, 96 y condición cerrada) (v0.1) | Lista cerrada en la ficha | EXISTENTE (D-CUS-03 A) |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 400 | Email repetido | «Ya existe un cliente con el email …» |
| 404 | Cliente de otro negocio o inexistente | «Cliente no encontrado» |
| 403 | Mayorista sin `PRICING_CHANGE` | Motor de autorización |
| 400 | Email inválido | Validación del DTO |
| 400 | Legajo incompleto al pedir aprobación | Mensaje de `dossier.service.ts` (A verificar el texto) |
| 403 | Reglas de fidelización sin `PRICING_CHANGE` | Motor de autorización |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Cliente {
    <<Aggregate Root>>
    +nombre
    +email
    +telefono
    +direccion
    +activo
    +esMayorista
    +estadoLegajo
    +cuit
    +razonSocial
    +condicionIva
    +tipoDocumento
    +numeroDocumento
    +condicionIvaReceptor
    +compradorId
    +lastSeenAt
    +nivel() calculado
  }
  class CuentaTienda {
    <<Valor dentro de Cliente>>
    +passwordHash
    +googleId
    +emailVerificadoAt
  }
  class ReglaFidelizacion {
    <<Aggregate Root>>
    +nivelRequerido
    +descuentoPorcentaje
    +alcance
    +cantidadMinima
    +activo
  }
  class LegajoCliente {
    <<ORG: Legajo>>
    +documentos
    +estado
  }
  class CustomerLabel {
    +nombre
    +color
  }
  Cliente *-- CuentaTienda
  Cliente "1" --> "0..1" LegajoCliente
  Cliente "*" --> "*" CustomerLabel
  ReglaFidelizacion ..> Cliente : por nivel
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Cliente` | CUS (credenciales de la tienda: IAM) | Por negocio | EXISTENTE |
| `ReglaFidelizacion` | CUS | Por negocio | EXISTENTE |
| `CustomerLabel`, `CustomerLabelAssignment` | MSG hoy (D-CUS-06) | Por negocio | EXISTENTE |
| `Legajo` (con `clienteId`), `DocumentoLegajo` | ORG | Por negocio | EXISTENTE |
| `CuentaCorriente`, `Deuda` | Cuentas por Cobrar (PAY, SAL) | Por negocio | EXISTENTE (fuera de este SSD) |

**Equivalencias con v0.1:** `Customer` = `Cliente`; `CustomerIdentity` = cuenta por tienda dentro de `Cliente` más `Comprador` (IAM); `CustomerAddress` = `Cliente.direccion` (texto) y `CompradorDireccion` (CHK); `CustomerLabel` = `CustomerLabel`; `CustomerActivity` = no existe como tabla (el nivel lee ventas y pedidos); `CRMTask` = no existe; `Consent` = no existe (D-CUS-05).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ Cliente : "clientes"
  Comprador |o--o{ Cliente : "compradorId (uno por negocio)"
  Cliente ||--o| Legajo : "legajo mayorista"
  Cliente ||--o{ CustomerLabelAssignment : "etiquetas"
  CustomerLabel ||--o{ CustomerLabelAssignment : "clientes"
  Cliente ||--o| CuentaCorriente : "AR"
  Cliente ||--o{ Venta : "compras"
  Cliente ||--o{ Pedido : "pedidos"
  ReglaFidelizacion }o--o| Familia : "alcance"
  Cliente {
    string id PK
    string businessId
    string nombre
    string email "único por negocio"
    string telefono
    string direccion "texto"
    decimal limiteCredito "sin uso"
    boolean activo
    boolean esMayorista
    string estadoLegajo
    string cuit
    string razonSocial
    string condicionIva "texto (viejo)"
    string tipoDocumento "CUIT, CUIL, CDI o DNI"
    string numeroDocumento
    string condicionIvaReceptor "lista cerrada de ARCA"
    string compradorId "único por negocio"
    datetime lastSeenAt
  }
  ReglaFidelizacion {
    string id PK
    string nivelRequerido "NUEVO FRECUENTE VIP"
    decimal descuentoPorcentaje "5,2"
    string marca
    int cantidadMinima
    boolean activo
  }
```

| Campo | Tabla | Regla | Estado |
|---|---|---|---|
| `email` | Cliente | Único por negocio | EXISTENTE |
| `esMayorista` | Cliente | Cambia con `PRICING_CHANGE` y se audita | EXISTENTE |
| `activo` | Cliente | No se edita desde el panel | EXISTENTE (D-CUS-01) |
| `limiteCredito` | Cliente | Ningún código lo lee ni lo escribe | DEPRECADO propuesto (D-CUS-08) |
| `condicionIva`, `cuit` | Cliente | Texto libre viejo; ningún código los escribe | EXISTENTE (reemplazados por D-CUS-03) |
| `tipoDocumento` + `numeroDocumento` | Cliente | Van juntos; CUIT, CUIL y CDI con dígito verificador, DNI de 7 u 8 números | EXISTENTE (D-CUS-03) |
| `condicionIvaReceptor` | Cliente | Lista cerrada de ARCA | EXISTENTE (D-CUS-03) |
| `passwordHash`, `googleId`, `emailTokenHash` | Cliente | Nunca en la vista del equipo | EXISTENTE |
| `nivelRequerido` | ReglaFidelizacion | Mínimo | EXISTENTE |

## 21. Estados y transiciones

### 21.1 Cliente

```mermaid
stateDiagram-v2
  [*] --> Activo: alta en el panel, la tienda o el chat
  Activo --> Mayorista: marcar (PRICING_CHANGE)
  Mayorista --> Activo: desmarcar
  Activo --> Inactivo: desactivar (D-CUS-01)
  Inactivo --> Activo: reactivar (D-CUS-01)
```

v0.1 proponía `LEAD/PROSPECT → CUSTOMER → INACTIVE/ARCHIVED`. No hay prospectos; la baja no existe en el panel.

### 21.2 Legajo del mayorista

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: activa la invitación
  PENDIENTE --> PENDIENTE: completa datos y documentos
  PENDIENTE --> APROBADO: el negocio aprueba (CUSTOMERS_MANAGE)
  PENDIENTE --> RECHAZADO: devuelto con motivo
  RECHAZADO --> PENDIENTE: el cliente corrige
  APROBADO --> [*]
```

`EstadoLegajo` = `PENDIENTE`, `APROBADO`, `RECHAZADO` (OR-B4-060). No encontré un endpoint de rechazo en `/legajo/cliente` (A verificar si el rechazo del cliente mayorista usa otro camino).

### 21.3 Nivel (calculado)

```mermaid
stateDiagram-v2
  [*] --> NUEVO
  NUEVO --> FRECUENTE: 3 compras confirmadas
  FRECUENTE --> VIP: 10 compras confirmadas
```

| Transición | Actor | Efecto | Auditoría | Evento (PROPUESTO) |
|---|---|---|---|---|
| Alta | CUSTOMERS_MANAGE o sistema | Ficha | No | `CustomerCreated` |
| Mayorista | PRICING_CHANGE | Precio mayorista | `CLIENTE_MAYORISTA` | `CustomerWholesaleChanged` |
| Legajo aprobado | CUSTOMERS_MANAGE | Mayorista operativo | A verificar | `WholesaleDossierApproved` |
| Sube de nivel | Sistema | Nuevas reglas | No | `CustomerLevelChanged` (calculado al cerrar la venta) |

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Clientes — contexto
  Person(equipo, "Equipo del negocio")
  Person(cliente, "Cliente de la tienda")
  System(sys, "Wapsell", "Panel, tienda y API")
  System_Ext(arca, "ARCA", "Padrón de CUIT")
  Rel(equipo, sys, "Fichas, mayoristas, reglas")
  Rel(cliente, sys, "Cuenta y legajo")
  Rel(sys, arca, "Consulta de CUIT (A verificar en el legajo del cliente)")
```

```mermaid
C4Container
  title Clientes — contenedores
  Container(panel, "Panel PWA", "Remix", "Clientes")
  Container(app, "Tienda", "Remix", "Cuenta y legajo del cliente")
  Container(api, "API", "NestJS", "customers, loyalty, dossier, invitations")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Cliente, ReglaFidelizacion, Legajo")
  Rel(panel, api, "JWT del personal")
  Rel(app, api, "Sesión del cliente")
  Rel(api, db, "SQL por negocio")
```

```mermaid
C4Component
  title Clientes — componentes
  Container_Boundary(api, "API") {
    Component(cc, "CustomersController y CustomersService", "/clientes", "Fichas, nivel, mayorista")
    Component(lc, "LoyaltyController y LoyaltyService", "/reglas-fidelizacion", "Reglas y descuento aplicable")
    Component(dc, "DossierCustomerController", "/legajo/cliente", "Legajo mayorista")
    Component(inv, "InvitationsController", "/invitaciones/mayorista", "Invitación (IAM)")
    Component(bp, "best-price.ts", "CAT", "Precio de la línea")
  }
  Rel(bp, lc, "descuento del nivel")
  Rel(lc, cc, "nivel")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `CustomersController`, `CustomersService` | `customers/*` | EXISTENTE |
| `LoyaltyController`, `LoyaltyService` | `loyalty/*` | EXISTENTE |
| `DossierCustomerController`, `DossierService` | `dossier/dossier.customer.controller.ts`, `dossier.service.ts` | EXISTENTE (ORG) |
| Invitación mayorista | `invitations/*` | EXISTENTE (IAM) |
| Cuenta por tienda | `auth/auth.customer.service.ts` | EXISTENTE (IAM) |
| Etiquetas | `messaging/inbox.service.ts`, `messaging-inbox.controller.ts` | EXISTENTE (MSG) |
| Publicación de eventos | — | PROPUESTO |

## 24. APIs, DTOs y contratos

### 24.1 Clientes — EXISTENTE

| Método y ruta | Permiso | Nota |
|---|---|---|
| `GET /clientes?search=` | CUSTOMERS_VIEW | Hasta 50 con búsqueda; todos sin ella; con nivel |
| `GET /clientes/:id` | CUSTOMERS_VIEW | Con nivel |
| `POST /clientes` | `CUSTOMER_WRITE` | `{ nombre, email?, telefono?, direccion?, esMayorista? }` |
| `PATCH /clientes/:id` | `CUSTOMER_WRITE` | Los mismos campos, opcionales |

### 24.2 Fidelización — EXISTENTE

`/reglas-fidelizacion`: `GET`, `GET :id`, `POST`, `PATCH :id` (todo `PRICING_CHANGE`).

### 24.3 Mayoristas — EXISTENTE

| Método y ruta | Permiso |
|---|---|
| `POST /invitaciones/mayorista`, `POST /invitaciones/mayorista/activar` | USERS_MANAGE / pública |
| `GET`/`PATCH /legajo/cliente/mi-legajo`, `POST mi-legajo/documentos`, `GET mi-legajo/estado` | CUSTOMER_POLICY |
| `GET /legajo/cliente/pendientes`, `PATCH /legajo/cliente/:clienteId/aprobar` | CUSTOMERS_MANAGE |

### 24.4 PROPUESTO

| Cambio | Decisión |
|---|---|
| `activo` editable en `PATCH /clientes/:id` | D-CUS-01 |
| Tipo y número de documento y condición frente al IVA de lista cerrada en la ficha | D-CUS-03 |
| `POST /clientes/:id/unir` | D-CUS-04 (si se elige A) |
| Paginación en `GET /clientes` | D-CUS-09 |

## 25. Eventos de dominio e integración

AS-IS: ningún evento; auditoría solo para `CLIENTE_MAYORISTA`. v0.1 proponía CUSTOMER_CREATED, CUSTOMER_MERGED, CUSTOMER_UPDATED, CONSENT_CHANGED y CRM_TASK_CREATED.

| Evento (PROPUESTO) | Origen v0.1 | Payload (sin email ni teléfono) |
|---|---|---|
| `CustomerCreated` | CUSTOMER_CREATED | clienteId, origen (panel, tienda, chat) |
| `CustomerUpdated` | CUSTOMER_UPDATED | clienteId, campos cambiados |
| `CustomerWholesaleChanged` | — | clienteId, mayorista sí o no |
| `WholesaleDossierApproved` | — | clienteId |
| `CustomerMerged` | CUSTOMER_MERGED | Solo si D-CUS-04 A |
| `ConsentChanged` | CONSENT_CHANGED | Solo si D-CUS-05 A |
| `LoyaltyRuleChanged` | — | reglaId |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.clientes.tsx` (404 líneas) | Lista, ficha, alta, edición, escribirle | EXISTENTE; marco 🟩 (`PageHeader`, KPIs, filtros, paginación según el roadmap) |
| Reglas de fidelización | — | No existe (D-CUS-07) |
| Legajos mayoristas pendientes | — | No encontré pantalla (D-CUS-07) |
| Legajo del cliente en la tienda | Rutas de la App | A verificar |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel"]
    V01["CUS-V01 Clientes: lista y ficha"]
    V02["CUS-V02 Fidelización (propuesta)"]
    V03["CUS-V03 Mayoristas pendientes (propuesta)"]
    MSG["Mensajes"]
  end
  V01 --> V02
  V01 --> V03
  V01 -. "escribirle" .-> MSG
```

### 27.2 Flujo de navegación (cliente nuevo)

```mermaid
flowchart LR
  A["CUS-V01 Nuevo cliente"] --> B["Nombre, email, teléfono, dirección"]
  B --> C{"¿Mayorista?"}
  C -- No --> D["Guardar"]
  C -- Sí --> E{"¿Tiene PRICING_CHANGE?"}
  E -- No --> F["403"]
  E -- Sí --> D
  D --> G["Ficha con nivel NUEVO"]
```

### 27.3 User journey

```mermaid
journey
  title De cliente nuevo a VIP
  section Primeras compras
    Compra en el mostrador: 4: Cliente
    Vuelve por la tienda: 4: Cliente
  section Tercera compra
    Pasa a FRECUENTE: 5: Cliente
  section Décima compra
    Pasa a VIP y recibe su descuento: 5: Cliente
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["CUS-V01 Clientes"]
    L["Lista con nivel y búsqueda"] --> F["Ficha"]
    F --> E["Editar"]
    F --> M["Escribirle"]
  end
  E -- "Guardar" --> PE["PATCH /clientes/:id"]
  M -- "Abrir chat" --> PM["POST /messaging/conversations"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> SinClientes
  Cargando --> Lista
  Lista --> Ficha: elegir
  Ficha --> Editando
  Editando --> Ficha: guardado
  Editando --> Error: email repetido o sin permiso
  Error --> Editando
```

### CUS-V01 — Clientes

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/clientes` |
| Contenido | Lista con nivel, búsqueda; ficha con datos y nivel |
| Acciones | Nuevo, editar, escribirle |
| Endpoints | `GET/POST/PATCH /clientes`, `POST /messaging/conversations` |
| Permisos | CUSTOMERS_VIEW; editar con CUSTOMERS_MANAGE; mayorista con PRICING_CHANGE |
| Marco | 🟩 (ya cumple `panel-layout`) |

### CUS-V02 — Fidelización (PROPUESTA)

| Atributo | Especificación |
|---|---|
| Contenido | Reglas con nivel, descuento, alcance y cantidad mínima |
| Endpoints | `/reglas-fidelizacion` |
| Permiso | PRICING_CHANGE |
| Estado | PROPUESTO (D-CUS-07 A, aprobada 2026-12-28) |

### CUS-V03 — Mayoristas pendientes (PROPUESTA)

| Atributo | Especificación |
|---|---|
| Contenido | Legajos con datos fiscales y documentos; aprobar |
| Endpoints | `GET /legajo/cliente/pendientes`, `PATCH :clienteId/aprobar` |
| Permiso | Según D-CUS-02 |
| Estado | PROPUESTO (D-CUS-07 A, aprobada 2026-12-28) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `CUS.ALTA` (caso: cliente; de creado a primera compra), `CUS.MAYORISTA` (caso: invitación mayorista; de enviada a legajo aprobado) y `CUS.FIDELIZACION` (caso: cliente; cambios de nivel).

### 28.B Contrato canónico

`tenant_id` = negocio; `actor_id` = usuarioId o `system`; `correlation_id` = clienteId o invitación; `result` = `OK`, `DUPLICADO`, `PENDIENTE`; `source` = `api.customers`, `api.loyalty`, `api.dossier`. Sin email, teléfono, CUIT ni dirección.

### 28.C Análisis

- Clientes nuevos por origen (panel, tienda, chat) y tiempo hasta la primera compra.
- Distribución por nivel y descuento de fidelización otorgado.
- Mayoristas: tiempo de invitación a aprobación.

### 28.D Data Mining

Segmentos por frecuencia y monto (RFM) con SAL; riesgo de abandono por días sin comprar. Sin puntajes de personas que decidan solos (como D-CASH-20).

### 28.E Process Mining

Conformidad: un precio mayorista cobrado a un cliente no mayorista no debería existir; un mayorista operando con legajo pendiente no debería existir (A verificar el bloqueo).

### 28.F Visualización

KPIs de la pantalla Clientes; analítica en Reportes y PI.

### 28.G Gobierno de datos

Datos personales mínimos en eventos; retención y consentimientos según D-CUS-05; ley 25.326 de datos personales a revisar con legales.

## 29. Seguridad y aislamiento multi-tenant

- Cliente Prisma por negocio; `s-v1-03-clientes-business-context` y `fs-1a-customer-business-context-http`.
- La vista del equipo quita `passwordHash` y `googleId`.
- Frontera cliente y personal: `s-v1-sec-01-customer-staff-boundary` y `p0-cliente-access-guard-check`.
- Marcar mayorista exige `PRICING_CHANGE`.
- El legajo del mayorista lo ve y aprueba `CUSTOMERS_MANAGE` (D-CUS-02).

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Dos altas con el mismo email | Control previo y único en la base |
| Mayorista y auditoría | Misma transacción (A verificar) |
| Nivel | Calculado: no se desincroniza |
| Unión con el comprador | Único `[businessId, compradorId]` (IAM-002) |

## 31. Auditoría y trazabilidad

Se audita `CLIENTE_MAYORISTA`. No se auditan alta, edición, reglas de fidelización ni aprobación de legajos (A verificar en `dossier.service.ts`).

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `cus_customers_total{origen}` | — |
| `cus_wholesale_pending` (gauge) | Alerta si un legajo espera más de 7 días |
| `cus_loyalty_discount_amount` | — |
| `cus_list_duration_seconds` | Alerta si p95 > 1 s (D-CUS-09) |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-CUS-01 | Lista de clientes p95 < 500 ms con 5.000 clientes | En riesgo: sin paginación y nivel uno por uno (D-CUS-09) |
| RNF-CUS-02 | Accesibilidad AA en Clientes | A verificar |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `customers.service.spec` | Servicio | EXISTENTE |
| `s-v1-03-clientes-http`, `s-v1-03-clientes-business-context`, `fs-1a-customer-business-context-http` | HTTP y aislamiento | EXISTENTE |
| `s-v1-sec-01-customer-staff-boundary`, `p0-cliente-access-guard-check` | Frontera cliente y personal | EXISTENTE |
| `s-v1-10-loyalty-http`, `b3-reglafidelizacion-*` | Fidelización | EXISTENTE |
| `s-v1-store-03-customer-account` | Cuenta en la tienda | EXISTENTE |

## 35. Criterios UAT

UAT-CUS-001..010 de v0.1 se conservan. Nuevos:

- UAT-CUS-011: un VENDEDOR no puede marcar a un cliente como mayorista.
- UAT-CUS-012: la ficha que ve el equipo nunca trae contraseña ni Google.
- UAT-CUS-013: un cliente con 10 compras confirmadas se ve como VIP.
- UAT-CUS-014: con una regla VIP del 10 % y una oferta del 15 %, el cliente VIP paga con 15 %.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| Desactivar (D-CUS-01) | No | DTO |
| Receptor de lista cerrada (D-CUS-03) | Sí, aditiva | Columnas nuevas; se completan solo con datos que se leen sin dudas; los textos viejos quedan |
| Unir duplicados (D-CUS-04 A) | No (lógica) | Reasigna ventas, pedidos y chats |
| Consentimientos (D-CUS-05 A) | Sí | Con legales |
| Etiquetas a CUS (D-CUS-06) | No | Cambio de módulo |
| Quitar `limiteCredito` (D-CUS-08 A) | Sí | Verificar que esté vacío en producción, solo lectura |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-CUS-01 | No se puede dar de baja a un cliente | D-CUS-01 |
| R-CUS-02 | Facturar con condición frente al IVA en texto libre | D-CUS-03 |
| R-CUS-03 | Fichas duplicadas entre panel, tienda y chat | D-CUS-04 |
| R-CUS-04 | Lista lenta con muchos clientes | D-CUS-09 |
| R-CUS-05 | Un VENDEDOR aprueba mayoristas sin poder marcarlos | D-CUS-02 |
| R-CUS-06 | Reglas de fidelización y legajos sin pantalla | D-CUS-07 |

### 37.2 Decisiones

Heredadas: ADR-011, 013, 015; OR-B4-021, 022, 027, 051; fases 1 a 5 de fidelización; 7A (Owner, 2026-12-11).

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-CUS-01 | ¿Cómo se da de baja a un cliente? | `activo` editable desde la ficha; un inactivo no aparece en búsquedas de venta y conserva su historial | Borrado con anonimización, como la cuenta del comprador | Como hoy, sin baja | **A — APROBADA 2026-12-28** |
| D-CUS-02 | ¿Quién aprueba un legajo mayorista? | Quien tenga `PRICING_CHANGE` (OWNER, ADMIN), igual que marcar mayorista | `CUSTOMERS_MANAGE`, como hoy | Solo el OWNER | **A — APROBADA 2026-12-28** (aprobar un mayorista cambia lo que paga) |
| D-CUS-03 | ¿Cómo se guardan los datos del receptor para facturar? | Tipo de documento (80, 86, 87, 96) y número en la ficha, y condición frente al IVA de lista cerrada sincronizada con ARCA, para todos los clientes | Solo para mayoristas, desde el legajo | Pedirlos al facturar, sin guardarlos | **A — APROBADA 2026-12-28** (lo pide v0.1 y Billing, ADR-015) |
| D-CUS-04 | ¿Se unen fichas duplicadas? | Sí: unir dos fichas del mismo negocio, con ventas, pedidos y chats, auditado | No | Solo marcar posibles duplicados | **C — APROBADA 2026-12-28** primero, **A** después |
| D-CUS-05 | ¿Consentimientos, como pedía v0.1? | Registrar consentimiento para avisos de marketing (no para avisos del pedido), con fecha y canal | No por ahora | Solo un «no quiero promociones» | **C — APROBADA 2026-12-28** (alcanza para lo que hoy se envía; revisar con legales) |
| D-CUS-06 | ¿Las etiquetas pasan a Clientes? | Sí: dueño CUS; Mensajería las lee y las asigna desde el chat | Quedan en Mensajería | Compartidas | **A — APROBADA 2026-12-28** (coincide con D-MSG-07 B) |
| D-CUS-07 | ¿Hacemos las pantallas de fidelización y de mayoristas pendientes? | Sí, como pestañas de Clientes con el marco `panel-layout` | Solo mayoristas pendientes | No | **A — APROBADA 2026-12-28** |
| D-CUS-08 | ¿Qué hacemos con `limiteCredito`, que nadie usa? | Quitarlo; el límite de crédito, si se quiere, va en Cuentas por Cobrar | Usarlo para bloquear ventas en cuenta corriente | Dejarlo | **A — APROBADA 2026-12-28** |
| D-CUS-09 | ¿Cómo se lista con muchos clientes? | Paginación en `GET /clientes` y nivel calculado en lote (una consulta agrupada) | Guardar el nivel y recalcularlo al confirmar ventas | Como hoy | **A — APROBADA 2026-12-28** (mantiene el nivel siempre actualizado) |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-CUS-003 | — | P-CUS-01 | `GET /clientes` | CUS-V01 | `s-v1-sec-01-customer-staff-boundary` |
| BR-CUS-004 | — | P-CUS-02 | `POST /clientes` | CUS-V01 | `s-v1-03-clientes-http` |
| BR-CUS-006 | OR-B4-051 | P-CUS-02 | `PATCH /clientes/:id` | CUS-V01 | A verificar |
| BR-CUS-007..008 | Fases 3 | P-CUS-04 | `GET /clientes` | CUS-V01 | `customers.service.spec` |
| BR-CUS-009..012 | Fases 4 y 5 | P-CUS-05 | `/reglas-fidelizacion` | CUS-V02 | `s-v1-10-loyalty-http` |
| BR-CUS-014, 015 | OR-B4-027 | P-CUS-06 | `/legajo/cliente/*` | CUS-V03 | A verificar |

## 39. Diagramas de secuencia

### 39.1 Descuento por nivel en una venta

```mermaid
sequenceDiagram
  actor V as Vendedor
  participant S as SalesService
  participant C as CustomersService
  participant L as LoyaltyService
  participant B as best-price.ts
  V->>S: venta al cliente Juan
  S->>C: calculateLevel(Juan)
  C-->>S: VIP
  S->>L: reglas activas y descuento aplicable por ítem
  L-->>S: 10 % (la mayor)
  S->>B: candidatos: lista, oferta, mayorista, medio de pago, fidelización
  B-->>S: gana el menor precio
```

### 39.2 Mayorista por invitación

```mermaid
sequenceDiagram
  actor O as Owner
  participant I as Invitaciones
  actor M as Mayorista
  participant D as Legajo del cliente
  participant DB as PostgreSQL
  O->>I: POST /invitaciones/mayorista
  I-->>M: mail con el link
  M->>I: activar
  I->>DB: Cliente mayorista con legajo PENDIENTE
  M->>D: CUIT, razón social, condición IVA, documentos
  O->>D: ver pendientes y aprobar
  D->>DB: legajo aprobado
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-CUS-001-bpmn/CUS-mayorista.bpmn`](SSD-CUS-001-bpmn/CUS-mayorista.bpmn) | P-CUS-06: invitación, legajo y aprobación | Negocio, Sistema, Mayorista | Conceptual |
| [`SSD-CUS-001-bpmn/CUS-nivel-y-descuento.bpmn`](SSD-CUS-001-bpmn/CUS-nivel-y-descuento.bpmn) | P-CUS-04 y 05: nivel y regla de fidelización en la venta | Vendedor, Sistema | Conceptual |
