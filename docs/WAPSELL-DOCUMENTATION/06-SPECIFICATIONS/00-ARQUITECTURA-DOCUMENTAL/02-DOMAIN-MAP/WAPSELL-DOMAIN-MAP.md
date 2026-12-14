# Wapsell — Mapa inicial de dominios

**Estado:** DRAFT — catálogo transcripto y organizado desde Plan Maestro v1.0  
**Fuente primaria:** WAPSELL_PLAN_MAESTRO_v1.0.md, sección 6 y sección 11  
**No implica:** aprobación funcional definitiva, implementación ni autorización de cambios técnicos.

## 1. Criterio

Se conserva el catálogo de **20 dominios** definido en la sección 6 del Plan Maestro, ampliado con un dominio 21, Billing & Fiscal Documents, por decisión del Owner del 2026-12-14 (ADR-015). No se reemplaza por una lista alternativa de módulos ni por la estructura actual del código.

Un dominio expresa una responsabilidad del negocio. Un módulo de software es una unidad de implementación. Un proceso puede atravesar varios dominios; una integración conecta componentes internos o externos. Estas categorías no son intercambiables.

## 2. Catálogo de dominios del Plan Maestro

| ID | Dominio (nombre normativo del Plan) | Responsabilidad declarada | Cobertura documental encontrada | Estado de especificación |
|---|---|---|---|---|
| DOM-01 | Identity & Access | Identidad, autenticación, membresías y permisos | Plan Maestro; decisiones AUTH referenciadas por SPEC-TEAM | Parcial / requiere SPEC integral |
| DOM-02 | Business & Tenancy | Empresas, negocios y aislamiento multiempresa | Plan Maestro; referencias en SPEC-ORD, SPEC-CUS y SPEC-TEAM | Parcial / requiere consolidación |
| DOM-03 | Organization | Estructura organizativa y colaboradores | SPEC-TEAM-001 | Draft especializado |
| DOM-04 | Catalog | Productos, servicios, categorías y precios | SPEC-CAI-001 cubre catálogo maestro y catálogo del negocio | Parcial / ownership por separar |
| DOM-05 | Inventory | Existencias, depósitos y movimientos | SPEC-CAI-001 incluye recepción y stock; SPEC-ORD consume disponibilidad | Parcial |
| DOM-06 | Procurement | Proveedores y compras | SPEC-CAI-001 cubre proveedores, compras y órdenes | Draft amplio / requiere límites |
| DOM-07 | Messaging | Conversaciones y comunicación | SPEC-MSG-001 | Draft especializado |
| DOM-08 | Customers | Clientes y relaciones comerciales | SPEC-CUS-CRM-001 | Draft especializado |
| DOM-09 | Cart & Checkout | Carritos y procesos de compra | Plan Maestro; referencias de flujo en COM y ORD | Sin SPEC autónoma identificada |
| DOM-10 | Orders | Pedidos y estados comerciales | SPEC-ORD-001 | Draft especializado |
| DOM-11 | Sales | Ventas y documentos comerciales no fiscales | SPEC-COM-001 | Draft compartido con Payments y Cash |
| DOM-12 | Fulfillment | Preparación y entrega | SPEC-ORD-001 incluye preparación, despacho y entrega | Cobertura compartida; ownership a delimitar |
| DOM-13 | Payments | Pagos y conciliación | SPEC-COM-001 | Draft compartido con Sales y Cash |
| DOM-14 | Cash Management | Caja, cuentas, arqueos y movimientos | SPEC-COM-001 | Draft compartido con Sales y Payments |
| DOM-15 | Accounting | Información y operaciones contables | Plan Maestro; referencias de integración en COM | Sin SPEC autónoma identificada |
| DOM-16 | Reporting & Analytics | Indicadores y reportes | Plan Maestro y KPIs distribuidos en SPEC | Sin SPEC autónoma identificada |
| DOM-17 | Workflow & BPM | Procesos y automatización | Plan Maestro, sección 9 | Marco conceptual; SPEC pendiente |
| DOM-18 | Process Intelligence | Análisis de eventos y comportamiento de procesos | Plan Maestro, sección 9; envelope de eventos en ORD y MSG | Evolutivo / sin SPEC autónoma |
| DOM-19 | Integrations | Sistemas externos y APIs | Referencias distribuidas en COM, ORD y CAI | Sin SPEC autónoma identificada |
| DOM-20 | Platform Administration | Administración de la plataforma SaaS | Plan Maestro | Sin SPEC autónoma identificada |
| DOM-21 | Billing & Fiscal Documents | Comprobantes fiscales (factura, NC, ND), puntos de venta, numeración, CAE y documento previo no fiscal | ADR-015; plan de facturación 2026-12-14; WPS-SPEC-TAX-001 §4.2 (candidato previo) | SPEC-BIL-001 DRAFT |

Desde el PR #508 cada dominio tiene además una SPEC TO-BE DRAFT en `DRAFTS/DOMAIN-SPECS/` (ver [README](../README.md)); las columnas de cobertura y estado describen las fuentes previas a ese pack. La cobertura se refiere a los documentos revisados en el inventario inicial, no a una auditoría completa del repositorio ni a un juicio de implementación.

## 3. Secuencia de especificación declarada por el Plan Maestro

La sección 11 enumera este orden:

