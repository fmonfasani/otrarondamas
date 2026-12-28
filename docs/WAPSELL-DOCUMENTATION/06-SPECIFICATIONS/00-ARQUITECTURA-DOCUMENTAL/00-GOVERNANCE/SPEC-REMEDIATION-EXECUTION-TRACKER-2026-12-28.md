# Wapsell — Ejecución de remediación integral de SPEC

**Estado:** IN PROGRESS — baseline y control de ejecución establecidos; auditoría semántica y remediación por dominio pendientes.  
**Fecha de corte:** 2026-12-28  
**Repositorio:** `fmonfasani/otrarondamas`  
**Baseline actual de main (post PR #728):** `999c05ebf85f65129096743c8739bee048629e4f`  
**Rama de seguimiento:** `docs/spec-remediation-execution-2026-12-28`

## 1. Objetivo

Elevar el conjunto de especificaciones de Wapsell a un estándar SSD verificable, consistente con `.claude/skills/ssd-modulo/SKILL.md`, `.claude/skills/panel-layout/SKILL.md`, el mapa de dominios, la matriz de dependencias, el registro de decisiones y la implementación real.

La remediación es documental. No autoriza cambios de código, schema Prisma, base de datos, migraciones, contratos productivos, secretos, configuración operativa ni despliegues.

## 2. Estado inicial verificado

### 2.1 Pull requests y baseline

| Elemento | Estado verificado | Tratamiento |
|---|---|---|
| PR #724 — auditoría SSD + Panel Layout | MERGED en `main`, merge commit `bbda7b992e1ebf6bb9f3b764bdf4b69c9f946597` | La auditoría inicial queda incorporada; no duplicar el informe |
| PR #728 — SSD-IAM-002 v0.2 | OPEN, mergeable=true, head `163c487381349ec1b5efbf9b09c3fb5c02a83b06` | CI completo SUCCESS; conservar abierta hasta revisión/decisión de merge |
| Main (actual) | `999c05ebf85f65129096743c8739bee048629e4f` | Baseline para nuevos cambios documentales; la auditoría P0 inicial se ejecutó sobre `529a2ce` y se conserva como fotografía histórica |
| Skills | `ssd-modulo` y `panel-layout` presentes en main | Normas obligatorias de referencia |

CI de PR #728, última consulta de esta ejecución:
- Jest Tests: SUCCESS.
- B3 Tenant Isolation Candidate: SUCCESS.
- Lint and Type Check (PR): SUCCESS.
- B4 Verification Infrastructure: SUCCESS.
- Los cuatro workflows de PR #728 terminaron SUCCESS: Jest, B3, Lint/Type Check y B4.
- PR #728 continúa OPEN; no se hizo merge.
- No hay evidencia de merge de PR #728 ni de revisión independiente aprobatoria.

### 2.2 Inventario de DOMAIN-SPECS

El inventario actual de `DRAFTS/DOMAIN-SPECS/` contiene 41 archivos Markdown: 21 SPEC del paquete principal y 20 documentos complementarios/especializados. La auditoría estructural incorporada por PR #724 detectó 37 documentos con los 40 encabezados SSD y cuatro documentos parciales. Este indicador mide estructura, no calidad semántica.

#### Paquete principal (21)

| Documento | Prioridad inicial | Estado estructural previo | Estado de auditoría semántica |
|---|---:|---|---|
| SPEC-IAM-001_Identity_Access_v0.1.md | P0 | 40 secciones | NOT AUDITED |
| SPEC-TEN-001_Business_Tenancy_v0.1.md | P0 | 40 secciones | NOT AUDITED |
| SPEC-ORG-001_Organization_v0.1.md | P0 | 40 secciones | NOT AUDITED |
| SPEC-CAT-001_Catalog_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-CUS-001_Customers_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-INV-001_Inventory_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-PROC-001_Procurement_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-CHK-001_Cart_Checkout_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-ORD-001_Orders_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-SAL-001_Sales_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-PAY-001_Payments_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-CASH-001_Cash_Management_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-MSG-001_Messaging_v0.1.md | P2 | 40 secciones | NOT AUDITED |
| SPEC-FUL-001_Fulfillment_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-ACC-001_Accounting_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-RPT-001_Reporting_Analytics_v0.1.md | P2 | 40 secciones | NOT AUDITED |
| SPEC-BPM-001_Workflow_BPM_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-PI-001_Process_Intelligence_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-INT-001_Integrations_v0.1.md | P1 | 40 secciones | NOT AUDITED |
| SPEC-PLT-001_Platform_Administration_v0.1.md | P2 | 40 secciones | NOT AUDITED |
| SPEC-BIL-001_Billing_Fiscal_Documents_v0.1.md | P1 | 40 secciones | NOT AUDITED |

#### Complementarias y especializadas (20)

| Documento | Prioridad inicial | Estado estructural previo | Tratamiento |
|---|---:|---|---|
| SSD-ATR-001_Atribucion_v0.1.md | P2 | 40 secciones | Auditar ownership y relación con dominios |
| SSD-BST-001_Impulsa_v0.1.md | P2 | 40 secciones | Auditar alcance y dependencias |
| SSD-CAT-ALTA-001_Alta_Rapida_Productos_v0.1.md | P2 | 40 secciones | Complementaria de Catalog; no duplicar SPEC owner |
| SSD-COL-001_Colaboraciones_v0.1.md | P2 | 40 secciones | Resolver relación con Organization |
| SSD-CRE-001_Creadores_v0.1.md | P2 | 40 secciones | Auditar ownership y contratos |
| SSD-EXP-RED-001_Descubrimiento_Red_v0.1.md | P2 | 40 secciones | Auditar relación con Red/marketplace |
| SSD-INV-QR-001_Identificacion_QR_Inventario_v0.1.md | P2 | 40 secciones | Complementaria de Inventory |
| SSD-JOB-001_Trabajo_v0.1.md | P2 | 40 secciones | Auditar relación con colaboradores |
| SSD-OFF-LOY-RED-001_Cupones_y_Premios_v0.1.md | P2 | 40 secciones | Auditar relación con promociones y ventas |
| SSD-PRF-001_Perfiles_Red_v0.1.md | P2 | 40 secciones | Auditar relación con identidad y Red |
| SSD-PROC-DOC-001_Carga_Desde_Documentos_v0.1.md | P2 | 40 secciones | Complementaria de Procurement/Integrations |
| SSD-RED-000_Arquitectura_Red_v0.1.md | P1 | 40 secciones | Arquitectura transversal; BR puede ser N/A |
| SSD-REP-001_Reputacion_v0.1.md | P2 | 40 secciones | Auditar relación con Customers/Red |
| SSD-SCM-001_Comisiones_Vendedores_v0.1.md | P2 | 40 secciones | Auditar relación con Sales/Organization |
| SSD-SOC-001_Social_v0.1.md | P2 | 40 secciones | Auditar relación con Messaging/Red |
| SSD-STL-001_Liquidaciones_Red_v0.1.md | P2 | 40 secciones | Auditar relación con Accounting/Payments |
| SSD-IAM-002_Identidad_Unica_v0.1.md | P0 | 16 secciones | Remediación v0.2 en PR #728 |
| SSD-IAM-003_Separacion_por_App_v0.1.md | P0 | 7 secciones | Complemento de IAM; conservar decisiones y evaluar expansión |
| SSD-ORD-SAL-ADENDA-RED-001_Captura_y_eventos_v0.1.md | P1 | 10 secciones | Adenda; evaluar integración con PI y SPEC owner |
| WAP-INV-CV-001_Smart_Inventory_Vision_v0.1.md | P2 | 18 secciones | Documento de visión; no forzar como módulo autónomo |

**Nota de clasificación:** los 37 documentos con 40 encabezados no están certificados semánticamente. Los cuatro parciales no deben ampliarse automáticamente: primero se confirma si son SPEC autónomas, adendas, decisiones o documentos de visión.

## 3. Conflictos y controles de arquitectura que deben preservarse

1. Un único dominio owner por entidad, agregado, proceso y contrato.
2. Separar Identity & Access, Business & Tenancy y Organization; resolver Membership sin duplicar autoridad.
3. Separar Catalog, Inventory y Procurement; producto, oferta, compra, recepción y existencia son conceptos distintos.
4. Separar Orders, Sales, Payments, Cash Management y Billing; no crear un estado transaccional global.
5. Mantener separación de aplicaciones Wapsell Clientes y Wapsell Negocios según decisiones aprobadas.
6. No vincular identidades únicamente por coincidencia de email cuando la decisión vigente exige prueba de control/confirmación.
7. La presencia de eventos, Outbox, tablas, endpoints o campos en un diseño no demuestra implementación.
8. Process Intelligence consume eventos y analiza procesos; no se apropia de transacciones ni del ownership operativo.
9. No introducir persistencia, tablas, columnas, migraciones o cambios de contrato sin autorización específica.
10. Las diferencias entre Plan Maestro, mapa de dominios, roadmap, SPEC y código se registran como conflictos; no se corrigen por inferencia.

## 4. Fases de ejecución y criterios de salida

| Fase | Trabajo | Entregable | Estado |
|---|---|---|---|
| 0 | Baseline, gobierno, PRs y restricciones | Este tracker y baseline verificable | IN PROGRESS |
| 1 | Auditoría semántica y clasificación de los 41 documentos | Matriz sección × SPEC con PASS/PARTIAL/FAIL/N/A y evidencia | IN PROGRESS (P0 inicial auditado) |
| 2 | Remediación de documentos transversales IAM/TEN/ORG y decisiones relacionadas | SPEC reconciliadas y decisiones abiertas registradas | IN PROGRESS (PR #732) |
| 3 | Remediación de dominios operativos por dependencias | SPEC revisadas una por una | IN PROGRESS — CAT/INV/PROC auditadas inicialmente; PR #733 cubre parte de PROC y sigue abierta |
| 4 | Remediación de capacidades transversales y complementarias | PI, BPM, Integrations, Reporting, Red y adendas alineadas | PENDING |
| 5 | Auditoría de vistas Panel Layout | Inventario de pantallas reales, checklist por ruta y evidencia visual | PENDING |
| 6 | Validación Mermaid, BPMN, ERD, contratos y trazabilidad | Reporte de validación automatizada y manual | PENDING |
| 7 | Consolidación | Índice, matriz global, PRs y cierre por evidencia | PENDING |

### Orden por dependencias

1. IAM → TEN → ORG.
2. CAT → INV → PROC.
3. CUS → MSG → CHK → ORD.
4. PAY → SAL → CASH → BIL → ACC.
5. FUL como dominio coordinado con ORD, INV y SAL.
6. BPM → PI → RPT.
7. INT y PLT como capacidades habilitantes/transversales, ubicadas según dependencias reales.
8. Especificaciones complementarias y especializadas después de confirmar su dominio owner.

Este orden es una propuesta de ejecución. El mapa y la matriz de dependencias existentes prevalecen hasta que un conflicto se resuelva formalmente.

## 5. Método de auditoría por SPEC

Cada documento se revisa con evidencia de un baseline identificado:

- **Identificación/gobierno:** versión, estado, owner, fuentes y decisiones.
- **Negocio:** objetivos, alcance, actores, procesos, reglas, excepciones y casos de uso.
- **AS-IS:** código, Prisma, migraciones, rutas, servicios, DTOs y tests; cada afirmación con ruta y línea.
- **TO-BE:** separado de AS-IS, con propuestas explícitas y decisiones pendientes.
- **DDD:** bounded context, ownership, agregados, invariantes y dependencias.
- **Datos:** ERD y diccionario reconciliados con Prisma; propuesto vs existente.
- **API/eventos:** contratos, errores, autorización, idempotencia, concurrencia y versionado.
- **BPMN/Mermaid:** sintaxis, IDs, referencias, DI y coherencia con el texto.
- **Frontend:** inventario de vistas reales; navegación, permisos, componentes, campos, acciones, validaciones, estados, responsive, accesibilidad, APIs y aceptación.
- **PI/Data Mining:** event log, case ID, correlación, timestamps, calidad, retención, aislamiento, Process Discovery, conformance, performance y gobierno.
- **QA/UAT:** pruebas existentes y pendientes, criterios verificables y trazabilidad.

Clasificación por sección:
- PASS: evidencia suficiente y coherencia.
- PARTIAL: existe contenido, pero falta evidencia o profundidad.
- FAIL: contradicción, ausencia crítica o afirmación incorrecta.
- N/A: no aplica, con justificación.
- NOT VERIFIED: no se encontró evidencia suficiente; no equivale a PASS.

## 6. Auditoría Panel Layout

El inventario debe partir de rutas visuales reales, excluyendo resource routes, endpoints y descargas. Para cada pantalla aplicable:

- Header global y sidebar.
- Encabezado de módulo y tabs.
- KPIs, sub-tabs, filtros y espacio de trabajo.
- Componentes compartidos y tokens.
- Grilla y medidas.
- Estados loading/empty/error/success.
- Responsive 1280/1024/390 px.
- Accesibilidad, foco, contraste y semántica.
- Capturas o evidencia reproducible.

El skill `panel-layout` es la norma de diseño; una diferencia en el código se registra como hallazgo y no se normaliza silenciosamente dentro de la SPEC.

## 7. Automatización de validaciones

Se evaluará agregar validadores documentales para:
- Inventario y encabezados SSD.
- IDs de reglas, decisiones y vistas duplicados.
- Referencias rotas a archivos BPMN, rutas, endpoints y diagramas.
- Bloques Mermaid y XML BPMN.
- Reglas sin escenarios o criterios de aceptación.
- Trazabilidad requisitos → proceso → regla → vista → contrato → test.
- Detección de claims de implementación sin evidencia.

Los validadores automáticos producen hallazgos; no certifican semántica, arquitectura, seguridad ni UX.

## 8. Definition of Done global

La actualización integral solo se declarará completa cuando:
- Los 41 documentos estén clasificados como SPEC, adenda, visión, decisión u obsoleto.
- Toda SPEC aplicable tenga auditoría semántica y evidencia AS-IS.
- Las propuestas TO-BE estén separadas de lo implementado.
- Los ownership y dependencias estén resueltos o registrados como OPEN.
- Los modelos de datos y contratos sean coherentes con sus owners.
- Las vistas aplicables tengan especificación completa y auditoría visual.
- Mermaid y BPMN hayan sido validados con herramientas.
- PI y Data Mining respeten gobierno, correlación y tenancy.
- La matriz de trazabilidad tenga cobertura verificable.
- Los cambios documentales estén revisados y CI tenga resultado explícito.
- No queden conflictos críticos ocultos ni decisiones pendientes presentadas como aprobadas.

## 9. Registro de ejecución

| Fecha | Actividad | Evidencia | Resultado |
|---|---|---|---|
| 2026-12-28 | Verificación de PR #724 | GitHub PR #724 | MERGED; auditoría inicial en main |
| 2026-12-28 | Verificación de PR #728 | GitHub PR #728, merge commit `999c05eb` | MERGED; SSD-IAM-002 v0.2 incorporada en main |
| 2026-12-28 | Lectura de skills | `.claude/skills/ssd-modulo/SKILL.md`, `.claude/skills/panel-layout/SKILL.md` | Normas revisadas |
| 2026-12-28 | Verificación de inventario | GitHub contents API para DOMAIN-SPECS | 41 archivos Markdown listados |
| 2026-12-28 | Revisión de fuentes rectoras | SOURCE-REGISTER, DOMAIN-MAP, DOMAIN-DEPENDENCIES, templates README | Conflictos y dependencias preservados |
| 2026-12-28 | Actualización de baseline tras merge #728 | main `999c05eb` | Tracker actualizado; auditoría inicial `529a2ce` retenida como baseline histórico |
| 2026-12-28 | Auditoría semántica P0 IAM/TEN/ORG | `05-ASIS/P0-TRANSVERSAL-INITIAL-AUDIT-2026-12-28.md`; PR #732 | Hallazgos principales registrados; remediación documental en revisión |
| 2026-12-28 | Auditoría semántica P1 CAT/INV/PROC | `05-ASIS/P1-CAT-INV-PROC-INITIAL-AUDIT-2026-12-28.md`; PR #733/#734 | Hallazgos principales registrados; PR #733 corrige estados de Compras; PR #734 atiende UI Stock; remediación CAT/INV y validación completa PROC pendientes |
| 2026-12-28 | Auditoría semántica inicial P0 | IAM-001, TEN-001, ORG-001, IAM-003; código, Prisma y rutas | Hallazgos registrados en `05-ASIS/P0-TRANSVERSAL-INITIAL-AUDIT-2026-12-28.md`; remediación documental en PR #732 |
| 2026-12-28 | Remediación documental P0 | IAM-001 v0.4, TEN-001 v0.3, ORG-001 v0.3 | PR #732 abierta, mergeable=true; checks CI pendientes al corte |
| 2026-12-28 | CI IAM-002 v0.2 | PR #728 | Jest, B3, Lint/Type Check y B4 SUCCESS; PR abierta, no mergeada |

## 10. Próximas acciones

1. Completar el estado de CI de PR #728; no hacer merge sin autorización.
2. Consolidar los hallazgos P0/P1 en la matriz semántica de las 41 SPEC con evidencia por sección.
3. Validar CI y revisar PR #732 (IAM/TEN/ORG) y PR #733 (Compras) sin merge automático.
4. Actualizar CAT-001 e INV-001; revisar PROC-001 más allá de §25/§37.3.
5. Continuar por grupos de dependencias, una SPEC por vez.
6. Ejecutar auditoría de vistas y validadores de diagramas en paralelo cuando no interfieran con la reconciliación documental.

**Cierre actual:** fase 0 iniciada y baseline registrado. La auditoría semántica global todavía no está completada; no se declara ninguna SPEC certificada por este tracker.
