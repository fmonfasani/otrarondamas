# Wapsell — Target Architecture Map

**ID:** WPS-ARCH-TARGET-MAP-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER / ARCHITECTURE REVIEW REQUIRED  
**Baseline inspected:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`

## 1. Objetivo

Definir un mapa compacto de responsabilidades y dependencias para que cada cambio se ubique en la capa y el dominio correcto. Es una dirección objetivo, no una afirmación de que todas las capacidades estén implementadas o aprobadas.

## 2. Capas lógicas

1. **Canales y experiencia:** Admin Web, experiencia cliente Web/PWA, POS y futuras interfaces. Presentan información y consumen contratos; no son propietarios de reglas críticas.
2. **Aplicación y API:** controllers, DTO/validation, application services, orchestration y adapters. Convierte solicitudes en casos de uso.
3. **Dominios de negocio:** entidades, reglas, invariantes, políticas y servicios de dominio. Cada dominio es dueño de sus datos y decisiones.
4. **Capacidades transversales:** identidad, tenancy, autorización, auditoría, eventos, procesos, integraciones, notificaciones, archivos, configuración y observabilidad.
5. **Infraestructura técnica:** PostgreSQL/Prisma, colas/jobs cuando corresponda, almacenamiento, runtime, redes, secretos, CI/CD, backup y recuperación.
6. **Inteligencia de procesos:** consume eventos y datos de ejecución para medir, diagnosticar y recomendar. No modifica reglas o procesos sensibles sin autorización.

Las capas son límites lógicos, no despliegues separados.

## 3. Arquitectura de despliegue recomendada

Mantener un **Modular Monolith** como forma inicial del backend NestJS. La separación se logra con módulos, contratos, ownership de datos y reglas de dependencia. No crear microservicios por módulo ni introducir infraestructura distribuida sin un caso operativo demostrado.

La base de datos puede ser compartida físicamente, pero los límites de propiedad, tenancy, transacciones y acceso deben ser explícitos. RLS complementa, no reemplaza, la autorización de aplicación.

## 4. Capacidades transversales

| Capacidad | Contrato/responsabilidad |
|---|---|
| Identity | principal, credenciales, sesiones y ciclo de vida de usuario |
| Tenancy / Business Context | tenant activo y contexto autorizado |
| Authorization | roles, memberships, permisos y políticas |
| Audit & Traceability | actor, acción, recurso, tenant, instante, motivo y correlación |
| Event Platform | contratos versionados, outbox, publicación, consumo e idempotencia |
| Process Platform | definición/versionado/instancia/estado y tareas de procesos BPMN |
| Integration Platform | adapters, webhooks, credenciales, límites, errores y reintentos |
| Notification | entrega multicanal y preferencias |
| File Management | metadatos, almacenamiento, ownership y acceso |
| Configuration | configuración y políticas por tenant con defaults controlados |
| Observability | logs, métricas, trazas, alertas y correlación |

## 5. Dominios verticales

| Dominio | Propiedad principal |
|---|---|
| Catalog | productos, categorías, variantes, unidades y nomenclatura |
| Commerce | tienda, catálogo comercial, carrito y checkout |
| Orders & Fulfillment | pedido, ciclo de vida, preparación y entrega |
| Inventory | existencias, reservas, lotes, ubicaciones y movimientos |
| Procurement | solicitudes, órdenes de compra, recepciones y devoluciones |
| Suppliers | identidad y condiciones del proveedor |
| Sales | venta y ciclo comercial |
| Payments | cobros, intentos externos y reembolsos |
| Cash & Treasury | caja, movimientos, cierres y arqueos |
| Accounts Receivable | deudas, aplicaciones y cobranzas |
| Accounts Payable | obligaciones y pagos a proveedores |
| CRM | cliente y relación comercial |
| Workforce | colaboradores, asignaciones y perfiles operativos |
| Reporting | consultas, métricas y vistas analíticas con aislamiento |

La tabla define ownership conceptual. La estructura física existente debe verificarse antes de mover código o tablas.

## 6. Reglas de dependencia

- Las capacidades transversales no deben depender de un dominio específico.
- Un dominio no debe acceder directamente a tablas privadas de otro dominio.
- Los flujos síncronos usan contratos de aplicación explícitos.
- Los flujos asíncronos usan eventos versionados y consumidores idempotentes.
- Las transacciones ACID deben permanecer dentro de límites consistentes y acotados.
- Los procesos largos coordinan dominios sin apropiarse de sus datos.
- Los reportes no deben convertirse en una vía para eludir autorización o tenancy.
- Los adaptadores externos no deben filtrar modelos específicos de proveedores al dominio.

## 7. Proceso, BPMN y transacciones

BPMN se reserva para procesos empresariales duraderos, con estados, decisiones, responsables, timers, intervención humana o compensaciones. La operación atómica (por ejemplo, registrar un pago o reservar stock) se implementa en el dominio y su transacción.

El motor de procesos no debe ser fuente paralela de verdad para saldos, stock, pagos ni estados de dominio. Debe coordinar y referenciar las entidades propietarias.

## 8. Inteligencia y datos de proceso

Para los eventos de negocio relevantes, evaluar la captura de:
- eventId, eventType y schemaVersion;
- tenantId/businessId;
- entityType/entityId;
- processDefinitionId/processVersion/processInstanceId;
- previousState y newState;
- actorType/actorId;
- occurredAt y recordedAt;
- correlationId y causationId;
- result, errorCode y duration cuando aplique.

No todos los eventos requieren todos los campos; la política de privacidad y minimización de datos prevalece. Evitar PII en labels de métricas y logs.

## 9. Decisiones que requieren validación

Este mapa no autoriza:
- nuevos modelos, tablas, columnas, migraciones o RLS;
- nuevos contratos API o eventos;
- cambios en permisos, roles o identidad;
- nuevos servicios, colas o proveedores;
- motor BPMN runtime o ejecución automática;
- cambios de alcance MVP o despliegues.

Cada decisión debe reconciliarse con Owner Rulings, Decision Register y General SPEC vigente antes de implementarse.
