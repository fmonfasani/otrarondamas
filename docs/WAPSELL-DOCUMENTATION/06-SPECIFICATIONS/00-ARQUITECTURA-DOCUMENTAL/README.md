# Arquitectura documental de especificaciones Wapsell

**Estado:** DRAFT — estructura documental en construcción  
**Versión:** 1.1  
**Fecha:** 2026-12-14

## Propósito

Esta carpeta contiene los documentos que gobiernan la estructura, organización, cobertura y trazabilidad de las especificaciones de Wapsell. Se mantiene separada de las especificaciones funcionales existentes para no mezclarlas ni alterar su ubicación.

## Entregables desarrollados

| Documento | Ruta | Estado |
|---|---|---|
| Registro de fuentes | [SOURCE-REGISTER.md](01-SOURCE-INVENTORY/SOURCE-REGISTER.md) | DRAFT |
| Mapa de dominios (20 dominios del Plan Maestro + Billing, ADR-015) | [WAPSELL-DOMAIN-MAP.md](02-DOMAIN-MAP/WAPSELL-DOMAIN-MAP.md) | DRAFT |
| Dependencias entre dominios | [DOMAIN-DEPENDENCIES.md](03-DEPENDENCIES/DOMAIN-DEPENDENCIES.md) | DRAFT |
| Matriz de ownership de entidades | [ENTITY-OWNERSHIP-MATRIX.md](04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md) | DRAFT |
| Registro de conflictos y gaps | [CONFLICT-REGISTER.md](06-CONFLICTS/CONFLICT-REGISTER.md) | DRAFT |

## Estructura completa

| Carpeta | Responsabilidad |
|---|---|
| 00-GOVERNANCE/ | Reglas, estados, versionado y aprobación documental |
| 01-SOURCE-INVENTORY/ | Inventario de fuentes y especificaciones existentes |
| 02-DOMAIN-MAP/ | Catálogo y límites de dominios |
| 03-DEPENDENCIES/ | Dependencias e integraciones entre dominios |
| 04-DATA-OWNERSHIP/ | Ownership de entidades, datos y procesos |
| 05-ASIS/ | Evidencia del estado actual |
| 06-CONFLICTS/ | Duplicaciones, contradicciones y gaps |
| 07-DECISIONS/ | Decisiones de arquitectura y negocio |
| 08-TRANSFORMATION/ | Plan de consolidación y transición |
| 09-TRACEABILITY/ | Trazabilidad de requisitos, procesos, datos y tests |
| 10-TEMPLATES/ | Plantillas documentales comunes |

## Relación con la estructura vigente

La raíz de 06-SPECIFICATIONS/ conserva su organización actual:
- CANONICAL/: especificaciones ubicadas como canónicas; la ubicación no implica aprobación.
- DRAFTS/: especificaciones en elaboración.
- SPECIALIZED/: especificaciones especializadas por tema.

Esta carpeta no reemplaza esas categorías ni mueve documentos. Define la arquitectura documental transversal y los criterios para evolucionar el conjunto.

## Registro de decisiones

- [Decision Register — Wapsell TO-BE v0.1](07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md): 15 decisiones aprobadas como dirección funcional y arquitectónica del TO-BE (ADR-015, Billing, agregada el 2026-12-14). La aprobación no autoriza implementación técnica ni cambios productivos.

## SPEC de dominio TO-BE

Se preparó un paquete de 21 especificaciones independientes en `DRAFTS/DOMAIN-SPECS/`: los 20 dominios del catálogo del Plan Maestro v1.0 más Billing & Fiscal Documents (ADR-015, 2026-12-14). Todas permanecen en estado `DRAFT`: la aprobación de las 14 ADR fija dirección funcional/arquitectónica, pero no convierte automáticamente cada SPEC en baseline ni autoriza implementación.

