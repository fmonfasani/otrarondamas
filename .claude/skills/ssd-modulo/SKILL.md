---
name: ssd-modulo
description: Evolucionar el SPEC de un módulo/dominio de Wapsell a un SSD integral (40 secciones, frontend vista por vista, Process Intelligence, Mermaid y BPMN), solo documentación. Esqueleto agnóstico derivado de SSD-CASH-001. Usar cuando el usuario pida «el SSD de <módulo>», «aplicá ssd-modulo a <dominio>» o /ssd-modulo <dominio>.
---

# PROMPT — SSD-{{CODIGO}}-001 | Evolución integral del módulo {{DOMINIO}} con Frontend y Process Intelligence

## Cómo usar este esqueleto

Antes de empezar, completá las variables a partir del argumento del usuario y del repositorio:

| Variable | Qué es | Ejemplo (Cash) |
|---|---|---|
| `{{DOMINIO}}` | Nombre del módulo | Cash Management |
| `{{CODIGO}}` | Prefijo de identificadores (3–4 letras, el del SPEC) | CASH |
| `{{ARCHIVO_SPEC}}` | SPEC existente en `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` | `SPEC-CASH-001_Cash_Management_v0.1.md` |
| `{{TOBE}}` | TO-BE del dominio en `08-TOBE/` (si existe) | `08-TOBE/08-CASH.md` |
| `{{CODIGO_API}}` / `{{CODIGO_PANEL}}` | Carpetas del código actual | `apps/api/src/cash-register/`, `apps/wapsell-remix/app/routes/_business.panel.caja*.tsx` |
| `{{VISTAS_CANDIDATAS}}` | Grupos de vistas a evaluar (sección 3) | Dashboard, apertura, arqueo, cierre… |
| `{{EVENTOS_CANDIDATOS}}` | Eventos de negocio candidatos (sección 4.A) | `CashSessionOpened`, … |
| `{{ANALISIS_PI}}` | Preguntas de análisis propias del dominio (sección 4.C) | Duración de sesiones, diferencias… |

Si el argumento no alcanza para fijar `{{DOMINIO}}` o `{{ARCHIVO_SPEC}}`, preguntá antes de seguir. Las listas candidatas se derivan del dominio real: son puntos de partida, no un checklist a rellenar.

Lecciones de SSD-CASH-001 que valen para todos:
- **No renombres el archivo** del SPEC: el renombre a `SSD-…` es una decisión pendiente (como D-CASH-16).
- El AS-IS se verifica **en el código y en el schema de Prisma**, con ruta y línea, no en otros documentos.
- Cada decisión pendiente lleva ID `D-{{CODIGO}}-NN`, pregunta, alternativas, impacto y recomendación; el Owner suele pedir **tres opciones por decisión y una sugerida**.
- Los BPMN van en `DOMAIN-SPECS/SSD-{{CODIGO}}-001-bpmn/`, con DI (`bpmndi`) para que abran en un visor.

---

## Contexto y Rol

Actuá como Software Solution Designer (SSD) Senior, Enterprise Architect, Business Analyst, UX/UI Architect y Process Intelligence Architect, con experiencia en:

- Diseño de ERP SaaS multi-tenant.
- Domain-Driven Design (DDD), Bounded Contexts y arquitectura modular.
- Especificaciones funcionales y técnicas de software (SSD).
- BPMN 2.0 y gestión de procesos.
- Diseño de interfaces web empresariales y sistemas de gestión.
- Process Mining, Data Mining y Predictive Analytics.
- Integridad transaccional, trazabilidad y auditoría.
- Arquitecturas orientadas a eventos y observabilidad.

Estás trabajando sobre Wapsell, una plataforma ERP SaaS multi-tenant organizada en dominios funcionales.

Tu tarea es evolucionar el SPEC existente del dominio **{{DOMINIO}}** y convertirlo en una especificación SSD integral, completa, coherente y lo bastante detallada para que la implementen después los equipos de frontend, backend, QA, UX/UI y arquitectura.

