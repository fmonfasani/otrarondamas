# Wapsell — Auditoría de conformidad SSD Module + Panel Layout

**Estado:** DRAFT — auditoría estática inicial, sin cambios en código ni especificaciones fuente.  
**Fecha de corte:** 2026-12-28.  
**Repositorio:** `fmonfasani/otrarondamas`.  
**Baseline inspeccionado:** `main` @ `e58e84a20db34fb6d5f7d99d4160eb0ec973ada9`.  
**Skills de referencia:** `.claude/skills/ssd-modulo/SKILL.md` y `.claude/skills/panel-layout/SKILL.md`.

> Esta auditoría mide estructura y señales documentales mediante inspección estática del contenido del repositorio. La presencia de una sección, identificador, diagrama o componente no demuestra por sí sola que su contenido sea correcto, completo, ejecutable o visualmente conforme. No se declara ningún SPEC aprobado ni ninguna pantalla certificada.

---

## 1. Resumen ejecutivo

| Indicador | Resultado |
|---|---:|
| Archivos Markdown en `DRAFTS/DOMAIN-SPECS/` | **41** |
| Paquete original de dominios | 21 |
| Especificaciones complementarias / especializadas | 20 |
| Documentos con las 40 secciones principales detectadas | **37 / 41 (90,2%)** |
| Documentos parciales / complementarios | **4 / 41 (9,8%)** |
| Documentos estructuralmente completos con referencias a PI, Process Mining y Data Mining | **37 / 37** |
| Documentos estructuralmente completos con bloques Mermaid y referencias BPMN | **37 / 37** |
| Archivos de rutas `_business.panel.*.tsx` en el árbol | **83** |

### Interpretación

- Los **21 SPEC del paquete original** ya presentan las 40 secciones principales detectables.
- **16 de 20 documentos complementarios** también presentan esa estructura.
- Los cuatro documentos parciales son complementos, una separación de identidad y una visión especializada; no todos deberían convertirse automáticamente en módulos autónomos.
- La estructura documental avanzó sustancialmente respecto del roadmap fechado el 18/12/2026. Ese roadmap ya no representa fielmente el estado de `main`.
- El principal gap verificable ya no es la ausencia general de estructura SSD: es la **validación semántica y técnica del contenido**, la trazabilidad real y la conformidad visual de las pantallas.

## 2. Metodología y límites

### 2.1 SSD Module

Se inspeccionaron los 41 archivos Markdown de `06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/` y se midieron:

1. Encabezados numerados de primer nivel, contrastados con las 40 secciones requeridas por `ssd-modulo`.
2. IDs de vista con patrón `XXX-Vnn`.
3. IDs `BR-*` y `D-*`.
4. Bloques Mermaid.
5. Referencias a archivos `.bpmn`.
6. Presencia de términos y secciones de Process Intelligence, Process Mining y Data Mining.
7. Presencia de contenido de frontend y layout cuando se identificó en el documento.

**Límite:** la medición de encabezados no demuestra profundidad suficiente. Tampoco se ejecutó un parser Mermaid, un validador XML BPMN ni una revisión semántica completa de cada regla, contrato, transición, API, ERD y criterio UAT.

### 2.2 Panel Layout

Se inspeccionaron el árbol de rutas y las referencias estáticas a componentes en el código:

- `PageHeader`: 55 archivos de rutas coincidentes.
- `KpiCards`: 16.
- `FilterBar`: 8.
- `Pagination`: 9.
- `ws-workspace`: 6.

El árbol contiene **83 archivos de rutas** bajo `_business.panel.*.tsx`, incluidos endpoints de recursos, descargas y rutas auxiliares. Por eso, esos 83 archivos **no son un denominador válido de pantallas visuales**. Los conteos anteriores son indicadores de presencia estática, no porcentajes de cumplimiento.

No se ejecutó navegador ni se capturaron vistas a 1280, 1024 y 390 px. No se verificaron alturas reales de filas, radios, contraste, estados de carga/vacío/error ni comportamiento responsive en runtime.

---

## 3. Inventario SSD — paquete original de 21 dominios

