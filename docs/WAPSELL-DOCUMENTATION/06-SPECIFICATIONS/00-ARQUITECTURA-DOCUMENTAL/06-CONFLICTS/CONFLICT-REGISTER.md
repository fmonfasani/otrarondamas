# Registro inicial de conflictos y gaps

**Estado:** DRAFT — hallazgos documentales, sin decisiones de resolución  
**Fuentes revisadas:** Plan Maestro v1.0 y SPEC-COM, CUS-CRM, MSG, ORD, CAI v0.2 y TEAM v0.1.

| ID | Tema | Fuentes | Hallazgo | Impacto potencial | Resolución requerida | Estado |
|---|---|---|---|---|---|---|
| CON-001 | Catálogo de dominios vs secuencia | Plan Maestro §6 y §11 | El catálogo declara 20 dominios; la secuencia enumera 19 y omite Integrations | Roadmap y dependencias incompletas | Definir posición y prerequisitos de Integrations | OPEN |
| CON-002 | Membership ownership | Plan Maestro §6 y §11; SPEC-TEAM | Identity & Access menciona membresías, pero la secuencia agrupa Organization & Membership | Doble autoridad sobre membresía, roles y pertenencia | Separar identidad, tenancy, membership y estructura organizativa | OPEN |
| CON-003 | CAI agrupa múltiples dominios | Plan Maestro §6; SPEC-CAI | CAI incluye catálogo maestro, catálogo del negocio, proveedores, compras, recepción, stock y precio de venta | Acoplamiento y ownership ambiguo | Mapear entidad/proceso a Catalog, Inventory y Procurement; definir CAI como capacidad coordinadora si se confirma | OPEN |
| CON-004 | COM agrupa Sales, Payments y Cash | Plan Maestro §6; SPEC-COM | Una SPEC cubre ventas, pagos, cuenta corriente, caja, arqueos, gastos y conciliación | Ciclos de vida y responsabilidades mezcladas | Separar bounded contexts y conservar relaciones/contratos | OPEN |
| CON-005 | Customer Accounts sin dominio explícito | Plan Maestro §6; SPEC-COM y SPEC-CUS | COM define Customer Accounts; el catálogo no tiene dominio separado de cuentas por cobrar | Riesgo de duplicar saldo/deuda en Customers, Sales o Accounting | Definir owner del subdominio de cuentas por cobrar y límites con Accounting | OPEN |
| CON-006 | Orders / Fulfillment | Plan Maestro §6; SPEC-ORD | SPEC-ORD incluye preparación, despacho y entrega, mientras Fulfillment es dominio independiente | Estados y responsabilidades duplicadas | Separar estado comercial del pedido y estado de ejecución logística | OPEN |
| CON-007 | Cart & Checkout sin SPEC propia | Plan Maestro §6 y §11; SPEC-ORD y SPEC-COM | El dominio figura en catálogo y secuencia, pero no se identificó SPEC autónoma entre las fuentes revisadas | Vacíos en carrito, reserva, checkout y conversión a pedido | Definir alcance, agregados y contratos | OPEN |
| CON-008 | Integrations sin secuencia | Plan Maestro §6 y §11; SPEC-COM, ORD y CAI | Integrations figura como dominio, pero no tiene lugar en el orden de trabajo y sus capacidades aparecen distribuidas | Integraciones inconsistentes y ownership técnico difuso | Definir si es dominio/capacidad transversal y sus límites | OPEN |
| CON-009 | Reporting & Analytics vs Process Intelligence | Plan Maestro §6 y §9; SPEC-ORD y MSG | Reporting agrega indicadores/reportes; Process Intelligence analiza eventos y comportamiento de procesos | Duplicación de métricas y semántica analítica | Definir responsabilidades, modelos de lectura y ownership de definiciones KPI | OPEN |
| CON-010 | Assistant Runtime vs Messaging | SPEC-MSG | La SPEC separa Messaging, Assistant Runtime y ERP; Assistant Runtime no figura como dominio en el catálogo de 20 | Ambigüedad sobre ejecución de herramientas, contexto y autonomía | Definirlo como subdominio, componente de plataforma o dominio independiente | OPEN |
| CON-011 | Versión de SPEC-CAI | Archivo recibido CAI v0.2 y archivo de trabajo CAI v0.1 | Hay dos versiones identificables en el material de trabajo; no se compararon exhaustivamente ni se estableció autoridad | Riesgo de consolidar una versión obsoleta | Comparar diffs, registrar cambios y designar versión fuente sin borrar antecedentes | OPEN |
| CON-012 | Estado documental vs ubicación | Plan Maestro §2 y README de 06-SPECIFICATIONS | La ubicación en CANONICAL no equivale a aprobación; estados documentales son independientes | Falsa percepción de aprobación/implementación | Mantener estado explícito en cada SPEC y registro de decisiones | CONTROL |

## Criterios de severidad

- **Crítico:** puede generar duplicidad de autoridad, corrupción/inconsistencia de datos o ruptura de tenancy.
- **Alto:** afecta límites de dominio, contratos o procesos end-to-end.
- **Medio:** afecta roadmap, reporting o consistencia documental.
- **Bajo:** mejora de nomenclatura o presentación sin impacto funcional directo.

La severidad se asignará después de evaluar escenarios y evidencia; no se infiere solo del título del conflicto.

## Regla de cierre

Un conflicto solo pasa a RESOLVED cuando:
1. existe una decisión explícita y registrada;
2. se identifican las fuentes afectadas;
3. se actualizan las referencias y trazabilidad necesarias;
4. se conserva el historial de la decisión;
5. no se interpreta el cierre documental como autorización automática para implementar.
