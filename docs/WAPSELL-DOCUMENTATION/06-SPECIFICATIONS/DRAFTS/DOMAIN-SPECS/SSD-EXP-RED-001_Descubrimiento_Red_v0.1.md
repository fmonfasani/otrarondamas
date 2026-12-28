# SSD-EXP-RED-001 — Descubrimiento de la Red: encontrar personas, creadores y publicaciones

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-EXP-RED-001 (la «adenda EXP» del plan maestro, escrita como SSD completo) |
| Versión | 0.2 (decisiones aprobadas) — sucede a 0.1 |
| Estado | **DRAFT**. Decisiones D-EXP-01..06 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Hereda D-RED-01, 04 y 05 |
| Fecha | 2026-12-21 |
| Módulo | Extensión de `explorer/` (EXISTENTE) para la Red |
| Se usa en | **App Cliente** (búsqueda de la Red). El panel ya tiene su búsqueda de creadores (SSD-CRE-001) y no cambia |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CRE-001, SSD-SOC-001 |
| Depende de | SSD-PRF-001 (perfil público), SSD-CRE-001 (vidriera), SSD-SOC-001 (publicaciones), Explorar EXISTENTE |
| Bloquea | Nada |
| AS-IS verificado | `origin/main` `a4a2ebd`, 2026-12-21 |
| BPMN | [`SSD-EXP-RED-001-bpmn/`](SSD-EXP-RED-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-21 | Primera versión, con las 40 secciones. **Hallazgo:** Explorar existe y funciona, pero **no tiene SPEC propio**, así que esta «adenda» no tiene a qué agregarse. Se escribe como SSD completo: describe Explorar AS-IS solo como base y propone como TO-BE la búsqueda de personas, creadores y publicaciones |
| 0.2 | 2026-12-28 | El Owner aprueba D-EXP con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC): 01 B, 02 A, 03 B, 04 A, 05 A, 06 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Permite que una persona **encuentre a otras personas, creadores y publicaciones** de la Red desde la App, con la misma búsqueda tolerante que ya usa Explorar para productos («koka» = «coca»).

Analogía: Explorar hoy es la guía de comercios del barrio. Esta adenda le suma la guía de vecinos que eligieron aparecer.

Lo que existe: Explorar (`/explorar`, `/explorar/buscar`, `/explorar/sugerencias`), público, con búsqueda que perdona acentos, sonidos y errores (`explorer-search.ts`); y la búsqueda de creadores **para comercios**, en el panel (`/red/creadores`, con `CREATORS_VIEW`). **No hay forma de que una persona busque a otra persona ni a un creador.** Todo eso es TO-BE.

La regla principal: **solo aparece quien eligió ser público** (perfil PUBLICO y ACTIVO, D-RED-04). Un perfil privado no existe para la búsqueda.

## 3. Contexto del negocio

El plan maestro ubica esta adenda en la Etapa 3, junto a Social: sin búsqueda, el efecto de red depende de que alguien comparta un link.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-EXP-01 | Encontrar personas y creadores por alias, nombre, rubro y zona | Resultado en el primer intento con errores de tipeo |
| O-EXP-02 | Encontrar publicaciones por texto y por producto etiquetado | Búsqueda de publicaciones |
| O-EXP-03 | Nunca mostrar a quien no es público | Test de privados |
| O-EXP-04 | No tocar la App de compras | La búsqueda de productos no cambia |

## 5. Alcance funcional y exclusiones

| Incluye | Excluye |
|---|---|
| Búsqueda de personas con perfil público | Recomendaciones personalizadas |
| Búsqueda de creadores (vidriera PUBLICADA) | Rankings de popularidad (D-EXP-02) |
| Búsqueda de publicaciones (si existe Social) | Cambios en la búsqueda de productos y tiendas |
| Sugerencias mientras se escribe | Búsqueda de candidatos por comercios (SSD-JOB-001 D-JOB-01) |

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso |
|---|---|---|
| Persona con sesión | Busca personas, creadores y publicaciones | Sesión de persona (D-EXP-05) |
| Visitante sin sesión | Ve un perfil público por link | Público (EXISTENTE) |
| Comercio | Busca creadores en el panel | `CREATORS_VIEW` (EXISTENTE, no cambia) |