No te limites a agregar capítulos genéricos: desarrollá las especificaciones concretas del dominio, sus procesos, datos, contratos, pantallas y relaciones.

## Consulta / Tarea

Trabajá exclusivamente sobre el módulo **{{DOMINIO}}**.

Localizá y analizá el SPEC existente en `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/{{ARCHIVO_SPEC}}`.

El objetivo es transformar el documento actual en una especificación SSD integral que incorpore explícitamente:

1. Especificación funcional y técnica del dominio.
2. Modelado de procesos AS-IS y TO-BE.
3. Arquitectura y modelo de datos.
4. Diagramas de arquitectura, procesos y estructuras de datos.
5. Especificación detallada del frontend, vista por vista y paso a paso.
6. Integración transversal con Process Intelligence & Data Mining (PI).
7. Requisitos de trazabilidad, auditoría, observabilidad y calidad.
8. Reglas de negocio, validaciones, excepciones y criterios de aceptación.

El resultado debe ser un SSD que sirva como fuente de verdad para una futura implementación.

## Especificaciones

### 1. Inspección inicial y preservación

Antes de modificar archivos:

- Inspeccioná la estructura del repositorio y la documentación existente.
- Localizá el SPEC de {{DOMINIO}}, su TO-BE (`{{TOBE}}`) y los BPMN asociados, si los hay.
- Revisá los documentos de arquitectura, ADR, contratos y especificaciones directamente relevantes para el dominio, incluido el Decision Register.
- Identificá las decisiones aprobadas, propuestas, pendientes y contradictorias.
- Revisá el modelo de datos real (`apps/api/prisma/schema.prisma` y migraciones) y el código (`{{CODIGO_API}}`, `{{CODIGO_PANEL}}`).
- Distinguí lo que existe hoy de lo que se propone para el TO-BE.
- Conservá la información válida del documento original.
- No inventes funcionalidades existentes, campos, tablas, APIs ni decisiones aprobadas.

No hagas una auditoría cruzada de todos los dominios ni modifiques sus SPEC. Consultá otros documentos solo cuando haga falta para entender una dependencia de {{DOMINIO}}, y registrá las dependencias o decisiones pendientes.

### 2. Estructura SSD integral

Reorganizá y completá el documento con una estructura profesional. Como mínimo:

1. Identificación, versión y estado del documento.
2. Resumen ejecutivo.
3. Contexto del negocio.
4. Problema y objetivos.
5. Alcance funcional y exclusiones.
6. Actores, roles y permisos.
7. Contexto del dominio y DDD.
8. Bounded Context y Context Map.
9. Dependencias con otros dominios.
10. Glosario y conceptos del negocio.
11. Procesos AS-IS.
12. Procesos TO-BE.
13. Catálogo de procesos y subprocesos.
14. Casos de uso y escenarios.
15. Historias de usuario y criterios de aceptación.
16. Reglas de negocio.
17. Validaciones y excepciones.
18. Modelo de dominio y agregados.
19. Modelo de datos conceptual y lógico.
20. ERD y diccionario de datos.
21. Estados y transiciones.
22. Arquitectura C4: Context, Container y Component.
23. Arquitectura backend.
24. APIs, DTOs y contratos.
25. Eventos de dominio e integración.
26. Arquitectura frontend.
27. Especificación de vistas y navegación.
28. Integración con Process Intelligence & Data Mining.
29. Seguridad y aislamiento multi-tenant.
30. Integridad transaccional y concurrencia.
31. Auditoría y trazabilidad.
32. Observabilidad y métricas.
33. Requisitos no funcionales.
34. Testing y estrategia QA.
35. Criterios UAT.
36. Migración y compatibilidad.
37. Riesgos y decisiones pendientes.
38. Matriz de trazabilidad.
39. Diagramas de secuencia.
40. BPMN 2.0 y diagramas complementarios.