| ID | Dominio | Documento |
|---|---|---|
| IAM | Identity & Access | [SPEC-IAM-001](../DRAFTS/DOMAIN-SPECS/SPEC-IAM-001_Identity_Access_v0.1.md) |
| TEN | Business & Tenancy | [SPEC-TEN-001](../DRAFTS/DOMAIN-SPECS/SPEC-TEN-001_Business_Tenancy_v0.1.md) |
| ORG | Organization | [SPEC-ORG-001](../DRAFTS/DOMAIN-SPECS/SPEC-ORG-001_Organization_v0.1.md) |
| CAT | Catalog | [SPEC-CAT-001](../DRAFTS/DOMAIN-SPECS/SPEC-CAT-001_Catalog_v0.1.md) |
| INV | Inventory | [SPEC-INV-001](../DRAFTS/DOMAIN-SPECS/SPEC-INV-001_Inventory_v0.1.md) |
| PROC | Procurement | [SPEC-PROC-001](../DRAFTS/DOMAIN-SPECS/SPEC-PROC-001_Procurement_v0.1.md) |
| MSG | Messaging | [SPEC-MSG-001](../DRAFTS/DOMAIN-SPECS/SPEC-MSG-001_Messaging_v0.1.md) |
| CUS | Customers | [SPEC-CUS-001](../DRAFTS/DOMAIN-SPECS/SPEC-CUS-001_Customers_v0.1.md) |
| CHK | Cart & Checkout | [SPEC-CHK-001](../DRAFTS/DOMAIN-SPECS/SPEC-CHK-001_Cart_Checkout_v0.1.md) |
| ORD | Orders | [SPEC-ORD-001](../DRAFTS/DOMAIN-SPECS/SPEC-ORD-001_Orders_v0.1.md) |
| SAL | Sales | [SPEC-SAL-001](../DRAFTS/DOMAIN-SPECS/SPEC-SAL-001_Sales_v0.1.md) |
| FUL | Fulfillment | [SPEC-FUL-001](../DRAFTS/DOMAIN-SPECS/SPEC-FUL-001_Fulfillment_v0.1.md) |
| PAY | Payments | [SPEC-PAY-001](../DRAFTS/DOMAIN-SPECS/SPEC-PAY-001_Payments_v0.1.md) |
| CASH | Cash Management | [SPEC-CASH-001](../DRAFTS/DOMAIN-SPECS/SPEC-CASH-001_Cash_Management_v0.1.md) |
| ACC | Accounting | [SPEC-ACC-001](../DRAFTS/DOMAIN-SPECS/SPEC-ACC-001_Accounting_v0.1.md) |
| RPT | Reporting & Analytics | [SPEC-RPT-001](../DRAFTS/DOMAIN-SPECS/SPEC-RPT-001_Reporting_Analytics_v0.1.md) |
| BPM | Workflow & BPM | [SPEC-BPM-001](../DRAFTS/DOMAIN-SPECS/SPEC-BPM-001_Workflow_BPM_v0.1.md) |
| PI | Process Intelligence | [SPEC-PI-001](../DRAFTS/DOMAIN-SPECS/SPEC-PI-001_Process_Intelligence_v0.1.md) |
| INT | Integrations | [SPEC-INT-001](../DRAFTS/DOMAIN-SPECS/SPEC-INT-001_Integrations_v0.1.md) |
| PLT | Platform Administration | [SPEC-PLT-001](../DRAFTS/DOMAIN-SPECS/SPEC-PLT-001_Platform_Administration_v0.1.md) |
| BIL | Billing & Fiscal Documents | [SPEC-BIL-001](../DRAFTS/DOMAIN-SPECS/SPEC-BIL-001_Billing_Fiscal_Documents_v0.1.md) |

