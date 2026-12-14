# WAPSELL — SPEC-PI-001
## Process Intelligence

| Campo | Valor |
|---|---|
| Identificador | `SPEC-PI-001` |
| Dominio | Process Intelligence |
| Versión | 0.1 |
| Estado | DRAFT — aprobado como dirección TO-BE, pendiente de revisión y baseline |
| Fecha | 2026-12-14 |
| Fuente normativa | Plan Maestro Wapsell v1.0 + Decision Register TO-BE v0.1 |
| Implementación | NO IMPLICA IMPLEMENTACIÓN; AS-IS debe consultarse en inventarios auditados |

> Esta especificación define el comportamiento objetivo del dominio. No afirma que esté implementado. Los nombres de entidades, estados y eventos son conceptuales hasta su reconciliación con el repositorio operativo. No autoriza cambios de código, schema, migraciones, contratos productivos, merges ni despliegues.

## 1. Propósito y resultado esperado

Capturar eventos de proceso normalizados y producir métricas, diagnóstico y recomendaciones explicables.

## 2. Alcance funcional

**Incluye:** Cycle time, throughput, frecuencia, transiciones, retrabajo, fallas, SLA, predicción y drift.

**Excluye:** capacidades cuyo ownership corresponde a otros dominios; funcionalidades no aprobadas; cambios físicos de persistencia o infraestructura. Las capacidades de orquestación no adquieren ownership de los datos que coordinan.

## 3. Actores y casos de uso principales

Actores internos: Owner/Admin del negocio, operador autorizado, colaborador, servicio de aplicación y procesos de sistema. Actores externos: cliente, proveedor o integración cuando corresponda. Cada actor actúa dentro de un tenant y con permisos explícitos.

Flujos principales: Ingerir evento; validar esquema; correlacionar caso; calcular tiempos/transiciones; detectar desvíos; recomendar acción.

## 4. Ownership y límites de contexto

**Owner:** PI owns analytical models/findings; source domains own business events and state.

**Entidades conceptuales:** ProcessEvent, EventSchema, ProcessCase, ProcessMetric, BottleneckFinding, Recommendation.

Regla de límite: el dominio es autoridad de escritura de sus agregados. Los consumidores consultan proyecciones/contratos o solicitan comandos; no escriben directamente tablas de otro dominio. Los identificadores externos no sustituyen la autorización del tenant.

## 5. Reglas de negocio e invariantes

1. Primero calidad del evento común; luego process mining/Markov/ML. No ejecutar acciones críticas automáticamente; recomendación con aprobación humana.
2. Toda operación tenant-scoped valida tenant, actor, permiso y estado del agregado en el servidor.
3. Los cambios confirmados conservan actor, timestamp, motivo y correlación; correcciones se realizan mediante operaciones compensatorias cuando corresponda.
4. Los reintentos no duplican efectos: comandos y consumidores deben ser idempotentes.
5. Ninguna transición se ejecuta por actualización arbitraria de estado desde la interfaz.
6. La información histórica aceptada no cambia por modificaciones posteriores de datos maestros.
7. Las reglas financieras, contables, fiscales y legales requieren validación especializada antes de su implementación.

## 6. Procesos y estados

**Estados / ciclo de vida conceptual:** RECEIVED → VALIDATED → CORRELATED → ANALYZED; recommendation PROPOSED → APPROVED/REJECTED..

**Eventos de dominio candidatos:** PROCESS_EVENT_ACCEPTED, PROCESS_CASE_CORRELATED, BOTTLENECK_DETECTED, RECOMMENDATION_CREATED. Los eventos se publican solo después de persistir el cambio confirmado, mediante mecanismo confiable (p. ej. outbox); consumidores deduplican y toleran entrega repetida o fuera de orden.

## 7. Datos y relaciones

Las entidades anteriores son conceptuales, no un mandato de crear tablas. Cada atributo físico deberá definirse en el diseño técnico posterior: tipo, nulabilidad, unicidad, tenant ownership, claves, índices, retención, auditoría y clasificación de datos. Relaciones cross-domain se expresan por referencias estables y contratos; evitar relaciones físicas acoplantes sin justificación y aprobación.

## 8. Contratos e integraciones