## 7. Contexto del dominio y DDD

No es un bounded context nuevo: es un **modelo de lectura** dentro de `explorer/`, alimentado por los lectores públicos de Perfiles, Creadores y Social. No escribe en ningún agregado ajeno.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  PRF[Perfiles EXISTENTE] -->|lector público| EXP[Explorar, búsqueda de la Red PROPUESTO]
  CRE[Creadores EXISTENTE] -->|directorio público| EXP
  SOC[Social PROPUESTO] -->|publicaciones públicas| EXP
  EXPA[Explorar AS-IS: productos y tiendas] --- EXP
  EXP -. reglas de texto .-> SR[explorer-search EXISTENTE]
```

| Relación | Patrón | Contrato |
|---|---|---|
| Perfiles, Creadores, Social → Explorar | Puerto de lectura pública | Solo columnas públicas (R-RED-009) |
| Explorar AS-IS ↔ búsqueda de la Red | Mismo módulo, rutas separadas | La búsqueda de productos no cambia |

## 9. Dependencias con otros dominios

| Dominio | Qué toma | Estado |
|---|---|---|
| Perfiles | Alias, nombre visible, zona, visibilidad, estado | EXISTENTE |
| Creadores | Vidriera PUBLICADA, rubros, servicios | EXISTENTE |
| Social | Publicaciones PUBLICADAS y etiquetas | PROPUESTO |
| Reglas de texto | `plain`, `sound`, tolerancia de errores | EXISTENTE (`explorer-search.ts`) |

## 10. Glosario

| Término | Significado |
|---|---|
| Explorar | Búsqueda pública de Wapsell en todas las tiendas (EXISTENTE) |
| Búsqueda de la Red | Personas, creadores y publicaciones (PROPUESTO) |
| Perfil público | `NetworkProfile` con visibilidad PUBLICO y estado ACTIVO |

## 11. Procesos AS-IS

Verificado en `a4a2ebd`:

| Hecho | Evidencia |
|---|---|
| Explorar es público y cacheable: vidrieras de tiendas y tendencias | `explorer.controller.ts` (`GET /explorar`, `Cache-Control: public, max-age=60`) |
| Busca productos y tiendas con filtros de texto, rubro, marca y orden | `GET /explorar/buscar`, `dto/search-explorer.dto.ts`, `SEARCH_ORDERS` |
| La búsqueda perdona acentos, sonidos y errores | `explorer-search.ts` (`plain`, `sound`) |
| Guarda los términos buscados para las tendencias | `search-log.service.ts` |
| Lee varias tiendas con el cliente de sistema en la lista permitida | `system-client-allowlist.json` (`explorer/explorer.service.ts`, `search-log.service.ts`) |
| Pantallas de la App | `_customer.explorar.tsx`, `_customer.buscar.tsx`, `_customer.tiendas.tsx` |
| Los comercios buscan creadores por rubro, zona y texto | `creator-discovery.controller.ts` (`GET /red/creadores`, `CREATORS_VIEW`) |
| El directorio de creadores solo devuelve vidrieras PUBLICADAS de perfiles PUBLICO y ACTIVO con CREADOR ACTIVA | `creator-directory.reader.ts:21-35` |
| **No hay SPEC de Explorar** | No existe `SPEC-EXP-*` en `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` ni fila en el backlog |
| **Una persona no puede buscar personas ni creadores** | Ninguna ruta de persona lo ofrece |

## 12. Procesos TO-BE

| ID | Proceso | Resumen |
|---|---|---|
| P-EXP-01 | Buscar en la Red | La persona escribe; ve personas, creadores y publicaciones en tabs |
| P-EXP-02 | Abrir un resultado | Perfil público, vidriera o publicación |
| P-EXP-03 | Seguir desde el resultado | Si existe Social |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | BPMN |
|---|---|---|
| P-EXP-01 | Buscar en la Red | `EXP-buscar-en-la-red.bpmn` |
| P-EXP-02, 03 | Abrir y seguir | `EXP-abrir-y-seguir.bpmn` |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativas |
|---|---|---|---|
| CU-EXP-01 | Buscar «juana cocina» | Aparece @juana.cocina | Perfil privado: no aparece |
| CU-EXP-02 | Buscar «fotografía Rosario» | Creadores del rubro en la zona | Sin resultados: sugerencias de rubros |
| CU-EXP-03 | Buscar una publicación | Publicaciones con ese texto o producto | Social sin construir: la tab no se muestra |
| CU-EXP-04 | Abrir un perfil | Perfil público EXISTENTE | Perfil ocultado mientras tanto: 404 |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-EXP-01 | Como persona quiero encontrar a una creadora por su nombre | Aunque escriba mal una letra |
| HU-EXP-02 | Como persona quiero que no me encuentren si mi perfil es privado | Nunca aparezco |
| HU-EXP-03 | Como persona quiero buscar sin que quede registrado a quién busqué | Sin registro de nombres buscados (D-EXP-04) |

## 16. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-EXP-001 | Solo aparecen perfiles PUBLICO y ACTIVO (R-RED-005) | PROPUESTO (la regla EXISTE en el directorio de creadores) |
| BR-EXP-002 | Un creador aparece solo con vidriera PUBLICADA y CREADOR ACTIVA | EXISTENTE en el directorio; PROPUESTO para personas |
| BR-EXP-003 | Una publicación aparece solo PUBLICADA y con autor público | PROPUESTO |
| BR-EXP-004 | Orden por coincidencia de texto y después por recencia; sin popularidad (D-EXP-02) | PROPUESTO (D-EXP-02 A, aprobada 2026-12-28) |
| BR-EXP-005 | Se usan las reglas de texto de `explorer-search.ts`, sin copiarlas | PROPUESTO |
| BR-EXP-006 | Las búsquedas de personas no se guardan con el término (D-EXP-04) | PROPUESTO (D-EXP-04 A, aprobada 2026-12-28) |
| BR-EXP-007 | Quien bloqueó a otra persona no le aparece (cuando existan bloqueos entre personas) | PROPUESTO |
| BR-EXP-008 | Página de 20; nunca más de 200 resultados por búsqueda | PROPUESTO |

## 17. Validaciones y excepciones

| Caso | Respuesta |
|---|---|
| Término de menos de 2 letras | Sin resultados, sin error |
| Sin sesión (si D-EXP-05 A) | 401 |
| Exceso de pedidos | 429 (límite por persona) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class RedSearchQuery {
    termino
    tab
    rubro
    provincia
    localidad
    pagina
  }
  class PersonResult {
    alias
    nombreVisible
    zona
    esCreador
  }
  class PostResult {
    postId
    alias
    miniatura
  }
  RedSearchQuery ..> PersonResult
  RedSearchQuery ..> PostResult
```