1. Identity & Access
2. Business & Tenancy
3. Organization & Membership
4. Catalog & Products
5. Customers
6. Inventory
7. Procurement & Suppliers
8. Cart & Checkout
9. Orders
10. Sales
11. Payments
12. Cash Management
13. Messaging
14. Fulfillment
15. Accounting
16. Reporting & Analytics
17. Workflow & BPM
18. Process Intelligence
19. Platform Administration

**Diferencia detectada:** Integrations figura en el catálogo de 20 dominios de la sección 6, pero no aparece en la secuencia de 19 dominios de la sección 11. No se corrige por inferencia. Requiere decisión sobre su posición y dependencias.

## 4. Límites que deben resolverse antes de declarar ownership definitivo

### 4.1 Identity & Access / Business & Tenancy / Organization

El Plan incluye Membership dentro de Identity & Access en la descripción del dominio, pero la secuencia utiliza Organization & Membership. La SPEC-TEAM también aborda colaboradores y decisiones de roles/membresías. Debe definirse con precisión:
- quién es dueño de User, Business y Membership;
- dónde reside la relación laboral/organizativa;
- quién administra roles y permisos;
- cómo se separa identidad global de pertenencia a una empresa.

No duplicar Membership en dos dominios.

### 4.2 Catalog / Inventory / Procurement

SPEC-CAI agrupa capacidades de catálogo maestro, catálogo del negocio, proveedores, compras, recepción, inventario y precio de venta. El Plan separa Catalog, Inventory y Procurement. La consolidación debe distribuir responsabilidades por entidad y proceso, preservando CAI como capacidad/proceso de abastecimiento si esa es la decisión final; no convertirlo automáticamente en dueño de todas las entidades que utiliza.

### 4.3 Orders / Sales / Payments / Cash Management

SPEC-COM agrupa ventas, pagos, cuentas de clientes y caja; SPEC-ORD define el ciclo de pedido. Deben mantenerse separados los hechos y ciclos de vida: pedido, venta, pago, deuda/cuenta de cliente y movimiento de caja. Las relaciones entre ellos se expresan mediante referencias y eventos/contratos, no mediante una única entidad o estado global.

### 4.4 Orders / Fulfillment

SPEC-ORD cubre preparación, despacho y entrega. El Plan define Fulfillment como dominio independiente. Se debe decidir qué estado y entidad pertenecen al pedido y cuáles al cumplimiento logístico; evitar que dos dominios gobiernen la misma transición.

### 4.5 Messaging / Customers / Orders

Messaging es dueño de conversaciones y mensajes; Customers es dueño del perfil/relación de cliente; Orders es dueño del pedido. Vincular una conversación con cliente o pedido no transfiere ownership.

## 5. Relaciones de proceso indicadas por el Plan Maestro

La sección 6.1 presenta el flujo conceptual:

Customers → Messaging → Cart & Checkout → Orders

Desde Orders se relacionan:
- Payments
- Inventory
- Fulfillment
- Reporting & Analytics

Luego:
- Fulfillment → Sales
- Payments → Cash Management
- Sales → Accounting
- Sales → Billing → Accounting y Tax (ADR-015; agregado al flujo del Plan)
- Cash Management → Accounting
- Accounting → Reporting & Analytics

Orders e Inventory también alimentan Reporting & Analytics.

Este diagrama representa relaciones conceptuales del Plan Maestro; no demuestra contratos implementados ni define por sí solo la secuencia transaccional definitiva.

## 6. Reglas de diseño del mapa

1. Cada entidad tendrá un único dominio owner.
2. Cada proceso tendrá un dominio responsable y declarará dominios participantes.
3. Los dominios publican contratos explícitos; no acceden directamente a tablas ajenas como mecanismo de integración.
4. Los estados se separan por agregado/ciclo de vida; no se crea un estado global para procesos distintos.
5. La seguridad, auditoría, observabilidad y tenancy son capacidades transversales, aunque su ownership técnico debe quedar explícito.
6. El mapa se mantiene independiente de la distribución actual de carpetas/módulos del código.
7. Todo límite no resuelto permanece OPEN hasta decisión registrada.

## 7. Próximas decisiones requeridas

| ID | Decisión | Estado |
|---|---|---|
| DM-DEC-001 | Ubicación de Integrations en el orden de especificación | OPEN |
| DM-DEC-002 | Ownership de Membership entre Identity & Access y Organization | DIRECCIÓN APROBADA — ADR-001 (Membership en IAM; Organization organiza el trabajo) |
| DM-DEC-003 | Separación de Catalog, Inventory y Procurement frente a SPEC-CAI | DIRECCIÓN APROBADA — ADR-002, ADR-003, ADR-004 |
| DM-DEC-004 | Límites de Orders y Fulfillment | DIRECCIÓN APROBADA — ADR-008 |
| DM-DEC-005 | Descomposición de SPEC-COM en Sales, Payments, Cash Management y Customer Accounts | DIRECCIÓN APROBADA — ADR-007, ADR-010, ADR-011; Customer Accounts sin SPEC de dominio (CON-019) |
| DM-DEC-006 | Alcance de Cart & Checkout respecto de Orders | DIRECCIÓN APROBADA — ADR-005, ADR-006 |

## 8. Fuentes

- Plan Maestro Wapsell v1.0, secciones 2, 6, 6.1, 6.2 y 11.
- SPEC-COM-001 v0.1.
- SPEC-CUS-CRM-001 v0.1.
- SPEC-MSG-001 v0.1.
- SPEC-ORD-001 v0.1.
- SPEC-CAI-001 v0.2.
- SPEC-TEAM-001 v0.1.