Contratos requeridos antes de implementación: comandos de creación/actualización/cancelación; consultas de lectura; eventos de hechos confirmados; errores tipados; idempotency key donde exista retry; versionado compatible; correlationId y tenant context. Integraciones externas pasan por Integrations y adaptadores del dominio. No se fijan endpoints ni payloads definitivos en esta versión.

## 9. Seguridad, permisos y auditoría

Permisos candidatos: PROCESS_INTELLIGENCE_VIEW, PROCESS_ANALYZE, RECOMMENDATION_APPROVE. Aplicar mínimo privilegio, autorización por recurso, validación server-side, protección de secretos, minimización de datos personales y segregación de funciones cuando exista aprobación. Auditoría registra actor, acción, objeto, tenant, resultado, motivo y correlationId; no almacenar secretos ni datos sensibles innecesarios.

## 10. Excepciones y recuperación

Definir explícitamente: conflicto de concurrencia; duplicación/reintento; dependencia no disponible; evento retrasado o fuera de orden; operación parcial; cancelación; reversa/compensación; tenant suspendido; actor sin permiso; dato maestro inconsistente. Cada excepción debe especificar si se reintenta, se compensa, se deriva a revisión humana o queda en cola de conciliación. No dejar estados ambiguos.

## 11. Reportes e indicadores

Indicadores específicos deberán tener fórmula, fuente owner, unidad, moneda, zona horaria, ventana temporal, reglas de inclusión/exclusión, latencia de actualización y tratamiento de datos faltantes. Reporting consume datos; no redefine su semántica.

## 12. Criterios de aceptación (UAT)

- UAT-PI-001: un actor autorizado ejecuta el flujo principal y el agregado queda persistido en el tenant correcto.
- UAT-PI-002: un actor sin permiso recibe denegación y no obtiene datos del recurso.
- UAT-PI-003: una referencia de otro tenant no permite lectura ni modificación.
- UAT-PI-004: repetir el mismo comando con la misma clave no duplica efectos.
- UAT-PI-005: una transición inválida es rechazada sin alterar el estado previo.
- UAT-PI-006: una falla de dependencia deja estado recuperable y trazable.
- UAT-PI-007: cada evento publicado corresponde a un cambio confirmado y conserva correlationId.
- UAT-PI-008: la auditoría permite reconstruir actor, acción, momento, objeto y resultado.
- UAT-PI-009: las proyecciones/reportes respetan permisos y tenant scope.
- UAT-PI-010: las operaciones compensatorias conservan el historial original.

## 13. Decisiones relacionadas y pendientes

**Decisiones aprobadas aplicables:** ADR-013, ADR-014.

**OPEN — completar antes del diseño técnico:** atributos y cardinalidades definitivas; matriz de roles/permisos; política de retención; límites de concurrencia; SLA; contratos API/eventos versionados; transacciones y compensaciones exactas; reglas de negocio de excepciones; KPI con fórmulas; requisitos legales/fiscales específicos cuando apliquen. Si una regla contradice una ADR aprobada, registrar ADR superseding; no resolver silenciosamente.

## 14. Trazabilidad

- Plan Maestro v1.0: catálogo de 20 dominios y plantilla de 18 secciones.
- Decision Register: `07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md`.
- AS-IS: `../05-ASIS/` y evidencia del repositorio fuente `fmonfasani/otrarondamas`.
- Procesos end-to-end: `../05-ASIS/END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md`.
- Invariantes transversales: `../05-ASIS/MASTER-BUSINESS-INVARIANTS-MATRIX.md`.
- Ownership: `../04-DATA-OWNERSHIP/ENTITY-OWNERSHIP-MATRIX.md`.
- Fuentes especializadas: ADR-013, ADR-014.

## 15. Gate de aprobación e implementación

Este documento permanece DRAFT hasta revisión funcional, reconciliación de ownership, cierre de decisiones OPEN y aprobación explícita. Antes de implementar se requiere SPEC técnica, impacto AS-IS, contratos, migración (si aplica), plan de compatibilidad/rollback, pruebas unitarias/integración/E2E, tenant isolation, observabilidad y autorización específica. La aprobación funcional no autoriza por sí sola implementación.