Los 21 documentos muestran 40 encabezados principales numerados. La columna `Vistas ID` cuenta identificadores únicos detectados; no certifica que cada vista tenga todos los campos exigidos por el skill.

| Documento | Secciones numeradas | Vistas ID | BR | D | Mermaid | BPMN |
|---|---:|---:|---:|---:|---:|---:|
| `SPEC-ACC-001` | 40 | 4 | 9 | 13 | 15 | 2 |
| `SPEC-BIL-001` | 40 | 4 | 15 | 15 | 15 | 2 |
| `SPEC-BPM-001` | 40 | 6 | 11 | 15 | 15 | 2 |
| `SPEC-CASH-001` | 40 | 26 | 43 | 35 | 30 | 2 |
| `SPEC-CAT-001` | 40 | 13 | 26 | 11 | 17 | 2 |
| `SPEC-CHK-001` | 40 | 5 | 20 | 11 | 15 | 2 |
| `SPEC-CUS-001` | 40 | 3 | 16 | 13 | 16 | 2 |
| `SPEC-FUL-001` | 40 | 7 | 22 | 10 | 14 | 2 |
| `SPEC-IAM-001` | 40 | 9 | 30 | 16 | 15 | 2 |
| `SPEC-INT-001` | 40 | 4 | 9 | 11 | 15 | 2 |
| `SPEC-INV-001` | 40 | 5 | 23 | 12 | 15 | 2 |
| `SPEC-MSG-001` | 40 | 4 | 24 | 15 | 16 | 2 |
| `SPEC-ORD-001` | 40 | 8 | 26 | 11 | 15 | 2 |
| `SPEC-ORG-001` | 40 | 2 | 16 | 15 | 15 | 3 |
| `SPEC-PAY-001` | 40 | 8 | 33 | 32 | 19 | 2 |
| `SPEC-PI-001` | 40 | 4 | 11 | 14 | 15 | 2 |
| `SPEC-PLT-001` | 40 | 4 | 9 | 12 | 15 | 2 |
| `SPEC-PROC-001` | 40 | 28 | 42 | 30 | 14 | 2 |
| `SPEC-RPT-001` | 40 | 4 | 13 | 12 | 15 | 2 |
| `SPEC-SAL-001` | 40 | 11 | 29 | 25 | 16 | 2 |
| `SPEC-TEN-001` | 40 | 4 | 11 | 11 | 15 | 2 |

**Resultado del paquete original:** 21/21 presentan las 40 secciones principales, referencias a Mermaid y BPMN, y presencia documental de Process Intelligence, Process Mining y Data Mining.

**Observación de aplicabilidad:** `SSD-RED-000` es una especificación de arquitectura de la Red y no un módulo transaccional. La ausencia de reglas `BR-*` debe evaluarse como posible N/A, no como incumplimiento automático.

## 4. Inventario SSD — especificaciones complementarias

| Documento | Secciones numeradas | Vistas ID | BR | D | Mermaid | BPMN |
|---|---:|---:|---:|---:|---:|---:|
| `SSD-ATR-001` | 40 | 7 | 17 | 20 | 15 | 2 |
| `SSD-BST-001` | 40 | 6 | 11 | 12 | 15 | 2 |
| `SSD-CAT-ALTA-001` | 40 | 6 | 15 | 20 | 7 | 1 |
| `SSD-COL-001` | 40 | 9 | 25 | 20 | 16 | 1 |
| `SSD-CRE-001` | 40 | 12 | 22 | 24 | 15 | 2 |
| `SSD-EXP-RED-001` | 40 | 2 | 8 | 9 | 15 | 2 |
| `SSD-INV-QR-001` | 40 | 7 | 27 | 15 | 12 | 2 |
| `SSD-JOB-001` | 40 | 8 | 9 | 18 | 15 | 2 |
| `SSD-OFF-LOY-RED-001` | 40 | 6 | 10 | 8 | 15 | 2 |
| `SSD-PRF-001` | 40 | 7 | 16 | 23 | 17 | 1 |
| `SSD-PROC-DOC-001` | 40 | 8 | 13 | 31 | 7 | 1 |
| `SSD-RED-000` | 40 | 5 | 0 | 24 | 15 | 2 |
| `SSD-REP-001` | 40 | 5 | 10 | 11 | 15 | 2 |
| `SSD-SCM-001` | 40 | 4 | 11 | 12 | 15 | 2 |
| `SSD-SOC-001` | 40 | 7 | 11 | 13 | 15 | 2 |
| `SSD-STL-001` | 40 | 4 | 11 | 13 | 15 | 2 |