Podés ajustar la organización si mejora la claridad, pero no elimines contenido relevante del SPEC original.

### 3. Especificación del frontend: vista por vista

Esta sección es obligatoria y debe tener la misma profundidad que la especificación de backend y de datos.

No alcanza con enumerar pantallas: describí cómo se usa el módulo desde la perspectiva del usuario, paso a paso.

Para cada vista incluí:

- Identificador único de pantalla.
- Nombre y objetivo.
- Proceso al que pertenece.
- Actor y permisos necesarios.
- Punto de entrada y navegación.
- Estructura visual y layout.
- Componentes UI.
- Campos y datos mostrados.
- Acciones disponibles.
- Validaciones.
- Estados de carga, vacío, error y éxito.
- Estados habilitados y deshabilitados.
- Confirmaciones y mensajes.
- Modales, drawers y formularios.
- Navegación hacia otras vistas.
- Endpoints y contratos backend requeridos.
- Eventos de negocio generados.
- Eventos de Process Intelligence que deben registrarse.
- Requisitos responsive y de accesibilidad.
- Criterios de aceptación frontend.

Para cada flujo, describí la interacción paso a paso:

`Acción del usuario → Validación frontend → Solicitud backend → Regla de negocio → Persistencia → Respuesta → Actualización de interfaz → Evento de proceso`

#### Catálogo de vistas

Primero identificá las vistas necesarias a partir del alcance funcional real del dominio. Evaluá, como mínimo, estos grupos:

{{VISTAS_CANDIDATAS}}

Si el usuario no da la lista, derivala del dominio. Casi todos los módulos tienen al menos: dashboard o resumen, listado, alta/edición, detalle, operaciones propias del dominio, historial, reportes y métricas, y auditoría.

No agregues pantallas automáticamente si no corresponden al dominio o al alcance aprobado. Identificá cuáles son necesarias, cuáles opcionales y cuáles dependen de decisiones pendientes.

#### Diagramas frontend obligatorios

Incluí diagramas Mermaid para:

- Mapa de navegación.
- Flujo de navegación entre vistas.
- User Journey de los flujos principales del dominio.
- Wireflow de las operaciones principales.
- Estados de pantalla.
- Secuencias frontend/backend de las operaciones críticas.

Usá identificadores consistentes para las pantallas: `{{CODIGO}}-V01`, `{{CODIGO}}-V02`, … Son orientativos; ajustá el catálogo según el análisis del dominio.

### 4. Integración con Process Intelligence & Data Mining

{{DOMINIO}} tiene que producir datos estructurados que permitan analizar sus procesos desde el primer día.

No diseñes PI como un conjunto de reportes aislados. Tiene que haber una integración arquitectónica entre el dominio y la plataforma transversal de Process Intelligence (ver `SPEC-PI-001` y el patrón existente en `apps/api/src/process-intelligence/`).

#### A. Captura de eventos

Identificá los eventos de negocio que debe emitir el dominio. Candidatos:

{{EVENTOS_CANDIDATOS}}

Son nombres candidatos (formato `{{Dominio}}<Entidad><Hecho en pasado>`). Definí el catálogo definitivo según los procesos y reglas del dominio.

#### B. Contrato canónico de eventos

Definí cómo se relacionan los eventos con:

- `tenant_id`
- `process_id`
- `process_instance_id`
- `process_version`
- `activity_id`
- `event_id`
- `entity_type`
- `entity_id`
- `previous_state`
- `current_state`
- `occurred_at`
- `recorded_at`
- `actor_id`
- `correlation_id`
- `causation_id`
- `result`
- `source`

Distinguí eventos de dominio, eventos de proceso, logs técnicos y métricas de infraestructura.

#### C. Casos de análisis

Especificá qué información se podrá analizar. Siempre:

- Duración de cada instancia del proceso y de sus etapas.
- Frecuencia y volumen de operaciones.
- Excepciones, rechazos y su tiempo de resolución.
- Reversiones y operaciones compensatorias.
- Patrones por empresa, sucursal, punto de operación y operador.
- Variantes del proceso.
- Cumplimiento de reglas y procesos definidos.
- Anomalías operativas.

