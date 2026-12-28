# Backlog SSD — hoja de ruta por módulo

**Estado del documento:** DRAFT (hoja de trabajo viva)
**Creado:** 2026-12-17
**Patrón de referencia:** skill `ssd-modulo`, con 40 secciones, frontend vista por vista, Process Intelligence, Mermaid y BPMN. El modelo es SSD-CASH-001.
**Fuente del orden de la Red:** [Plan maestro Wapsell Red, entregable 6](../../09-TRANSFORMATION/WAPSELL-RED-PLAN-MAESTRO-SSD-v0.1.md).

Cómo se usa: cada vez que un SPEC pasa al nivel `ssd-modulo`, o cuando se programa una parte, se actualiza **su fila** en el mismo PR. Este documento no aprueba nada. Las aprobaciones viven en cada SSD y en el Decision Register.

## Leyenda

| Columna | Valores |
|---|---|
| **Nivel SSD** | ⬜ `NO_ESCRITO`: no existe · 🟨 `SPEC_BASE`: SPEC v0.1 de ~300 líneas, sin el esqueleto · 🟧 `SSD_COMPACTO`: tiene reglas, datos y decisiones, pero no las 40 secciones, las vistas ni BPMN · 🟩 `SSD_COMPLETO`: aplica `ssd-modulo` entero · ↪ `ABSORBIDO` (PROPUESTO): su contenido vigente vive en uno o más SSD completos; el archivo queda como registro y no se edita |
| **Decisiones** | `PENDIENTES` · `APROBADAS` (fecha) · `—` (todavía no hay SSD) |
| **Implementación** | Valores del README: `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED_BY_TEST`. Lo que existía antes del SSD está en `IMPLEMENTED` (AS-IS) |
| **Se usa en** | Panel (negocio) · App Cliente (PWA/Android) · Ambos · Plataforma (admin de Wapsell) · Transversal |
| **Prioridad** | P0: bloquea la cadena de la Red o es crítico en producción · P1: alto · P2: medio · P3: bajo |

## Un solo producto

Wapsell es **un único producto con dos superficies**:
- el **panel del negocio** (ERP/POS, web);
- la **App Cliente** (PWA y Android), donde viven el comprador y la Red: perfiles, creadores, social, trabajo.

La «Red» **no es un sistema aparte**. Son módulos que amplían el mismo producto, la misma base, la misma identidad y la misma API. La columna **Origen** dice solo de qué plan salió la fila:
- *Base*: el SPEC original del ERP;
- *Red*: el plan maestro Wapsell Red.

La columna **Se usa en** dice dónde lo ve la gente.

## Resumen (2026-12-21, contando los PRs de documentación #633 a #643)

Los conteos suponen mergeados los PRs #633 a #643 (cada uno cambia solo su fila). Mientras no se mergeen, la tabla de abajo muestra el nivel anterior en esas filas.

