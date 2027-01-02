# Propuesta — Perfiles funcionales combinables

| Campo | Valor |
|---|---|
| Versión | 0.2, 2027-01-02 |
| Estado | D-PRO-01 A aprobada en OR-B4-084 y **D-PRO-02..06 en OR-B4-087** (2027-01-02). P1 hecho para quien recibe un rol guardado; los 5 roles fijos siguen con la matriz. P2 publicado. P3 (varios perfiles por persona) programado en OR-B4-088, en borrador: su migración no se aplica en producción sin autorización. P4 aprobado como rumbo, sin programar |
| Extiende | [05-AUTHORIZATION-SPEC.md](05-AUTHORIZATION-SPEC.md) v0.9 y las plantillas de rol de OR-B4-060 |
| Código verificado | `apps/api/src/authorization/canonical-permissions.ts`, `role-templates.ts`, `business-roles.ts` en `d250615d` |

## 1. Resumen

Los 30 perfiles pedidos se pueden ofrecer sin tocar el motor: **22 salen de los 46 permisos que ya existen** y 8 necesitan algo más. El camino es terminar lo empezado en OR-B4-060: hoy cada negocio ya tiene sus roles guardados (`RolNegocio`), pero solo se comparan con la matriz fija y no deciden.

Se propone hacerlo en cuatro pasos, cada uno con su aprobación: P1 que los roles guardados decidan, P2 más plantillas, P3 combinar perfiles, P4 límites por local, caja o depósito.

## 2. Qué rige hoy

| Regla | Fuente | Qué implica |
|---|---|---|
| Un solo motor y una matriz fija de 5 roles | AUTH-08, OR-B4-024, OR-B4-068 | Ningún perfil puede decidir por otro lado |
| Sin permisos sueltos por persona | AUTH-04 | Se asignan perfiles, nunca permisos |
| El Owner asigna, Wapsell diseña | OR-B4-060 | Un negocio no inventa roles: los pide |
| Ocho plantillas guardadas por negocio | `role-templates.ts` | Encargado de local, Cajero y Gerente de compras existen, y nadie los puede tener todavía |
| Nadie cambia su propio rol; solo el Owner actúa sobre Owner y Administrador | OR-B4-027, OR-B4-060 | Se mantiene igual |

**Falta en los registros:** OR-B4-060 se cita en el código y en varias especificaciones, pero no tiene entrada propia en `00-DECISION-REGISTER.md`. Hay que escribirla, con las palabras del Owner, antes de P1.

## 3. Los perfiles

«Existe»: plantilla guardada hoy. «Se arma»: alcanza con permisos actuales. «Falta»: necesita un permiso, un alcance o un módulo nuevo.