No hay agregados nuevos: son objetos de lectura.

## 19. Modelo de datos conceptual y lógico

| Elemento | Tipo | Estado |
|---|---|---|
| Índice de texto sobre `NetworkProfile.alias` y `nombreVisible` | Índice (sin tabla nueva) | PROPUESTO |
| Índice sobre el texto de `Post` | Índice | PROPUESTO (depende de Social) |
| Registro de búsquedas de la Red | Solo agregados por tab y día, sin término (D-EXP-04) | PROPUESTO |

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  NetworkProfile ||--o| CreatorProfile : "vidriera"
  NetworkProfile ||--o{ Post : "publica"
  RedSearchDaily {
    date dia PK
    string tab PK
    int busquedas
    int sinResultados
  }
  NetworkProfile {
    string userId PK
    string alias UK
    string nombreVisible
    string visibilidad
    string estado
  }
  Post {
    string id PK
    string autorUserId
    string texto
    string estado
  }
```

| Campo | Significado |
|---|---|
| `RedSearchDaily` | Cuántas búsquedas y cuántas sin resultados por tab y día; nunca el término |

## 21. Estados y transiciones

### 21.1 Visibilidad en la búsqueda (PROPUESTO, derivada)

```mermaid
stateDiagram-v2
  [*] --> Invisible
  Invisible --> Visible : perfil PUBLICO y ACTIVO
  Visible --> Invisible : ocultar, suspender o anonimizar
```

### 21.2 Pantalla de búsqueda (PROPUESTO)

```mermaid
stateDiagram-v2
  [*] --> Vacia
  Vacia --> Escribiendo : tipea
  Escribiendo --> ConResultados : hay coincidencias
  Escribiendo --> SinResultados : no hay
  ConResultados --> Escribiendo : cambia el término
  SinResultados --> Escribiendo : cambia el término
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  Person(p, "Persona", "Busca en la Red")
  System(wapsell, "Wapsell", "Explorar y Red")
  Rel(p, wapsell, "App")
```

```mermaid
C4Container
  Person(p, "Persona")
  Container(remix, "wapsell-remix", "Remix", "App")
  Container(api, "api", "NestJS", "explorer con rutas de la Red")
  ContainerDb(pg, "PostgreSQL", "Índices de texto")
  Rel(p, remix, "HTTPS")
  Rel(remix, api, "REST")
  Rel(api, pg, "Prisma")
```

```mermaid
C4Component
  Container_Boundary(api, "explorer") {
    Component(ctrl, "RedSearchController", "NestJS", "Rutas de persona")
    Component(rules, "explorer-search", "TS puro EXISTENTE", "Texto tolerante")
    Component(people, "Lector público de perfiles", "Cliente de sistema", "Solo públicos")
    Component(posts, "Lector público de publicaciones", "Cliente de sistema", "Solo publicadas")
  }
  Rel(ctrl, rules, "normaliza")
  Rel(ctrl, people, "busca")
  Rel(ctrl, posts, "busca")
```

## 23. Arquitectura backend

```
apps/api/src/explorer/                  (EXISTENTE)
  red-search.controller.ts              # PROPUESTO: /red/buscar
  red-search.service.ts                 # PROPUESTO: usa los lectores públicos
apps/api/src/network-profiles/
  public-profile.reader.ts              # EXISTENTE, se extiende con búsqueda
```

Los lectores ya están en la lista del cliente de sistema; uno nuevo entra con justificación (R-RED-010).

## 24. APIs, DTOs y contratos

| Método y ruta | Quién | Descripción |
|---|---|---|
| `GET /explorar`, `/explorar/buscar`, `/explorar/sugerencias` | Público | EXISTENTE, sin cambios |
| `GET /red/buscar?q&tab=personas\|creadores\|publicaciones&rubro&provincia&localidad&page` | Persona (D-EXP-05) | PROPUESTO |
| `GET /red/buscar/sugerencias?q` | Persona | PROPUESTO: hasta 8 alias |

Respuesta de personas: `{ alias, nombreVisible, zonaProvincia, zonaLocalidad, esCreador, fotoUrl? }`. Nunca email, fecha de nacimiento ni `userId`.

## 25. Eventos de dominio e integración

Consume para invalidar la caché: `profiles.ProfilePublished`, `ProfileHidden`, `ProfileSuspended`, `ProfileAliasChanged`, `ProfileAnonymized`, `social.PostPublished`, `PostRemoved`. Mientras no haya outbox, lee directo de las tablas (sin caché de resultados de personas).

No produce eventos.

## 26. Arquitectura frontend

| Superficie | Ubicación | Estado |
|---|---|---|
| App | Buscador dentro del área de la Red (Mi cuenta → Red → Buscar), con tabs Personas, Creadores y Publicaciones (D-EXP-01) | PROPUESTO |
| Buscar de compras (`_customer.buscar`) | Sin cambios | EXISTENTE |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  A[App: Mi cuenta, Red] --> V1[EXP-V01 Buscar en la Red]
  V1 --> T1[Tab Personas]
  V1 --> T2[Tab Creadores]
  V1 --> T3[Tab Publicaciones]
  T1 --> P[Perfil público EXISTENTE]
  T2 --> CV[Vidriera EXISTENTE]
  T3 --> SP[SOC-V02 Publicación]
  C0[App: Buscar de compras EXISTENTE] -. sin cambios .-> C0
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A[Escribe] --> B[Sugerencias de alias]
  B --> C{¿Elige una?}
  C -- Sí --> D[Perfil]
  C -- No --> E[Resultados por tab]
  E --> D
```

### 27.3 User journey

```mermaid
journey
  title Persona que busca a una creadora
  section Buscar
    Entra a Red y toca Buscar: 4: Persona
    Escribe mal el nombre: 3: Persona
    La encuentra igual: 5: Persona
  section Conectar
    Abre el perfil: 5: Persona
    La sigue: 4: Persona
```

### 27.4 Wireflow

```mermaid
flowchart LR
  W1[EXP-V01 Campo de búsqueda] -->|Escribe| W2[Sugerencias]
  W2 -->|Elige| W3[Perfil público]
  W1 -->|Buscar| W4[Resultados con tabs]
  W4 -->|Filtro rubro o zona| W4
  W4 -->|Abrir| W3
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Vacia
  Vacia --> Cargando : busca
  Cargando --> ConResultados
  Cargando --> SinResultados
  Cargando --> Error
  Error --> Cargando : reintentar
```

### EXP-V01 — Buscar en la Red (PROPUESTO)

| Campo | Valor |
|---|---|
| Ruta | `_customer.cuenta_.red_.buscar` |
| Tabs | Personas, Creadores, Publicaciones (esta solo cuando exista Social) |
| Filtros | Rubro (creadores), provincia y localidad |
| Tarjeta de persona | Foto, alias, nombre visible, zona, marca «Creador» |
| Estados | Vacía (sugerencias de rubros), cargando, con resultados, sin resultados («Probá con otro nombre o rubro»), error |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
Solo contadores diarios por tab (`RedSearchDaily`).

### 28.B Contrato canónico
No aplica: la búsqueda no es un proceso con caso.

### 28.C Análisis
Tasa de búsquedas sin resultados por tab.

### 28.D Data Mining
Ninguno sobre personas buscadas.

### 28.E Process Mining
No aplica.

### 28.F Visualización
Tarjeta en Reportes de plataforma, si se pide.

### 28.G Gobierno de datos
Los términos de búsqueda de personas no se guardan (D-EXP-04).

## 29. Seguridad y aislamiento multi-tenant

- Solo columnas públicas; nunca `userId`.
- Límite por persona para evitar barridos (D-EXP-05).
- Test: un perfil privado, suspendido o anonimizado no aparece en ninguna tab ni en sugerencias.

## 30. Integridad transaccional y concurrencia

Solo lectura. Un perfil que se oculta mientras se busca puede aparecer en esa página, pero abrirlo da 404 (R-RED-005).

## 31. Auditoría y trazabilidad

No audita búsquedas individuales. Los contadores diarios son la única traza.

## 32. Observabilidad y métricas

| Métrica | Uso |
|---|---|
| Latencia de `/red/buscar` | NFR |
| Respuestas 429 | Detección de barridos |
| Sin resultados por tab | Producto |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-EXP-01 | Búsqueda | p95 < 300 ms con 100.000 perfiles |
| NFR-EXP-02 | Sugerencias | p95 < 150 ms |
| NFR-EXP-03 | Límite | 60 búsquedas por minuto por persona |

## 34. Testing y estrategia QA

- Unitarios: reutiliza los tests de `explorer-search`.
- Integración: privados, suspendidos y anonimizados no aparecen; errores de tipeo encuentran.
- No regresión: `explorer-search.spec.ts` y `explorar.integration-spec.ts` sin cambios.

## 35. Criterios UAT

- [ ] Buscar «juana cosina» encuentra a @juana.cocina.
- [ ] Un perfil privado nunca aparece.
- [ ] La búsqueda de productos de la App funciona igual que antes.

## 36. Migración y compatibilidad

- Índices nuevos (aditivos) y una tabla de contadores.
- Rutas nuevas; las de Explorar no cambian.
- Rollback: apagar rutas y borrar índices.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| Riesgo | Mitigación |
|---|---|
| Barrido de perfiles | Solo con sesión y con límite |
| Exponer de más | Solo columnas públicas |
| Explorar sin SPEC | D-EXP-06 |

### 37.2 Decisiones

Heredadas y aprobadas: D-RED-01 A (área separada), 04, 05.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 16:11 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | Opciones | Sugerida |
|---|---|---|---|
| D-EXP-01 | ¿Dónde se busca en la Red? | A) En la pantalla Buscar de compras, con tabs nuevas · B) Un buscador propio dentro del área de la Red | **B — APROBADA 2026-12-28**: respeta D-RED-01 y no toca la App de compras |
| D-EXP-02 | ¿Cómo se ordena? | A) Coincidencia de texto y después recencia · B) Popularidad (seguidores, fueguitos) | **A — APROBADA 2026-12-28**: sin puntajes sobre personas |
| D-EXP-03 | ¿La página de una tienda muestra «creadores que la recomiendan»? | A) Sí, con acuerdo aceptado y permiso del creador · B) No en esta etapa | **B — APROBADA 2026-12-28** |
| D-EXP-04 | ¿Se guardan los términos de búsqueda de personas? | A) No: solo contadores diarios por tab · B) Sí, como los de productos | **A — APROBADA 2026-12-28**: un nombre buscado es dato personal |
| D-EXP-05 | ¿Se puede buscar personas sin sesión? | A) No · B) Sí | **A — APROBADA 2026-12-28** |
| D-EXP-06 | Explorar no tiene SPEC | A) Abrir una fila nueva en el backlog para SPEC-EXP-001 (marketplace AS-IS) · B) Dejarlo documentado solo acá | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Objetivo | Reglas | Procesos | Vistas | Pruebas |
|---|---|---|---|---|
| O-EXP-01 | BR-EXP-002, 004, 005 | P-EXP-01 | EXP-V01 | Tipeo |
| O-EXP-02 | BR-EXP-003 | P-EXP-01 | EXP-V01 | Publicaciones |
| O-EXP-03 | BR-EXP-001, 007 | — | EXP-V01 | Privados |
| O-EXP-04 | — | — | Buscar de compras | No regresión |

