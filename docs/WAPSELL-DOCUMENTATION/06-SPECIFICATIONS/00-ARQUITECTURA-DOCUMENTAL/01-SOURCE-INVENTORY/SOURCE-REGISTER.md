# Registro de fuentes Wapsell

**Estado:** DRAFT — inventario inicial, no exhaustivo  
**Fecha de corte:** 2026-12-14  
**Regla:** las fuentes se referencian; no se duplican ni se reescriben desde este inventario.

## 1. Fuentes rectoras

| ID | Fuente | Versión/fecha | Tipo | Autoridad inicial | Cobertura |
|---|---|---|---|---|---|
| SRC-PLAN-001 | WAPSELL_PLAN_MAESTRO_v1.0.md | v1.0 | Plan maestro | Marco organizativo y de transformación; sujeto a decisiones aprobadas posteriores | Gobernanza, dominios, arquitectura, BPM, roadmap, trazabilidad |
| SRC-COM-001 | WAPSELL_SPEC-COM-001_Ventas_Caja_y_Pagos_v0.1.md | v0.1 | SPEC funcional/técnica | Draft | Sales, Payments, Cash Management, Customer Accounts |
| SRC-CUS-001 | WAPSELL_SPEC-CUS-CRM-001_Clientes_y_CRM_v0.1.md | v0.1 | SPEC AS-IS/TO-BE | Draft | Customers, CRM |
| SRC-MSG-001 | WAPSELL_SPEC-MSG-001_Mensajeria_y_Conversaciones_v0.1.md | v0.1 | SPEC funcional/técnica | Draft | Messaging; interacción con Assistant Runtime y ERP |
| SRC-ORD-001 | WAPSELL_SPEC-ORD-001_Pedidos_y_Ciclo_de_Vida_v0.1.md | v0.1 | SPEC funcional/técnica | Draft | Orders, ciclo de vida y coordinación con Fulfillment |
| SRC-CAI-001 | WAPSELL_SPEC_CAI_001_Centro_Abastecimiento_Inteligente_v0.2 1.md | v0.2 (archivo fuente recibido) | SPEC funcional/técnica | Draft | Abastecimiento, catálogo maestro, proveedores, compras, recepción, precios e inventario |
| SRC-TEAM-001 | WAPSELL_SPEC-TEAM-001_Colaboradores_y_Equipos_v0.1.md | v0.1 | SPEC especializada | Draft | Organization, colaboradores y equipos; referencia a decisiones AUTH |

## 2. Fuentes de implementación

El inventario documental debe complementarse con evidencia del repositorio operativo fmonfasani/otrarondamas:

- Esquema Prisma y migraciones existentes.
- Módulos NestJS: controllers, services, repositories, DTOs, guards y policies.
- Frontend: rutas, páginas, componentes y clientes API.
- Tests unitarios, integración, E2E y fixtures.
- Configuración de tenancy, BusinessContext y autorización.
- Eventos, jobs, webhooks e integraciones externas.
- CI workflows y gates de calidad.

**Estado de esta sección:** pendiente de completar por dominio con rutas concretas, commit inspeccionado y evidencia reproducible. No se declara auditado el código por el solo hecho de listar estas fuentes.

## 3. Fuentes de decisión

| Fuente | Tratamiento |
|---|---|
| Decisiones aprobadas y registradas (incluidas OR-B2-001 a OR-B2-026 y decisiones AUTH referenciadas por SPEC-TEAM) | Preservar; no reabrir sin justificación formal |
| Decisiones en borradores o propuestas | No asumir como aprobadas |
| Conversaciones, prompts y notas de trabajo | Insumos; no son autoridad normativa por sí solos |
| Mockups y demos | Evidencia de diseño/demo, nunca prueba de implementación |

## 4. Reglas de clasificación

- VERIFIED BY CODE: comportamiento comprobado en código, con ruta y commit.
- PRESENT IN TESTS: escenario cubierto por tests; no demuestra por sí solo despliegue productivo.
- DATA OBSERVED: dato consultado de una fuente real identificada, con fecha y método.
- DEMO ONLY: contenido de demo/mockup/prototipo.
- NOT VERIFIED: no se encontró evidencia suficiente.
- DECISION REQUIRED: requiere decisión explícita de negocio o arquitectura.

## 5. Gaps del inventario

1. No se ha demostrado que todas las SPEC existentes estén presentes en una ubicación única del repositorio.
2. El archivo CAI recibido se identifica como v0.2, mientras que existe una versión v0.1 en el contexto de trabajo; se debe comparar contenido y establecer cuál es la revisión vigente, sin sobrescribir ninguna.
3. El Plan Maestro presenta un catálogo de 20 dominios y una secuencia de trabajo que enumera 19; la omisión de Integrations se registra en el documento de conflictos.
4. Falta completar el inventario de decisiones, código, pruebas y fuentes operativas por dominio.

## 6. Próxima actualización

Agregar una fila por cada fuente nueva y actualizar estado/versión solo con evidencia. Registrar diferencias entre versiones como cambios explícitos; no reemplazar archivos fuente automáticamente.