| Familia | Perfil | Estado | Permisos o plantilla |
|---|---|---|---|
| Dirección | Owner | Existe | Todos |
| Dirección | Administrador General | Existe | ADMIN |
| Dirección | Gerente de Operaciones | Se arma | Encargado de local + Gestor de stock + `PURCHASES_VIEW` |
| Dirección | Encargado de Local | Existe | ENCARGADO_LOCAL. Limitarlo a su local: P4 |
| Dirección | Auditor Interno | Se arma | Todos los `_VIEW` del negocio, `AUDIT_VIEW_ALL`; ningún permiso que escriba |
| Comercial | Gerente Comercial | Se arma | `CATALOG_VIEW`, `PRICING_CHANGE`, `PROMOTIONS_MANAGE`, `SALES_VIEW`, `ORDERS_VIEW`, `CUSTOMERS_MANAGE`, `REPORTS_VIEW`, `SALES_ADJUST` |
| Comercial | Gestor de Precios | Se arma | `CATALOG_VIEW`, `PRICING_CHANGE`, `PROMOTIONS_MANAGE` |
| Comercial | Gestor de Costos | Falta | Hoy el costo se edita con `CATALOG_MANAGE` o una compra; separarlo pide `COSTS_MANAGE` |
| Comercial | Gestor de Catálogo | Se arma | `CATALOG_VIEW`, `CATALOG_MANAGE`, sin `PRICING_CHANGE` |
| Comercial | Gestor de Marketing | Se arma | `PROMOTIONS_MANAGE`, `CATALOG_VIEW`, `CREATORS_VIEW`, `CREATORS_MANAGE`, `MESSAGING_USE` |
| Operaciones | Administrador de Caja | Se arma | `CASH_VIEW`, `CASH_OPEN`, `CASH_CLOSE`, `CASH_EXPENSE`, `CASH_ADJUST`, `CASH_WITHDRAW`, `PAYMENTS_VIEW` |
| Operaciones | Cajero | Existe | CAJERO. Limitarlo a su caja: P4 |
| Operaciones | Gestor de Stock | Existe | GESTOR_DE_STOCK |
| Operaciones | Responsable de Depósito | Falta | Gestor de stock limitado a un depósito: P4 |
| Operaciones | Responsable de Compras | Existe | GERENTE_COMPRAS |
| Operaciones | Gestor de Proveedores | Falta | Hoy proveedor y compra comparten `PURCHASES_MANAGE`; pide `SUPPLIERS_MANAGE` |
| Operaciones | Gestor de Pedidos | Se arma | `ORDERS_VIEW`, `ORDERS_MANAGE`, `ORDER_CONFIRM`, `ORDER_CANCEL`, `CUSTOMERS_VIEW`, `INVENTORY_VIEW`, `MESSAGING_USE` |
| Operaciones | Preparador de Pedidos | Se arma | `ORDERS_VIEW`, `ORDERS_MANAGE` solo en preparación, `INVENTORY_VIEW`. Usa la regla que ya limita al Gestor de stock |
| Operaciones | Repartidor | Existe | REPARTIDOR |
| Comunicación | Agente de Mensajería | Se arma | `MESSAGING_USE`, `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW` |
| Comunicación | Supervisor de Mensajería | Se arma | Agente + `MESSAGING_MANAGE` |
| Comunicación | Atención al Cliente | Se arma | Agente + `RETURNS_VIEW`, `SALES_VIEW`, `CUSTOMERS_MANAGE` |
| Comunicación | Community Manager | Falta | Publicar y responder en redes: módulo y permiso nuevos |
| Comunicación | Content Creator | Falta | Crear sin publicar: módulo y permiso nuevos |
| Comunicación | Social Media Manager | Falta | Programar, publicar y medir: módulo y permiso nuevos |
| Inteligencia | Analista Financiero | Falta | La ganancia es solo del Owner (D-FIN-16 C); darla a otro pide un permiso nuevo |
| Inteligencia | Analista de Negocio | Se arma | `REPORTS_VIEW`, `SALES_VIEW`, `ORDERS_VIEW`, `CATALOG_VIEW` |
| Inteligencia | Analista de Inventario | Se arma | `INVENTORY_VIEW`, `CATALOG_VIEW`, `PURCHASES_VIEW`, `REPORTS_VIEW` |
| Inteligencia | Analista de Procesos | Falta | Process Intelligence es hoy una vista de la plataforma; falta la del negocio |
| Inteligencia | Administrador de Reportes | Se arma | `REPORTS_VIEW` y los `_VIEW` de cada área. No hay reportes a medida que administrar |

Todos suman `AUDIT_VIEW_OWN`.

**Al programarlos (P2, `role-library.ts`) cambió esto:**

- Gestor de Pedidos y Preparador suman `CATALOG_VIEW`, para ver el producto que preparan. El Gerente Comercial suma `CUSTOMERS_VIEW`.
- El Preparador también despacha: `ORDERS_MANAGE` no separa preparar de enviar, y separarlo pide un permiso nuevo (D-PRO-05 A: ninguno por ahora).
- El Gestor de Catálogo corrige productos y no los da de alta, porque el alta fija un precio y pide `PRICING_CHANGE`.
- La familia «Inteligencia» se muestra como «Análisis».