### 4.1 Documentos parciales o de alcance complementario

| Documento | Secciones detectadas | Vistas ID | BR | D | Mermaid | BPMN | Evaluación |
|---|---:|---:|---:|---:|---:|---:|---|
| `SSD-IAM-002` | 16 | 0 | 9 | 9 | 4 | 0 | Identidad única: complemento con estructura más corta; sin vistas identificadas ni BPMN referenciado. |
| `SSD-IAM-003` | 7 | 1 | 11 | 5 | 0 | 0 | Separación por app: documento breve; no contiene el paquete de artefactos SSD completo. |
| `SSD-ORD-SAL-ADENDA-RED-001` | 10 | 0 | 6 | 7 | 0 | 0 | Adenda de captura/eventos: complemento de dominio, no SSD autónomo. |
| `WAP-INV-CV-001` | 18 | 0 | 0 | 1 | 3 | 0 | Smart Inventory Vision: documento de visión; sin catálogo de vistas ni BR identificadas. |

### 4.2 Criterio de clasificación

- **Estructura SSD detectada:** 40 secciones principales, vistas identificables y presencia de artefactos documentales requeridos.
- **Parcial / complementario:** no alcanza el esqueleto completo o su naturaleza es la de una adenda, decisión especializada o documento de visión.
- **No certificado:** todos los documentos permanecen sujetos a validación semántica, de referencias, contratos, diagramas y decisiones.

No debe inferirse que `40/40` equivale a `100% de calidad SSD`.

---

## 5. Hallazgos específicos de SSD Module

### 5.1 Cobertura documental

Los 37 documentos estructuralmente completos contienen referencias a:
- Process Intelligence.
- Process Mining.
- Data Mining.
- Frontend / especificación de vistas.
- Mermaid.
- BPMN.

Esto indica que el patrón SSD se extendió a la mayoría del inventario documental.

### 5.2 Brechas que requieren validación de contenido

La siguiente etapa debe comprobar, no solo buscar palabras:

1. **AS-IS:** cada afirmación marcada EXISTENTE debe tener evidencia de código/schema con ruta y línea sobre un baseline explícito.
2. **TO-BE:** toda propuesta debe permanecer separada de la implementación existente.
3. **Frontend:** cada vista debe incluir actor/permisos, entrada, layout, componentes, datos, acciones, validaciones, estados, navegación, contratos, eventos y criterios de aceptación.
4. **Contratos:** endpoints, DTOs, eventos, errores, idempotencia, concurrencia y versionado deben ser consistentes con el código y entre dominios.
5. **Datos:** ERD, diccionario, PK/FK, cardinalidades, tenant scope, ownership e invariantes deben reconciliarse con Prisma y las matrices de ownership.
6. **Process Intelligence:** eventos canónicos, correlación, orden, idempotencia, outbox, retención y reconstrucción de instancias deben ser verificables.
7. **BPMN:** archivos XML deben abrirse y validarse; comprobar DI, IDs, referencias, gateways y correspondencia con el flujo descrito.
8. **Mermaid:** validar sintaxis y coherencia entre diagramas, texto, estados y contratos.
9. **Decisiones:** diferenciar PENDIENTE, APROBADA, DECIDIDA, IMPLEMENTADA y VERIFICADA. La aprobación de una decisión no significa que su implementación esté terminada.
10. **Trazabilidad:** objetivos → procesos → casos de uso → BR → vistas → API/eventos → tests/UAT.

### 5.3 Riesgo de calidad