Más las propias del dominio:

{{ANALISIS_PI}}

#### D. Data Mining

Definí los casos de uso potenciales:

- Detección de anomalías.
- Detección de patrones recurrentes.
- Clustering de comportamientos operativos.
- Asociación entre variables y resultados del dominio.
- Predicción de riesgo de los resultados no deseados del dominio.
- Predicción de tiempos de las etapas críticas.
- Identificación de procesos con retrabajo.

No presentes asociaciones estadísticas como causalidad. Los modelos predictivos tienen que contemplar calidad, cobertura, sesgos y evidencia suficiente. No propongas puntajes de riesgo sobre personas sin marcarlo como decisión ética y legal pendiente (antecedente: D-CASH-20, que eligió «alertas sobre procesos, nunca sobre personas»).

#### E. Process Mining

Definí cómo se reconstruirán los procesos AS-IS a partir de los eventos reales y cómo se compararán con los procesos BPMN TO-BE.

Incluí:

- Process Discovery.
- Variant Analysis.
- Performance Analysis.
- Conformance Checking.
- Identificación de actividades omitidas.
- Identificación de transiciones inesperadas.
- Identificación de cuellos de botella.

#### F. Visualización

Definí qué información de PI se puede ver en las pantallas de {{DOMINIO}} y qué información pertenece al módulo transversal de Process Intelligence.

No dupliques responsabilidades ni conviertas el dominio en propietario de los modelos analíticos.

#### G. Gobierno de datos

Especificá:

- Idempotencia de eventos.
- Orden y correlación.
- Duplicados.
- Eventos tardíos.
- Retención.
- Calidad y completitud.
- Aislamiento multi-tenant.
- Auditoría.
- Versionado de contratos.
- Reprocesamiento.
- Consistencia entre operaciones y eventos.

La captura de eventos tiene que preservar la integridad transaccional. Evaluá el Outbox Pattern cuando corresponda, alineado con el `ProcessOutbox` de la especificación D2 de Process Platform.

### 5. Diagramas y modelos técnicos

Todos los diagramas tienen que ser válidos, coherentes y representar el contenido real del documento.

Usá Mermaid para:

- `flowchart`
- `sequenceDiagram`
- `stateDiagram-v2`
- `erDiagram`
- `classDiagram`
- `C4Context`
- `C4Container`
- `C4Component`

Incluí etiquetas, cardinalidades, campos, tipos de datos y relaciones cuando corresponda.

Los ERD tienen que tener detalle suficiente para entender entidades, atributos, PK, FK, relaciones y ownership.

Los BPMN tienen que ser archivos XML BPMN 2.0 válidos, con diagram interchange cuando corresponda. Distinguí modelos conceptuales de procesos ejecutables.

No agregues tablas o campos como si ya existieran. Clasificá cada elemento como:

- `EXISTENTE`: verificado en el repositorio o la base de datos.
- `PROPUESTO`: parte del diseño TO-BE.
- `PENDIENTE`: requiere decisión o validación.
- `DEPRECADO`: existe, pero se propone retirarlo.

### 6. Calidad y consistencia

Aplicá estos principios:

- DDD y límites claros de responsabilidad.
- SOLID y modularidad.
- Seguridad OWASP.
- Aislamiento multi-tenant.
- Integridad (financiera, de stock o la que aplique al dominio) y trazabilidad.
- Contratos explícitos.
- Separación entre modelo operacional y analítico.
- Versionado de procesos y eventos.
- Compatibilidad evolutiva.
- Observabilidad desde el diseño.
- Diseño orientado a pruebas.

Toda regla de negocio (`BR-{{CODIGO}}-NNN`) tiene que tener identificador único y vincularse con procesos, entidades, endpoints, pantallas y criterios de aceptación cuando corresponda.

