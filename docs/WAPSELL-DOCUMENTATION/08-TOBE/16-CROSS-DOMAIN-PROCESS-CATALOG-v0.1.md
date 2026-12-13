# Wapsell — Cross-domain Process Catalog

**ID:** WPS-PROC-CATALOG-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER / PROCESS REVIEW REQUIRED

## 1. Propósito

Dar un índice de procesos empresariales que cruzan dominios. No reemplaza las especificaciones TO-BE de cada dominio ni declara que exista un motor BPMN runtime.

## 2. Catálogo inicial

| ID propuesto | Proceso | Dominios participantes | Resultado |
|---|---|---|---|
| PROC-O2C | Order-to-Cash / pedido a cobro | Commerce, Orders, Inventory, Fulfillment, Sales, Payments, Cash, Receivables, Reporting | pedido cumplido y efecto económico conciliado |
| PROC-P2P | Procure-to-Pay / abastecimiento a pago | Suppliers, Procurement, Inventory, Payables, Cash, Reporting | mercadería recibida y obligación/pago registrado |
| PROC-RET | Returns & Refunds | Orders, Sales, Inventory, Payments, Cash, Receivables/Payables | devolución, reversión de stock y reembolso según política |
| PROC-REPL | Inventory Replenishment | Catalog, Inventory, Procurement, Suppliers | necesidad de reposición convertida en compra |
| PROC-ONB | Business & Workforce Onboarding | Identity, Tenancy, Authorization, Workforce, Configuration, Audit | negocio/colaborador habilitado con permisos controlados |
| PROC-MSG | Customer Communication | CRM, Messaging, Notification, Orders, Commerce | interacción registrada y vinculada al contexto comercial |
| PROC-CHANGE | Process Change Governance | Process Platform, Authorization, Audit, Observability | cambio de proceso versionado, probado y aprobado |

Los IDs son propuestos; deben reservarse y aprobarse en el catálogo canónico antes de utilizarlos como identificadores normativos.

## 3. Cuándo usar BPMN

Usar BPMN cuando el proceso:
- atraviesa varios dominios;
- tiene duración prolongada o espera externa;
- incluye decisiones de negocio, tareas humanas o timers;
- necesita reintentos, compensaciones o manejo explícito de excepciones;
- requiere medir ciclo, cuellos de botella y cumplimiento.

No crear una instancia BPMN para cada operación CRUD o transacción breve. Las transacciones locales permanecen en los servicios de dominio.

## 4. Ficha mínima de proceso

Cada proceso formal debe identificar:
- ID, nombre, owner y objetivo;
- evento de inicio y resultado esperado;
- participantes, lanes y responsabilidades;
- dominios y casos de uso invocados;
- estados, gateways, timers y tareas humanas;
- datos de referencia y propietario de cada dato;
- permisos y límites de tenant;
- eventos, correlationId y causationId;
- errores, reintentos, compensaciones y escalamiento;
- métricas (lead time, cycle time, throughput, error rate);
- versión BPMN, compatibilidad de instancias y aprobación;
- tests de camino feliz, excepciones, concurrencia y recuperación.

## 5. Relación con el modelo de datos

El proceso mantiene su propia identidad de instancia y referencia las entidades de dominio. No duplica saldos, stock, pagos ni estados maestros. Los cambios de dominio se ejecutan por sus APIs/servicios y se reflejan mediante eventos confiables.

## 6. Orden de especificación recomendado

1. Order-to-Cash.
2. Procure-to-Pay.
3. Returns & Refunds.
4. Inventory Replenishment.
5. Business & Workforce Onboarding.
6. Customer Communication.
7. Process Change Governance.

El orden es una recomendación de análisis, no una autorización de implementación.