El riesgo principal es la **conformidad aparente**: documentos extensos con todos los capítulos, pero con información incompleta, referencias desactualizadas o propuestas presentadas como hechos. La siguiente auditoría debe usar muestreo semántico por sección y evidencia del repositorio.

---

## 6. Panel Layout — estado estático de `main`

### 6.1 Conteos detectados

| Elemento | Archivos coincidentes |
|---|---:|
| `PageHeader` | 55 |
| `KpiCards` | 16 |
| `FilterBar` | 8 |
| `Pagination` | 9 |
| `ws-workspace` | 6 |

Los componentes compartidos están implementados en `apps/wapsell-remix/app/components/panel/PageParts.tsx`:
- `PageHeader`: línea 20.
- `KpiCards`: línea 122.
- `FilterBar`: línea 141.
- `Pagination`: línea 178.

`AppShell.tsx` gestiona el encabezado/tabs propios de la página (`handle.pageHeader`) en las líneas 382 y 415.

### 6.2 Diferencias reales entre skill y código

| Regla / elemento | Skill `panel-layout` | Código observado | Estado |
|---|---|---|---|
| Header global | 68–72 px | 64 px por defecto; 72 px desde 1024 px | Diferencia en mobile/tablet |
| Sidebar expandida | 248 px | Token `--panel-rail-w: 248px` | Alineado |
| Grilla 7/5 | 7 + 5 columnas | `.ws-workspace` existe; 7fr/5fr desde 1280 px | Base común presente |
| Responsive | 768 / 1280 px | CSS mantiene varios breakpoints: 640, 768, 900, 1024, 1100, 1280, etc. | Requiere revisar regla por regla |
| Componentes compartidos | PageHeader, KPIs, filtros, paginación | Los cuatro componentes existen | Disponibles; adopción desigual |
| Tabs | Secciones internas, no duplicar sidebar | `AppShell` contempla `handle.pageHeader` | Verificar cada ruta |
| Estados UI | Loading, empty, error, success | No verificable por búsqueda de nombres | Auditoría manual/E2E pendiente |
| Tabla | `thead`, filas 52–60 px, acciones | No verificable globalmente | Auditoría manual pendiente |
| Tokens | Evitar hex y medidas mágicas | No se hizo búsqueda exhaustiva por ruta y componentes | Pendiente |
| Accesibilidad | AA, foco visible, aria | No validado | Pendiente |

**Evidencia de código:**
- `apps/wapsell-remix/app/styles/panel.css`: línea 16 (`--panel-toolbar-h: 64px`), línea 17 (`--panel-rail-w: 248px`), línea 189 (72 px a partir de 1024 px), líneas 1435–1438 (`.ws-workspace`, grilla 7/5 desde 1280 px).
- `apps/wapsell-remix/app/components/panel/PageParts.tsx`: definiciones de los cuatro componentes comunes.
- `apps/wapsell-remix/app/components/panel/AppShell.tsx`: integración de `handle.pageHeader`.

### 6.3 Hallazgo de documentación desactualizada

`docs/WAPSELL-DOCUMENTATION/00-GOVERNANCE/PROJECT-STATUS/02-ROADMAP-SSD-Y-PANEL.md` declara como base `c642037b` del 18/12/2026 y afirma que no existía `.ws-workspace`.

En el baseline actual `e58e84a20db34fb6d5f7d99d4160eb0ec973ada9`, `panel.css` ya contiene `.ws-workspace` y su grilla 7/5. Por lo tanto:
- El hallazgo del roadmap sobre la inexistencia de la grilla común está desactualizado.
- La existencia de la clase no significa que todas las pantallas la adopten.
- El roadmap debe actualizarse después de completar la auditoría visual por ruta.
- La diferencia del header en mobile/tablet sigue existiendo: 64 px por defecto y 72 px en escritorio.

---

## 7. Matriz de prioridad