Los documentos fuente multidominio (CAI, COM, CUS-CRM, MSG, ORD y TEAM; registrados como SRC-* en el [inventario de fuentes](01-SOURCE-INVENTORY/SOURCE-REGISTER.md)) se conservan sin sobrescritura. El paquete redistribuye responsabilidades por ownership y referencia esas fuentes para reconciliación; no las declara obsoletas automáticamente. Los SPEC-ORD-001 y SPEC-MSG-001 del pack comparten identificador con documentos fuente anteriores (`WAPSELL_SPEC-ORD-001`, `WAPSELL_SPEC-MSG-001`); dentro del pack esas fuentes se citan como SRC-ORD-001 y SRC-MSG-001 (CON-020).

La revisión de consistencia del 2026-12-14 y su tabla de cambios están en [SPEC-PACK-CONSISTENCY-REVIEW-2026-12-14.md](06-CONFLICTS/SPEC-PACK-CONSISTENCY-REVIEW-2026-12-14.md).

## Reglas obligatorias

1. No mover, renombrar ni sobrescribir especificaciones existentes como parte de esta propuesta.
2. No inferir implementación a partir de una SPEC, mockup, demo o documento de diseño.
3. Clasificar evidencia como VERIFIED BY CODE, PRESENT IN TESTS, DATA OBSERVED, DEMO ONLY, NOT VERIFIED o DECISION REQUIRED.
4. Cada entidad y proceso debe tener un único dominio owner declarado. Otros dominios consumen contratos; no duplican su autoridad.
5. Los conflictos se registran antes de consolidar o reescribir contenido.
6. Una especificación solo cambia de estado mediante el flujo de aprobación vigente del repositorio.
7. Esta estructura documental no autoriza cambios de código, contratos, base de datos, migraciones ni despliegues.

## Orden de trabajo

1. Inventariar fuentes y documentos existentes.
2. Definir el mapa de dominios respetando el Plan Maestro vigente.
3. Resolver dependencias y ownership.
4. Registrar conflictos y decisiones.
5. Consolidar AS-IS con evidencia.
6. Elaborar TO-BE y contratos.
7. Completar trazabilidad y criterios de aceptación.

## Fuente de verdad

Ante contradicciones, no resolver por conveniencia: registrar el conflicto y aplicar la jerarquía de autoridad documental y decisiones aprobadas definida en la documentación principal de Wapsell.

### Estándar visual mínimo por SPEC

Cada una de las 21 SPEC incluye una sección de diagramas TO-BE conceptuales, expresados en Mermaid:

1. ERD conceptual: entidades y asociaciones candidatas; cardinalidades pendientes de validación.
2. Flowchart: proceso funcional principal, validaciones y resultado.
3. Sequence Diagram: actor, límite de aplicación, dominio y dependencias contractuales.
4. State Diagram: ciclo de vida conceptual del agregado principal.
5. C4 Context: actores, dominio, dominios relacionados y servicios de plataforma.
6. C4 Container: canales, límite de aplicación, componente de dominio, persistencia lógica e interfaz de eventos.

Estos diagramas no constituyen schema físico, diseño de infraestructura aprobado ni evidencia de implementación. Las relaciones ERD y las interacciones deben reconciliarse con ownership, invariantes, contratos y procesos end-to-end antes de baseline o diseño técnico.


## Profundidad mínima del modelo de datos por SPEC

Además de los seis diagramas Mermaid definidos para cada dominio, toda SPEC debe incluir un anexo de modelo lógico de datos detallado:

- ERD Mermaid `erDiagram` con entidades y atributos.
- Tipos lógicos explícitos para cada campo.
- Marcadores PK/FK y cardinalidades.
- Diccionario de datos por entidad/campo con definición y validaciones.
- Restricciones de integridad, unicidad, índices candidatos, tenant scope, auditoría y retención.
- Diferenciación explícita entre modelo conceptual propuesto, estructura física observada y estructura implementada.

Los modelos lógicos no constituyen schema Prisma, DDL, migración ni autorización para modificar persistencia. Los tipos, nombres y relaciones propuestos deben quedar sujetos a diseño técnico posterior y aprobación. No se debe inferir que una entidad o campo ya existe por aparecer en un ERD.