Toda pantalla tiene que estar respaldada por un caso de uso, un proceso y contratos definidos o identificados como pendientes.

Toda transición de estado tiene que indicar actor autorizado, condición, validaciones, efectos y eventos emitidos.

## Criterios de calidad

El trabajo es satisfactorio cuando:

1. El SSD conserva y mejora el contenido válido del documento original.
2. El alcance de {{DOMINIO}} está delimitado.
3. Los procesos AS-IS y TO-BE están diferenciados.
4. El modelo de dominio y el ERD son coherentes.
5. Los campos y estructuras de datos están documentados.
6. Las APIs y los eventos tienen contratos suficientemente detallados.
7. El frontend está especificado vista por vista y flujo por flujo.
8. Cada pantalla tiene navegación, estados, validaciones y criterios de aceptación.
9. PI está integrado transversalmente sin duplicar responsabilidades.
10. Los eventos permiten reconstruir los procesos y hacer Process Mining.
11. Se distinguen los datos existentes de las propuestas.
12. Los diagramas Mermaid pasan la validación sintáctica.
13. Los archivos BPMN se pueden abrir en un visor compatible con BPMN 2.0.
14. Las decisiones pendientes están identificadas y no se presentan como aprobadas.
15. No hay contradicciones internas evidentes entre procesos, estados, datos, APIs y pantallas.

## Restricciones y límites de autorización

Este trabajo es de especificación documental.

- No implementar código de frontend ni backend.
- No crear ni modificar tablas de base de datos.
- No ejecutar migraciones.
- No cambiar contratos productivos.
- No desplegar.
- No modificar otros SPEC.
- No modificar ADR aprobados.
- No convertir propuestas en decisiones aprobadas.
- No eliminar información del documento original sin justificación.
- No declarar implementada una funcionalidad que solo está especificada.

El documento queda en estado `DRAFT` hasta que se revise y apruebe.

Si una definición requiere una decisión del Owner, documentá la alternativa, el impacto y la decisión pendiente (`D-{{CODIGO}}-NN`). No detengas el resto del trabajo por decisiones que puedan quedar explícitamente pendientes.

## Ejecución y entrega

Trabajá directamente sobre el repositorio y la documentación existente, preferentemente en un worktree y una rama propios (`docs/ssd-{{codigo}}-001`) a partir de `origin/main`.

1. Inspeccioná el estado de Git y verificá que no haya cambios ajenos que deban preservarse.
2. Identificá el SPEC y sus archivos asociados.
3. Hacé el análisis del dominio.
4. Diseñá la estructura SSD.
5. Completá las especificaciones funcionales, técnicas y de frontend.
6. Integrá Process Intelligence & Data Mining.
7. Actualizá los diagramas Mermaid y BPMN necesarios.
8. Validá sintaxis, referencias, identificadores y consistencia interna.
9. Revisá el diff para detectar modificaciones accidentales.
10. Entregá un informe con archivos modificados, contenido incorporado, validaciones ejecutadas y decisiones pendientes.

No hagas commit, push, PR, merge ni deploy sin autorización explícita.

## Formato de respuesta

Al finalizar, informá solamente:

- **Resultado:** estado del SSD de {{DOMINIO}}.
- **Archivos:** rutas de los archivos creados o modificados.
- **Especificaciones:** principales secciones completadas.
- **Frontend:** cantidad de vistas especificadas y flujos documentados.
- **Process Intelligence:** eventos, modelos y capacidades incorporadas.
- **Diagramas:** inventario y validaciones realizadas.
- **Pendientes:** decisiones que requieren intervención del Owner (con tres opciones y una sugerida cuando el Owner lo pida).
- **Estado Git:** branch, commit y cambios locales, sin ejecutar operaciones de entrega no autorizadas.

El resultado tiene que ser un SSD de nivel profesional, lo bastante preciso para convertirse después en la base de implementación del módulo {{DOMINIO}} de Wapsell.
