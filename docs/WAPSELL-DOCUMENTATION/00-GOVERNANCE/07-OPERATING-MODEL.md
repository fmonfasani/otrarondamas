# Wapsell — Engineering Operating Model

**ID:** WPS-GOV-OPERATING-MODEL-001  
**Version:** 0.1  
**Status:** DRAFT — OWNER REVIEW REQUIRED  
**Baseline:** `main@5a37f7aa1fc6d0c322ee325d40a2c64db11b7969`  
**Purpose:** definir el modelo mínimo para diseñar, implementar, verificar y operar cambios de Wapsell sin duplicar controles ni cargar todo el repositorio en cada sesión.

## 1. Principio rector

Wapsell se desarrolla como una plataforma de capacidades compartidas y dominios de negocio coordinados por procesos. Cada cambio debe:
- tener un dueño funcional y un dominio propietario;
- reutilizar capacidades transversales existentes;
- declarar procesos y dominios impactados;
- preservar aislamiento, integridad y límites de datos;
- generar trazabilidad desde la necesidad hasta la evidencia;
- superar controles aplicables antes de considerarse cerrado.

No se exige crear una capa, servicio, tabla, proceso BPMN o documento nuevo cuando la capacidad ya existe o no aplica.

## 2. Tres planos de organización

### 2.1 Capacidades de plataforma (horizontales)

Servicios reutilizables que ofrecen políticas y contratos comunes: identidad, contexto de negocio/tenancy, autorización, auditoría, eventos, procesos, integraciones, notificaciones, archivos, configuración y observabilidad.

Se implementan una vez, con un responsable claro y contratos estables. Los dominios no deben copiar sus mecanismos.

### 2.2 Dominios de negocio (verticales)

Propietarios de entidades, reglas, invariantes y casos de uso: catálogo, comercio, pedidos/fulfillment, inventario, compras, proveedores, ventas, pagos, caja/tesorería, cuentas por cobrar, cuentas por pagar, clientes/CRM y colaboradores.

La lista es un mapa objetivo para organizar responsabilidades; no declara que todos sean módulos físicos existentes ni autoriza su creación.

### 2.3 Procesos end-to-end

Coordinan actividades que atraviesan varios dominios: Order-to-Cash, Procure-to-Pay, devoluciones/reembolsos, reposición, onboarding de negocio y ciclo de vida de colaboradores.

Un proceso no es propietario de los datos de todos los dominios. Coordina transiciones y responsabilidades; cada dominio conserva la autoridad sobre sus datos y reglas.

## 3. Jerarquía de especificación

`Capability → Domain → Business Process → Subprocess/Stage → Use Case → Application Service → Domain Rule / Transaction → Persistence & Events → UI/API → Evidence`.

No todos los casos necesitan todos los artefactos. La ficha de implementación determina aplicabilidad, reutilización, bloqueos y evidencias.

## 4. Límites arquitectónicos

- Mantener inicialmente un Modular Monolith; no crear microservicios por carpeta o por módulo.
- Los módulos verticales son propietarios de sus reglas y modelos.
- Las dependencias entre dominios se expresan mediante interfaces/servicios de aplicación o contratos explícitos, no mediante acceso arbitrario a tablas internas.
- Las operaciones que requieren consistencia fuerte usan límites transaccionales explícitos.
- Los procesos distribuidos usan eventos/outbox, idempotencia, reintentos y compensaciones donde corresponda.
- BPMN coordina procesos de negocio duraderos, con estados, decisiones, temporizadores o intervención humana. No reemplaza transacciones ni reglas de dominio.
- La UI consume contratos; no replica reglas críticas ni decide el tenant o los permisos.

## 5. Ciclo de cambio

1. Identificar necesidad, actor, resultado y alcance.
2. Identificar capability, dominio propietario, proceso y caso de uso.
3. Inspeccionar código, datos, pruebas, contratos, decisiones y documentación existente.
4. Completar el Implementation Contract.
5. Resolver decisiones y autorizaciones antes de cruzar límites sensibles.
6. Implementar en el dominio propietario y reutilizar capacidades transversales.
7. Ejecutar quality gates aplicables.
8. Revisar diff, migraciones, seguridad, aislamiento y evidencia.
9. Actualizar trazabilidad, catálogo y documentación afectada.
10. Desplegar solo mediante el flujo autorizado y verificar el comportamiento posterior.

## 6. Roles de gobierno

| Rol | Responsabilidad |
|---|---|
| Owner / Product Owner | Prioridades, reglas de negocio, alcance y decisiones reservadas. |
| Domain Owner | Coherencia funcional y aceptación del dominio. |
| Architect / Tech Lead | Límites, dependencias, contratos e integridad arquitectónica. |
| Implementer | Código, pruebas, documentación y evidencia del cambio. |
| Independent Reviewer | Revisión de riesgos, contratos, seguridad y diff. |
| Release Owner | Aprobación y coordinación del despliegue según política. |

Una persona puede cubrir varios roles, pero la evidencia debe indicar quién tomó cada decisión y bajo qué autoridad.

## 7. Estados independientes

No usar un único estado para representar situaciones distintas.

- Documental: `PROPOSED`, `DRAFT`, `APPROVED`, `SUPERSEDED`, `HISTORICAL`, `RETRACTED`.
- Implementación: `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED_BY_TEST`, `VERIFIED_BY_EXECUTION`, `ACCEPTED_RISK`.
- Autorización: `NOT_AUTHORIZED`, `AUTHORIZED_WITHIN_SCOPE`, `APPROVAL_REQUIRED`, `BLOCKED`.

No inferir un estado a partir de otro.

## 8. Regla de proporcionalidad

Aplicar controles por impacto y riesgo. Seguridad, tenancy, autorización, integridad de datos, auditoría y trazabilidad son obligatorios cuando el cambio los afecta. BPMN, integraciones, archivos, UI, infraestructura o migraciones son obligatorios solo cuando corresponden. Todo `NOT_APPLICABLE` debe tener una justificación breve.

## 9. Qué no se debe hacer

- Crear un servicio transversal dentro de cada dominio.
- Crear microservicios sin justificación operativa.
- Usar BPMN como sustituto de lógica transaccional.
- Permitir que un dominio escriba directamente en tablas de otro.
- Mezclar estado actual, objetivo, aprobación e implementación.
- Marcar una capacidad como implementada por la mera existencia de una pantalla o endpoint.
- Cargar o resumir las 16 secciones documentales completas para cada tarea.

## 10. Estado de adopción

Este documento define un modelo propuesto. No aprueba por sí solo cambios de schema, API, permisos, infraestructura, contratos ni alcance de producto. La adopción debe reconciliarse con Owner Rulings, Decision Register, General SPEC v0.5 y decisiones posteriores.