| Prioridad | Trabajo | Motivo | Criterio de cierre |
|---|---|---|---|
| P0 | Validar semánticamente los 37 SSD estructurales | Evitar conformidad solo por títulos | Matriz de sección con evidencia, observaciones y estado por documento |
| P0 | Completar o clasificar los 4 documentos parciales | Definir si son SSD autónomos, adendas o visión | Decisión de alcance registrada; no forzar plantilla si no corresponde |
| P0 | Auditar rutas de panel reales con L1–L16 | Los conteos estáticos no prueban conformidad visual | Checklist por ruta con `archivo:línea` y captura desktop/tablet/mobile |
| P1 | Reconciliar `panel-layout` con CSS actual | La skill y el roadmap contienen datos históricos | Decisiones del Owner documentadas y skill/roadmap coherentes |
| P1 | Validar Mermaid y BPMN automáticamente | Presencia no equivale a sintaxis válida | Parser Mermaid y validador BPMN/XML sin errores |
| P1 | Validar trazabilidad cruzada | Evitar contradicciones entre SPECs | Matriz de trazabilidad y ownership consistente |
| P2 | Generar dashboard de cumplimiento | Seguimiento continuo | Métricas reproducibles por SPEC, vista y regla |

---

## 8. Plan de ejecución propuesto

### Fase A — Auditoría semántica SSD

1. Auditar primero CASH, SAL, PAY, PROC e INV como referencias de mayor madurez.
2. Crear una matriz por documento y por sección (1–40).
3. Verificar evidencia AS-IS contra código y Prisma.
4. Validar las vistas una por una.
5. Revisar BR, D, API, eventos, ERD, PI, BPMN y Mermaid.
6. Clasificar cada sección como `PASS`, `PARTIAL`, `FAIL` o `N/A`, con evidencia.

### Fase B — Auditoría Panel Layout

1. Derivar el inventario de pantallas visuales desde el manifiesto de rutas, excluyendo endpoints de recursos.
2. Agrupar pantallas por módulo.
3. Aplicar L1–L16 en modo Auditar, sin modificar lógica.
4. Registrar evidencia por archivo y línea.
5. Capturar 1280, 1024 y 390 px para cada vista relevante.
6. Identificar exenciones justificadas: Inicio, Mensajería y formularios según las reglas aprobadas.
7. Consolidar el backlog de normalización.

### Fase C — Automatización

Crear validaciones repetibles para:
- Inventario de SPEC y sus 40 secciones.
- IDs duplicados o ausentes.
- Referencias a vistas y BPMN inexistentes.
- Bloques Mermaid y XML BPMN.
- Reglas sin criterios de aceptación.
- Pantallas sin `PageHeader` cuando aplica.
- Tokens y breakpoints fuera de norma.

Los checks automáticos deben reportar candidatos; no deben aprobar semántica ni UX por sí solos.

---

## 9. Definición de terminado de esta auditoría inicial

- [x] Inventario de 41 documentos del directorio.
- [x] Clasificación estructural de 37 documentos completos y 4 parciales.
- [x] Conteo estático de vistas, BR, D, Mermaid y referencias BPMN.
- [x] Conteo estático de componentes del panel.
- [x] Contraste de tokens/layout actual contra las reglas documentadas.
- [x] Identificación de roadmap histórico desactualizado.
- [ ] Validación semántica sección por sección.
- [ ] Validación sintáctica Mermaid/BPMN.
- [ ] Auditoría visual L1–L16 de cada pantalla.
- [ ] Capturas desktop/tablet/mobile.
- [ ] CI con validadores automáticos.

**Estado de cierre:** auditoría de inventario y estructura completada; certificación integral SSD + Panel Layout pendiente.

## 10. Fuentes internas

- `.claude/skills/ssd-modulo/SKILL.md`
- `.claude/skills/panel-layout/SKILL.md`
- `docs/WAPSELL-DOCUMENTATION/00-GOVERNANCE/PROJECT-STATUS/02-ROADMAP-SSD-Y-PANEL.md`
- `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/00-ARQUITECTURA-DOCUMENTAL/README.md`
- `apps/wapsell-remix/app/components/panel/PageParts.tsx`
- `apps/wapsell-remix/app/components/panel/AppShell.tsx`
- `apps/wapsell-remix/app/styles/panel.css`
- `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/`
