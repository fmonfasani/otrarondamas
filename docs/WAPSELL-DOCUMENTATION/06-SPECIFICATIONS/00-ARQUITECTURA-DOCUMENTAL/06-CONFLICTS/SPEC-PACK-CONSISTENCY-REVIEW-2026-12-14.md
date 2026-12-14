# Revisión de consistencia del pack de SPEC de dominio — 2026-12-14

**Estado:** DRAFT — correcciones documentales; las decisiones pendientes quedan marcadas DECISION REQUIRED y en el [registro de conflictos](CONFLICT-REGISTER.md).
**Alcance:** las 21 SPEC de `DRAFTS/DOMAIN-SPECS/` (20 del PR #508 + SPEC-BIL-001, agregada en esta revisión) cruzadas contra las fuentes transversales. Las correcciones se hicieron en el documento donde estaba el error.

## 1. Fuentes transversales usadas para el cruce

| Fuente | Ruta | Uso |
|---|---|---|
| TO-BE Decision Register v0.1 (ADR-001…014; ADR-015 agregado) | `00-ARQUITECTURA-DOCUMENTAL/07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md` | Ownership y límites de dominio |
| Decision Register (R8-ORD-002, R8-PAY-002/003, OR-B4-001…060) | `03-DECISIONS/00-DECISION-REGISTER.md` | Estados, permisos, alcance fiscal |
| Authorization Spec (catálogo canónico de permisos, AUTH-04) | `06-SPECIFICATIONS/SPECIALIZED/05-AUTHORIZATION-SPEC.md` | §9 de cada SPEC |
| Invariantes INV-* | `00-ARQUITECTURA-DOCUMENTAL/05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md` | §12 / §14 de cada SPEC |
| Tax & Fiscal Compliance (WPS-SPEC-TAX-001) | `06-SPECIFICATIONS/CANONICAL/09-TAX-AND-FISCAL-COMPLIANCE-SPEC.md` | Límite Tax / Billing |
| Mapa de dominios, dependencias, ownership, conflictos | `00-ARQUITECTURA-DOCUMENTAL/02…06` | Coherencia del pack con la arquitectura documental |
| AS-IS: E2E boundaries y crosswalk | `00-ARQUITECTURA-DOCUMENTAL/05-ASIS/` | Evidencia AS-IS |
| Schema Prisma (código) | `apps/api/prisma/schema.prisma` | Enums EstadoPedido, EstadoPago, EstadoVenta, EstadoCaja, MembershipStatus |
| Inventario de fuentes (SRC-*) | `00-ARQUITECTURA-DOCUMENTAL/01-SOURCE-INVENTORY/SOURCE-REGISTER.md` | Separar fuentes de decisiones |
| Plan de facturación del 2026-12-14 | Documento de trabajo del Owner (no versionado en el repo) | Contenido de SPEC-BIL-001 |

Criterio ante diferencias entre SPEC y código: se alineó la SPEC a las decisiones aprobadas (ADR y rulings), no al código en transición (migración empresaId → businessId). Donde la decisión coincide con el código se indica "VERIFIED BY CODE".

## 2. Inconsistencias sistémicas (las 20 SPEC del PR #508)

| Problema | Dónde | Corrección |
|---|---|---|
| Rutas rotas en §14/§15 a documentos transversales | Todas | Links relativos a `../../00-ARQUITECTURA-DOCUMENTAL/...` |
| ERD 16.1 circular o con entidades que no están en §4 | Todas | ERD reescrito con las entidades de §4 y sus relaciones reales; referencias a otros dominios como comentario `%%` |
| Diagrama de estados 16.4 con nodos genéricos o nombres distintos a §6 | Todas | Un estado por nodo, mismos nombres que §6; estados compuestos cuando el dominio tiene varios agregados |
| Flowchart 16.2 con etiquetas B/D encadenadas sin sentido | ACC, CAT, CHK, CUS, FUL, IAM, INV, SAL, PLT | Etiquetas corregidas al flujo de §5 |
| Texto y participantes en inglés en un pack en español | §2/§5.1 de CHK, FUL, INT, ORD; 16.3 de ACC, BPM, INT, PI, RPT; owner de todas | Traducido |
| Doble punto `..` al final de la línea de estados | Todas | Eliminado |
| Fuentes SRC-* listadas como decisiones aprobadas | §13 de todas | §13 separa "Decisiones aprobadas aplicables" de "Fuentes de referencia (no son decisiones aprobadas)" |
| Nombres de permiso fuera del catálogo canónico (CON-017) | §9 de todas | Permisos del catálogo aprobado + "Permisos nuevos propuestos" que requieren alta (OR-B4-007) |
| Invariantes no referenciadas por dominio | §14 de todas | "Aplicables a este dominio: INV-…"; INV-SEC-001…005 e INV-EVT-002 transversales |
| Plan Maestro citado como 20 dominios | §14 de todas | 21 dominios con SPEC-BIL-001 (ADR-015) |

## 3. Inconsistencias por SPEC

| SPEC | Ubicación | Problema | Corrección |
|---|---|---|---|
| ORD | §6, 16.4 | Estados en inglés que contradicen R8-ORD-002 / OR-B4-013 y el enum EstadoPedido (VERIFIED BY CODE) | Vocabulario aprobado: RECIBIDO, CONFIRMADO, EN_PREPARACION, LISTO, ASIGNADO, EN_CAMINO, ENTREGADO, PARCIALMENTE_ENTREGADO, ENTREGA_FALLIDA, CANCELADO, REQUIERE_MODIFICACION, RECHAZADO (CON-018) |
| PAY | §6, 16.4 | Ciclo en inglés aplicado a Payment; contradice R8-PAY-002 A1 y EstadoPago | El ciclo en inglés pasa a PaymentIntent; Payment usa EstadoPago. Pago parcial válido, sobrepago rechazado |
| IAM | §6, §9, 16.4 | Estados de Membership distintos a OR-B4-008; PERMISSION_GRANT contradice AUTH-04 | Membership ACTIVE⇄SUSPENDED→INACTIVE; Invitation PENDING→ACCEPTED/EXPIRED/REVOKED; PERMISSION_GRANT eliminado |
| TEN / PLT | §2, §6, 16.4 | Las dos SPEC gobernaban el ciclo de vida del Business (CON-016) | TEN es owner; PLT actúa por comando con PLATFORM_BUSINESSES_MANAGE; el ciclo de PLT pasa a ProvisioningJob y Subscription |
| SAL | §2, §4, §10 | Sales emitía comprobantes fiscales (CON-014) | Comprobantes a Billing; toda venta reconocida termina en comprobante autorizado; sin registro paralelo; CONFIRMADA≈RECOGNIZED, ANULADA≈VOIDED; CON-015 anotado |
| ACC | §2, §10 | Sin regla de plan de cuentas único ni consumo de Billing | Plan de cuentas único por negocio (ADR-015); consume FISCAL_DOCUMENT_AUTHORIZED; reapertura de período |
| CASH | §6, 16.4 | Estados sin mapeo a EstadoCaja; estado de diferencia mal nombrado | Mapeo AS-IS CERRADA/ABIERTA/EN_ARQUEO; estado D_OPEN |
| CAT | §4, §6 | Sin categoría impositiva; estado REVIEW sin regla | Categoría de IVA para Billing; REVIEW eliminado; ARCHIVED agregado |
| CHK | §6, §9 | Sin abandono de carrito; política del cliente no declarada | CART_ABANDONED; CUSTOMER_POLICY |
| CUS | §4 | Sin datos fiscales del receptor; AR referenciado como si tuviera SPEC | Tipo de documento 80/86/87/96, condición de IVA de lista cerrada; AR sin SPEC (CON-019) |
| FUL | §6, §10 | Sin retiro en local; sin rama de excepción | PICKED_UP y PICKUP_CONFIRMED; ACCEPTED; EXCEPTION y DELIVERY_FAILED; mapeo AS-IS |
| INT | §2, §4 | Sin adaptador ARCA; Settlement como entidad de Integrations | Adaptador WSAA + WSFEv1; Settlement es de Payments |
| MSG | §4 | Faltaban InternalNote y ConversationTag de la matriz de ownership | Agregados |
| BPM | §6, §10 | Sin suspensión ni reanudación | SUSPENDED; PROCESS_RESUMED, PROCESS_FAILED, PROCESS_CANCELLED |
| PI | §6 | Sin camino de rechazo | REJECTED |
| PROC | §2, §10 | Recepción física dentro de Procurement, contra ADR-002 | Receiving separado (CON-019); PURCHASE_CLOSED; consume GOODS_RECEIVED |
| ORG | §2 | Organization emitía la invitación | La invitación la emite IAM |
| RPT | §4 | Sin vistas de facturación | Vistas de Billing agregadas |
| BIL | — | El dominio decidido el 2026-12-14 no tenía SPEC | SPEC-BIL-001 creada (16 secciones) |

## 4. Documentos transversales corregidos

| Documento | Problema | Corrección |
|---|---|---|
| `README.md` | 20 dominios y 14 ADR | 21 dominios, fila BIL, 15 ADR; nota de colisión de IDs (CON-020) |
| `02-DOMAIN-MAP/WAPSELL-DOMAIN-MAP.md` | Sin Billing; DOM-11 "comprobantes"; DM-DEC en OPEN pese a ADR aprobados | DOM-21; DOM-11 "documentos comerciales no fiscales"; DM-DEC-002…006 con su ADR |
| `03-DEPENDENCIES/DOMAIN-DEPENDENCIES.md` | Sin dependencias de Billing | Filas Billing ↔ Sales, Customers, Catalog, Integrations, Tenancy, Accounting |
| `04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md` | Filas OPEN ya resueltas por ADR; Settlement en Integrations; sin entidades fiscales | Anotadas con su ADR; Settlement en Payments; entidades de Billing |
| `05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md` | Proceso B sin emisión fiscal; reglas fiscales en Accounting | Paso B8b y TX-B7b (TO-BE); reglas fiscales a Billing/Tax |
| `05-ASIS/ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md` | OWN-001…011 sin la dirección aprobada | Anotados con su ADR |
| `06-CONFLICTS/CONFLICT-REGISTER.md` | — | CON-013…020 |
| `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md` | Sin la decisión de Billing | ADR-015 (redacción pendiente de confirmación del Owner) |
| `03-DECISIONS/00-DECISION-REGISTER.md` | OR-B4-043 dice "fiscal después del MVP" | Nota de reemplazo parcial por ADR-015 |
| `CANONICAL/09-TAX-AND-FISCAL-COMPLIANCE-SPEC.md` | §4.2 asigna la facturación electrónica a Tax | Nota: owner Billing, Tax consume (CON-013) |

## 5. Decisiones pendientes del Owner

1. **CON-015:** R8-ORD-002 C1 ("la entrega no crea la Venta") contra ADR-009 (reconocimiento al entregar o retirar). Define también cuándo se emite la factura.
2. **CON-019:** Receiving, Accounts Receivable y Notifications: ¿SPEC propia o subdominio?
3. **CON-016:** confirmar TEN como owner del ciclo de vida del Business.
4. **ADR-015:** confirmar la redacción.
5. **CON-013:** ¿Tax pasa a ser dominio 22?
6. **CON-017:** alta en el catálogo de los permisos nuevos propuestos (BILLING_*, PLAN_MANAGE y los de cada §9).
7. **SPEC-BIL-001 §16.7:** modelo de credenciales ARCA, momento legal de emisión, tratamiento del costo de envío, RG 5614 en clase C, emisor del comprobante de la suscripción SaaS.

## 6. Validación

Los 126 bloques Mermaid de las 21 SPEC (16.1 a 16.6) se validaron con el parser de mermaid 11: 0 errores.