| Nivel SSD | Módulos | Antes (2026-12-20) |
|---|---|---|
| 🟩 Completo | 35 | 25 |
| ↪ Absorbido (PROPUESTO en #635) | 3 (M04 IAM-002 en M02, M13 adenda ORD/SAL en M01/M12, M36 adenda PI en M22) | — |
| 🟧 Compacto | 0 | 3 |
| 🟨 SPEC base | 1 (M38, registrado 2026-12-22) | 0 |
| ⬜ No escrito | 0 | 9 |
| **Total** | **39** | **37** |

Qué falta para cerrar el circuito de documentación:
- **El Owner decide** si M04, M13 y M36 quedan absorbidos (sugerido) o se completan como documentos propios (#635).
- La fila M19 vuelve a 🟩 con #633 (se había perdido al unir ramas).
- Tres partes del producto que **existen y no tienen SPEC**: Explorar (D-EXP-06 en SSD-EXP-RED-001), Ofertas y Fidelización (D-OFL-07 en SSD-OFF-LOY-RED-001). Si se aprueban, suman filas nuevas.
- Los documentos nuevos de M15, M16, M24, M25, M35 y M37 describen módulos **sin código AS-IS**: son TO-BE. M26 y M34 tienen una parte que existe (Explorar, valoraciones de pedidos) y otra TO-BE. Cada uno lo dice en su §1 y §11.

| Prioridad | Módulos |
|---|---|
| P0 | 6 |
| P1 | 11 |
| P2 | 11 |
| P3 | 11 |
| **Total** | **39** |

## Orden de trabajo sugerido

1. ~~SSD-COL-001 Colaboraciones~~ (hecho, #588). ~~SSD-PRF-001 al esqueleto `ssd-modulo`~~ (hecho, #593). Decisiones D-PRF-07..12 aprobadas (2026-12-17). Ahora: programar el servicio de Perfiles (M05).
2. Pedidos completo, que absorbe la adenda de captura.
3. Identidad completo, que absorbe IAM-002.
4. Inventario y Catálogo, intercalados con Trabajo y Comisiones de vendedores.
5. Lo demás, por prioridad.

## Backlog (ordenado por prioridad)

| # | Módulo | Documento | Se usa en | Origen | Nivel SSD | Decisiones | Implementación | Prioridad | Próximo paso | PRs |
|---|---|---|---|---|---|---|---|---|---|---|
| M01 | Pedidos | SPEC-ORD-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-ORD-01..07: 04 B, 05 B, 07 C, resto A) | IMPLEMENTED (AS-IS); TO-BE sin empezar | **P0** | Sin migración: auditoría de creación y vencimiento (D-ORD-03) e historial de estados leído de la auditoría (D-ORD-06). D-ORD-02 espera el outbox D2 | #614 |
| M02 | Identidad y acceso | SPEC-IAM-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-IAM-01..07, opción A) | IMPLEMENTED (AS-IS); TO-BE sin empezar | **P0** | Primero el límite de intentos del login (D-IAM-01). D-IAM-06 lleva migración (desde el 2/1, con OK y backup); D-IAM-05 espera el outbox D2 | #616 |
| M03 | Arquitectura y contrato de eventos | SSD-RED-000 (SSD v0.2, + BPMN) | Transversal | Red | 🟩 | APROBADAS (D-RED-01..16 2026-12-17; D-RED-17 A 2026-12-28) | IN_PROGRESS (Etapa 0b construida: perfiles, capacidades y vidriera con RLS por persona; faltan el outbox, la consolidación del comprador y `PersonAuditLog`) | P0 | El Owner resuelve D-RED-17: qué hace la Red mientras no exista el outbox | #584, #634 |
| M04 | Identidad única | SSD-IAM-002 → absorbido en SPEC-IAM-001 (M02): §11, §16, §21.3 y §36 | Ambos | Red | ↪ | APROBADAS 2026-12-17 (D-IAM2-01..06, heredadas por SPEC-IAM-001) | IN_PROGRESS (PR 1 #585 y PR 3 #586 mergeados; falta PR 4: CHECK BR-IAM2-008, que SPEC-IAM-001 sigue como BR-IAM-022 y D-IAM-04) | P0 | Se sigue en M02: volver a medir C2/C3/C4 en prod (solo lectura) antes del PR 4 (D-IAM-04) | #584, #585, #586, #635 |
| M05 | N1 Perfiles de la Red | SSD-PRF-001 (+ BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-17 (01-07 A, 08 B, 09-12 A) | IN_PROGRESS (tablas + RLS por persona en #589) | P0 | Programar el servicio, empezando por el borrado de cuenta con perfil (D-PRF-09 A) y la tabla `PersonAuditLog` (D-PRF-07 A) | #584, #589, #593 |
| M06 | N3 Colaboraciones | SSD-COL-001 | Ambos | Red | 🟩 | APROBADAS 2026-12-17 (01-11 A, 12 B) | NOT_STARTED | P0 | Programar después de PRF, CRE y ATR | #588 |
| M07 | Caja | SPEC-CASH-001 (+ BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-15 | IN_PROGRESS (D-CASH) | P1 | Terminar D-CASH; D-CASH-13 espera el outbox D2 | #521, #526, #581 |
| M08 | Ventas | SPEC-SAL-001 (+ BPMN) | Panel | Base | 🟩 | APROBADAS | IN_PROGRESS (D-SAL; D-SAL-11 espera el outbox D2) | P1 | D-SAL-11 tras D2 | #537–#560 |
| M09 | Pagos | SPEC-PAY-001 (+ BPMN) | Ambos | Base | 🟩 | APROBADAS | IN_PROGRESS (D-PAY-01..03, 15 hechas) | P1 | D-PAY-04, D-PAY-10 (migración de enum: consultar), D-PAY-14 | #578, #582 |
| M10 | Inventario | SPEC-INV-001 (SSD v0.3, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-21 (D-INV-01..09, opción A) | IMPLEMENTED (AS-IS); TO-BE sin empezar | P1 | Sin migración ni Compras hasta el 1/1: ajuste con decimales (D-INV-05) y días de aviso por negocio (D-INV-06). Desde el 2/1: enumerados de movimiento (D-INV-04) y un solo escritor de lotes con Compras al final (D-INV-01 + D-PROC-19) | #618 |
| M11 | Catálogo | SPEC-CAT-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-CAT-01..09, opción A) | IMPLEMENTED (AS-IS); TO-BE sin empezar | P1 | Primero el historial de precios por producto (D-CAT-04, sin migración). Desde el 2/1: alícuota de IVA (D-CAT-01) y código de barras único (D-CAT-08, tras medir duplicados) | #617 |
| M12 | N4 Atribución | SSD-ATR-001 | Ambos | Red | 🟩 | APROBADAS (01-07 2026-12-17; 08-11 A 2026-12-28) | NOT_STARTED (espera el outbox D2 o su plan B) | P1 | Aprobar D-ATR-08..11; programar tras D2 | #584, #630 |
| M13 | Captura en pedidos y ventas | Adenda ORD/SAL → Pedidos absorbido en SPEC-ORD-001 (§24.4, BR-ORD-024); contrato del puerto y campos en SSD-ATR-001 §24.2; eventos en SSD-RED-000 §25. Las reglas de Ventas y Devoluciones (BR-ADS-001..004, D-ADS-01 y 03) siguen solo en la adenda | Ambos | Red | ↪ | APROBADAS 2026-12-17 (D-ADS-01..03) | NOT_STARTED | P1 | Pedidos: D-ORD-05. Ventas y Devoluciones: pasar BR-ADS y D-ADS a SPEC-SAL-001 en su próxima versión (con OK del Owner) | #584, #635 |
| M14 | N2 Creadores | SSD-CRE-001 (+ BPMN) | Ambos | Red | 🟩 | APROBADAS (01-07 2026-12-17, 05 B para Instagram 2026-12-23; 08-13 A 2026-12-28) | IN_PROGRESS (tablas, API, App, panel y chat del creador en #595–#606; Instagram conectado, OR-B4-061) | P1 | El Owner resuelve D-CRE-08..13; después, auditoría y eventos (D-CRE-09) | #584, #595–#606, #613 |
| M15 | N9 Comisiones de vendedores (ERP) | SSD-SCM-001 (SSD v0.1, + BPMN) | Panel | Red | 🟩 | APROBADAS 2026-12-28 (D-SCM-01..08, opción A) | NOT_STARTED (sin código AS-IS: TO-BE sobre ventas, anulaciones, devoluciones y familias existentes) | P1 | El Owner resuelve D-SCM-01..08; primero quién cobra las ventas nacidas de pedidos (D-SCM-01) | #636 |
| M16 | N8 Trabajo | SSD-JOB-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-JOB-01..08, opción A) | NOT_STARTED (sin código AS-IS: TO-BE sobre la capacidad CANDIDATO, las invitaciones y el chat existentes) | P1 | El Owner resuelve D-JOB-01..08; primero cómo activa la invitación quien entra solo con Google (D-JOB-05) | #637 |
| M17 | Compras y proveedores | SPEC-PROC-001 (SSD v0.3, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-19 (D-PROC-01..22, opción sugerida) | IN_PROGRESS (pasos 1, 1b, 2 y 3 mergeados: #609 a #612; faltan los pasos 4 a 8) | P2 | Paso 4: baja de proveedor, CUIT único, auditoría y rulings (D-PROC-15, 17, 18) | #609, #610, #611, #612 |
| M18 | Mensajería | SPEC-MSG-001 (SSD v0.2, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-28 (D-MSG-01..09: 01 C, 02 B, 07 B, resto A) | IMPLEMENTED (AS-IS) | P2 | El Owner resuelve D-MSG-01..09; primero la marca «resuelta» (D-MSG-01) y la retención (D-MSG-05). Pantalla exenta de la plantilla (D-UI-04 A) | #619 |
| M19 | Clientes | SPEC-CUS-001 (SSD v0.2, + BPMN; absorbe Fidelización) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-CUS-01..09: 04 C, 05 C, resto A) | IMPLEMENTED (AS-IS) | P2 | El Owner resuelve D-CUS-01..09; primero los datos del receptor para facturar (D-CUS-03) y la baja de clientes (D-CUS-01) | #620 |
| M20 | Carrito y checkout | SPEC-CHK-001 (SSD v0.3, + BPMN) | App Cliente | Base | 🟩 | APROBADAS (D-CHK-02 A 2026-12-23; D-CHK-01 y 03..09 A 2026-12-28) | IMPLEMENTED (AS-IS; «Tu carrito» de todas las tiendas, OR-B4-063) | P2 | Decidir checkout sin duplicados (D-CHK-03) | #622 |
| M21 | Entregas | SPEC-FUL-001 (SSD v0.2, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-28 (D-FUL-01..06, opción A) | IMPLEMENTED (AS-IS) | P2 | El Owner resuelve D-FUL-01..06 | #615 |
| M22 | Process Intelligence | SPEC-PI-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-PI-01..09, opción A) | IN_PROGRESS (Fase 0, D2 pendiente) | P2 | Decidir el control programado (D-PI-01) y cómo entran los logs de la Red (D-PI-09, adenda PI) | #623 |
| M23 | Organización (equipo y legajo) | SPEC-ORG-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-ORG-01..09, opción A) | IMPLEMENTED (AS-IS) | P2 | El Owner resuelve D-ORG-01..09; primero el tipo de documento por bytes (D-ORG-01) y el bloqueo por defecto (D-ORG-08). El alta desde postulación espera SSD-JOB-001 | #621 |
| M24 | N5 Liquidaciones de la Red | SSD-STL-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-STL-01..08: 01 B, resto A) | NOT_STARTED (sin código AS-IS; sus fuentes COL y ATR tampoco están construidas) | P2 | El Owner resuelve D-STL-01..08; se programa después de COL y ATR | #638 |
| M25 | N6 Social | SSD-SOC-001 (SSD v0.1, + BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-28 (D-SOC-01..09: 08 B, 09 B, resto A) | NOT_STARTED (sin código AS-IS: TO-BE sobre el perfil público y el pipeline de fotos existentes) | P2 | El Owner resuelve D-SOC-01..09; primero la edad para publicar (D-SOC-01) y si los comercios publican (D-SOC-02) | #639 |
| M26 | Descubrimiento en Explorer | SSD-EXP-RED-001 (adenda EXP escrita como SSD v0.1, + BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-28 (D-EXP-01..06: 01 B, 03 B, resto A) | NOT_STARTED (Explorar de productos y tiendas existe sin SPEC; la búsqueda de personas, creadores y publicaciones es TO-BE) | P2 | El Owner resuelve D-EXP-01..06; primero dónde se busca (D-EXP-01) y si Explorar recibe su propio SPEC (D-EXP-06) | #640 |
| M27 | Reportes | SPEC-RPT-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-RPT-01..09, opción A) | IMPLEMENTED (AS-IS) | P3 | Decidir qué se hace con `/audit-logs` (D-RPT-02) y con el código no montado (D-RPT-01) | #624 |
| M28 | Facturación y fiscal | SPEC-BIL-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | PENDIENTES (9): D-BIL-01..09 | IN_PROGRESS (ARCA) | P3 | Decidir credenciales con ARCA (D-BIL-01) y momento de emisión de lo online (D-BIL-02), con el contador | #625 |
| M29 | Plataforma (admin) | SPEC-PLT-001 (SSD v0.2, + BPMN) | Plataforma | Base | 🟩 | APROBADAS (D-PLT-03 B 2026-12-26; las demás A 2026-12-28) | IMPLEMENTED (AS-IS) | P3 | Decidir MFA para entrar a la plataforma (D-PLT-01) | #627 |
| M30 | Negocios (tenancy) | SPEC-TEN-001 (SSD v0.2, + BPMN) | Plataforma | Base | 🟩 | APROBADAS 2026-12-28 (D-TEN-01..09: 03 B, resto A) | IMPLEMENTED (AS-IS) | P3 | Decidir el estado del negocio para suspender y cerrar (D-TEN-01) | #626 |
| M31 | Integraciones | SPEC-INT-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-INT-01..09, opción A) | IN_PROGRESS (Mercado Pago, ARCA) | P3 | Decidir guardar los avisos de Mercado Pago (D-INT-04) y el worker común (D-INT-03) | #628 |
| M32 | Workflow / BPM | SPEC-BPM-001 | Panel | Base | 🟩 | PENDIENTES (8): D-BPM-01..08 (D1 y D2 sin aprobar) | NOT_STARTED (motor en pausa desde 2026-12-15) | P3 | Aprobar D-BPM-01..08; el motor espera D2, D1 y la fase 2 de `businessId` | #632 |
| M33 | Contabilidad | SPEC-ACC-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-ACC-01..09, opción A; 04 A retira la cuenta corriente sin código) | NOT_STARTED | P3 | Decidir empezar por exportaciones para el contador (D-ACC-01) y la cuenta corriente sin código (D-ACC-04) | #629 |
| M34 | N7 Reputación | SSD-REP-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-REP-01..07: 01 C, 02 B, resto A) | IN_PROGRESS (la comercial existe: valoraciones de pedidos con promedio y cantidad; la profesional es TO-BE y espera a COL) | P3 | El Owner resuelve D-REP-01..07; la parte profesional se programa después de COL | #641 |
| M35 | N10 Impulsa | SSD-BST-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-BST-01..08, opción A; 05 pide consulta legal antes de programar) | NOT_STARTED (sin código AS-IS; depende de ATR y STL, sin construir) | P3 | El Owner resuelve D-BST-01..08; consulta legal de las bases (D-BST-05) antes de la Etapa 5 | #642 |
| M36 | Event logs de la Red | Adenda PI → absorbida en SPEC-PI-001 (§13, P-PI-05, D-PI-09) y en la §28 de cada SSD de la Red, que declara su event log y su bandera | Panel | Red | ↪ | APROBADA 2026-12-28: D-PI-09 A en SPEC-PI-001 (sin adenda aparte) | NOT_STARTED (ningún módulo de la Red emite event log todavía) | P3 | El Owner resuelve D-PI-09; con A, esta fila queda cerrada | #635 |
| M37 | Cupones de creador y premios | SSD-OFF-LOY-RED-001 (adenda OFF/LOY escrita como SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-OFL-01..07, opción A) | NOT_STARTED (Ofertas, fidelización y mejor precio existen sin SPEC; cupones TO-BE, segunda etapa de D-ATR-03) | P3 | El Owner resuelve D-OFL-01..07; se programa después de ATR (y el premio, después de BST) | #643 |
| M38 | Smart Inventory Vision (conteo por CCTV y visión clásica) | [WAP-INV-CV-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/WAP-INV-CV-001_Smart_Inventory_Vision_v0.1.md) (iniciativa v0.1 del Owner, sin esqueleto `ssd-modulo`) | Panel | Base | 🟨 | — | NOT_STARTED (sin código AS-IS; extiende SSD-INV-QR-001 y SPEC-INV-001) | P2 | Fase 0: Discovery AS-IS y prueba de factibilidad con cámaras e imágenes reales; partir de `SesionInventario`/`ConteoInventario` existentes. Nada se programa sin SSD aprobado (§16) | — |
| M39 | Alta rápida de productos (foto, sugerencia, código y QR) | [SSD-CAT-ALTA-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-CAT-ALTA-001_Alta_Rapida_Productos_v0.1.md) (SSD v0.1, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-22 y 2026-12-23 (D-ALTA-01..11; 03 C, resto A) | NOT_STARTED (extiende P-CAT-01 y reutiliza SSD-INV-QR-001) | P1 | El Owner resuelve D-ALTA-02..11; primera etapa: pestaña, card y alta en pasos sin IA | — |
| M40 | Carga desde documentos del proveedor (foto de la factura → compra, control y stock) | [SSD-PROC-DOC-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-PROC-DOC-001_Carga_Desde_Documentos_v0.1.md) (SSD v0.1, + BPMN) | Panel | Base | 🟩 | D-DOC-01..16 APROBADAS 2026-12-28 | IN_PROGRESS (extiende SPEC-PROC-001 paso 6 y reutiliza SSD-CAT-ALTA-001 y SSD-INV-QR-001) | P1 | E0 hecha (PR #715); E1 (carga sin IA con QR de ARCA y foto adjunta) en el PR #717 y #718; E2 (lectura con IA, cupo y «Sugerencias con IA») en su PR; sigue E3 | — |
| M41 | Explorar (marketplace AS-IS) | Sin SPEC (abierta por D-EXP-06 A, 2026-12-28) | App Cliente | Base | ⬜ | — | IMPLEMENTED (AS-IS; productos y tiendas, sin SPEC) | P3 | Escribir SPEC-EXP-001 del Explorar que ya existe | — |
| M42 | Ofertas y Fidelización | Sin SPEC (abierta por D-OFL-07 A, 2026-12-28) | Panel | Base | ⬜ | — | IMPLEMENTED (AS-IS; ofertas, reglas de fidelización y mejor precio D5, sin SPEC) | P3 | Escribir el SPEC de Ofertas y Fidelización | — |

## Postergados (fuera del backlog por ahora)

Comunidades, compras grupales, asistente IA y predicción, motor de recomendación. Ver el plan maestro, §2.4.

## Limitaciones

- Los estados de implementación de A1–A4 resumen los PRs conocidos. **Hay que verificarlos contra el código** cuando se trabaje cada módulo.
- A4 Compras: el nivel 🟩 se infiere del tamaño del documento y de su carpeta BPMN. El estado de sus decisiones no se revisó.
- `IMPLEMENTED (AS-IS)` quiere decir que existe código en producción. No quiere decir que cumpla el TO-BE de su SPEC.