**Seis más, pedidos por el Owner el 2027-01-02 (OR-B4-087).** Con ellos son 21:

| Familia | Perfil | Permisos |
|---|---|---|
| Operaciones | Responsable de Cobranzas | `CUSTOMERS_VIEW`, `SALES_VIEW`, `RECEIVABLES_VIEW`, `RECEIVABLES_MANAGE`, `PAYMENTS_VIEW`, `PAYMENTS_REGISTER` |
| Operaciones | Encargado de Devoluciones | `SALES_VIEW`, `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `RETURNS_VIEW`, `RETURNS_RECEIVE`, `REFUNDS_MANAGE`, `PAYMENTS_VIEW`, `PAYMENTS_REFUND` |
| Operaciones | Coordinador de Entregas | `ORDERS_VIEW`, `ORDERS_MANAGE`, `CUSTOMERS_VIEW`, `COURIER_PAYOUTS`, `MESSAGING_USE` |
| Operaciones | Responsable de Inventario | `CATALOG_VIEW`, `INVENTORY_VIEW`, `INVENTORY_ADJUST` |
| Comercial | Responsable de Creadores | `CATALOG_VIEW`, `CREATORS_VIEW`, `CREATORS_MANAGE`, `ATTRIBUTION_VIEW`, `ATTRIBUTION_MANAGE` |
| Análisis | Contador Externo | `SALES_VIEW`, `RETURNS_VIEW`, `PURCHASES_VIEW`, `PAYMENTS_VIEW`, `CASH_VIEW`, `RECEIVABLES_VIEW`, `REPORTS_VIEW` |

El Encargado de Devoluciones no las inicia: eso pide `SALES_CREATE` y lo hace quien vende.

## 4. Combinar perfiles

- Una persona puede tener más de un perfil y recibe **la suma** de sus permisos. No hay perfiles que resten: «no poder» siempre gana por no estar en ninguno.
- Owner y Administrador no se combinan: ya incluyen al resto.
- El motor no cambia de regla: sigue preguntando si el conjunto de permisos contiene el pedido. Cambia de dónde sale ese conjunto.
- El conjunto se calcula en el servidor en cada pedido. Quitar un perfil corta el acceso en el pedido siguiente, no al vencer la sesión.

## 5. Funciones que conviene separar

Al asignar una combinación de esta lista, se avisa al Owner. Él puede seguir, con un motivo que queda en la auditoría: en un comercio de dos personas prohibirlo no es realista.

| ID | Combinación | Riesgo |
|---|---|---|
| SOD-01 | `CASH_CLOSE` + `CASH_ADJUST` | Cerrar la caja y aprobar su propia diferencia |
| SOD-02 | `SALES_CREATE` + `SALES_CANCEL` + `PAYMENTS_REFUND` | Vender, anular y devolverse la plata |
| SOD-03 | `PURCHASES_MANAGE` + `INVENTORY_ADJUST` | Tapar mercadería que no llegó |
| SOD-04 | `PRICING_CHANGE` + `SALES_CREATE` | Bajar un precio para venderle a un conocido |
| SOD-05 | `COURIER_PAYOUTS` + `DELIVERIES_OWN` | Pagarse a uno mismo |
| SOD-06 | `RECEIVABLES_MANAGE` + `PAYMENTS_REGISTER` | Cobrar una deuda y anularla |

El Gestor de stock actual ya cumple SOD-03 y el Administrador cumple todas. No se les quita nada: se les avisa al Owner.

**Aprobaciones sensibles:** se usa el mecanismo que ya existe (`Autorizacion`), no uno nuevo. Regla que se suma: nadie aprueba lo que pidió.

## 6. Alcance, delegación y revocación

| Tema | Propuesta | Necesita |
|---|---|---|
| Negocio | Igual que hoy: el perfil vale en un solo negocio | Nada |
| Local, depósito, caja, canal | Cada asignación puede decir dónde vale; vacío es «en todos» | Tabla nueva (P4). Las ventas y pedidos todavía no guardan el local, y cada negocio tiene una sola caja (`Caja.businessId` es único) |
| Delegación | Un perfil con fecha de fin, para vacaciones. Solo el Owner, y nunca uno con más permisos que los propios | Fecha en la asignación (P3) |
| Revocación | Inmediata; se cierra también lo delegado | Nada nuevo |
| Auditoría | Quién asignó, a quién, qué perfil, dónde, hasta cuándo y por qué | Acciones nuevas en el catálogo de auditoría |

## 7. Modelo de datos (P3 en OR-B4-088; P4 sin aprobar)

`MembershipPerfil` guarda los perfiles que se **suman** al rol principal, que sigue en `Membership.role` y `rolNegocioId`. Lleva además `usuarioId`, la cuenta anterior de la misma persona, porque varios controles todavía leen esa, y `motivo` (D-PRO-04).

```mermaid
erDiagram
  Membership ||--o{ MembershipPerfil : tiene
  RolNegocio ||--o{ MembershipPerfil : "se asigna como"
  MembershipPerfil ||--o{ PerfilAlcance : "vale en"
  RolNegocio ||--|{ RolNegocioPermiso : contiene
  MembershipPerfil {
    string id
    string businessId
    string membershipId
    string rolId
    datetime hasta "null: sin fin"
    string asignadoPorId
    datetime bajaAt
  }
  PerfilAlcance {
    string perfilId
    enum tipo "LOCAL CAJA DEPOSITO CANAL"
    string recursoId
  }
```

Son tablas nuevas; ninguna existente cambia. Dueño: Identity & Access. Las dos llevan `businessId`, RLS y clave foránea compuesta con el negocio, como el resto.

## 8. Plan

| Paso | Qué | Migración | Cómo se verifica |
|---|---|---|---|
| P0 | Escribir OR-B4-060 en el registro | No | Revisión del Owner |
| P1 | Los roles guardados deciden (etapa C2) | No, salvo el vínculo de la persona con su rol guardado | 0 eventos `authz.business-roles.divergence` en 14 días; una variable permite volver a la matriz; B4 corre en los dos modos |
| P2 | Las plantillas «Se arma» | No | Prueba de cada plantilla contra cada endpoint |
| P3 | Más de un perfil por persona, con fin opcional y avisos de §5 | Sí | Pruebas de suma, vencimiento y de no poder darse permisos |
| P4 | Alcance por local, caja, depósito y canal | Sí | Pruebas de aislamiento entre locales |

Pruebas que no pueden faltar: un Administrador no asigna Owner ni un perfil con permisos que no tiene; nadie se cambia el propio; un perfil de otro negocio da 404; ninguna plantilla contiene permisos `PLATFORM_`.

## 9. Decisiones

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PRO-01 | ¿Los roles guardados pasan a decidir? | Sí, con vuelta atrás | Seguir con la matriz fija | — | A |
| D-PRO-02 | ¿Cuántas plantillas ve un negocio? | Las 8 de hoy | Las 22, agrupadas por familia | Según su plan | C: el plan Franquicia ya promete «Roles a medida» |
| D-PRO-03 | ¿Más de un perfil por persona? | Sí, se suman | No: un perfil a medida | — | A |
| D-PRO-04 | ¿Qué pasa con las combinaciones de §5? | Avisar y pedir motivo | Prohibir | Nada | A |
| D-PRO-05 | ¿Permisos nuevos? | Ninguno por ahora | `COSTS_MANAGE` y `SUPPLIERS_MANAGE` | Además uno para ver la ganancia | A: agregarlos cuando un negocio lo pida |
| D-PRO-06 | ¿Alcance por local? | Con la venta por varios locales | Antes | — | A |