## 39. Diagramas de secuencia

### 39.1 Buscar personas

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant UI as App
  participant API as explorer
  participant R as Lector público
  participant DB as Postgres
  P->>UI: escribe juana cosina
  UI->>API: GET red buscar tab personas
  API->>API: normaliza con plain y sound
  API->>R: busca perfiles públicos
  R->>DB: solo PUBLICO y ACTIVO
  R-->>API: columnas públicas
  API->>DB: suma 1 al contador del día
  API-->>UI: resultados
```

### 39.2 Abrir un perfil que se ocultó

```mermaid
sequenceDiagram
  autonumber
  actor P as Persona
  participant UI as App
  participant API as network-profiles
  P->>UI: toca un resultado
  UI->>API: GET perfil por alias
  API-->>UI: 404 porque ya es privado
  UI-->>P: El perfil no está disponible
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Tipo |
|---|---|---|
| [`EXP-buscar-en-la-red.bpmn`](SSD-EXP-RED-001-bpmn/EXP-buscar-en-la-red.bpmn) | Buscar personas, creadores y publicaciones | TO-BE |
| [`EXP-abrir-y-seguir.bpmn`](SSD-EXP-RED-001-bpmn/EXP-abrir-y-seguir.bpmn) | Abrir un resultado y seguir | TO-BE |

Los BPMN son documentación: no hay motor que los ejecute (SPEC-BPM-001).
