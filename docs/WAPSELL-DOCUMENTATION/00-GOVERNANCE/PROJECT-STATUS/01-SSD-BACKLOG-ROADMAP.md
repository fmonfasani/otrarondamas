# Backlog SSD — hoja de ruta por módulo

**Estado del documento:** DRAFT (hoja de trabajo viva)
**Creado:** 2026-12-17 · **Actualizado:** 2027-01-02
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

## Resumen (2027-01-01)

| Nivel SSD | Módulos | Antes (2026-12-21) |
|---|---|---|
| 🟩 Completo | 37 | 35 |
| ↪ Absorbido | 3 (M04 IAM-002 en M02, M13 adenda ORD/SAL en M01/M12, M36 adenda PI en M22) | 3 |
| 🟨 SPEC base | 1 (M38) | 1 |
| 🟧 Compacto | 2 (M43 Correo de Plataforma, M44 Buscador único) | 0 |
| ⬜ No escrito | 2 (M41 Explorar, M42 Ofertas y Fidelización: existen sin SPEC) | 0 |
| **Total** | **45** | **39** |

Decisiones: todas aprobadas salvo **Facturación** (M28, D-BIL-01..09, espera al contador) y **Workflow / BPM** (M32, D-BPM-01..08, en pausa desde el 2026-12-15).

Lo programado y mergeado entre el 21 y el 29/12 está en la columna Implementación de cada fila, con sus PRs. El 29/12 se aplicaron en producción las migraciones de D-FUL-01, D-CUS-08, D-MSG-09 y D-ACC-04 (deploy de #765, con backup previo).

Qué falta para cerrar el circuito de documentación:
- **El Owner decide** si M04 y M13 quedan absorbidos (sugerido) o se completan como documentos propios (#635). M36 quedó cerrada por D-PI-09 A.
- Escribir los SPEC de M41 (Explorar) y M42 (Ofertas y Fidelización).
- Los documentos de M15, M16, M24, M25, M35 y M37 describen módulos **sin código AS-IS**: son TO-BE. M26 y M34 tienen una parte que existe (Explorar, valoraciones de pedidos) y otra TO-BE. Cada uno lo dice en su §1 y §11.

| Prioridad | Módulos |
|---|---|
| P0 | 6 |
| P1 | 13 |
| P2 | 13 |
| P3 | 13 |
| **Total** | **45** |

## Orden de trabajo sugerido

1. Migraciones aprobadas que quedan, cada una en su PR, con OK y backup del día: datos del receptor (D-CUS-03, en el PR #906), D-PAY-10 (a consultar), la columna `Empresa.handle` y las tablas que usaba el código retirado en #751 (`SMSLog`, `SMSAlert`, `NotificationPreference`, `NotificationDigest`; a verificar que nada más las use). Ya aplicadas en producción: alícuota de IVA (#886), código de barras único (#888), enumerados de movimiento (#897) y retiro de los roles viejos (D-IAM-06, #863).
2. Sin migración: bloqueo por legajo por defecto (D-ORG-08), aviso de vencimiento del legajo (D-ORG-02), checkout sin duplicados (D-CHK-03).
3. La Red, con un lector propio de las tablas del ERP mientras no exista el outbox (D-RED-17 A): Perfiles (M05), Atribución (M12), Colaboraciones (M06).
4. Decisiones que faltan: Facturación, con el contador; Workflow / BPM sigue en pausa.

## Backlog (ordenado por prioridad)

| # | Módulo | Documento | Se usa en | Origen | Nivel SSD | Decisiones | Implementación | Prioridad | Próximo paso | PRs |
|---|---|---|---|---|---|---|---|---|---|---|
| M01 | Pedidos | SPEC-ORD-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-ORD-01..07: 04 B, 05 B, 07 C, resto A) | IN_PROGRESS (auditoría de creación del pedido, D-ORD-03, en #654; historial de estados, D-ORD-06, en #655) | **P0** | D-ORD-02 espera el outbox D2; D-ORD-05 va con la captura (M13) | #614, #654, #655 |
| M02 | Identidad y acceso | SPEC-IAM-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-IAM-01..07, opción A) | IN_PROGRESS (límite de intentos del login, D-IAM-01, en #656; roles viejos retirados, D-IAM-06, en #863; roles guardados asignables, OR-B4-084, en #894; 21 perfiles listos para usar, OR-B4-087, en #899) | **P0** | D-IAM-04: volver a medir en producción (solo lectura) antes del CHECK. D-IAM-05 espera el outbox D2 | #616, #656, #863, #894, #899 |
| M03 | Arquitectura y contrato de eventos | SSD-RED-000 (SSD v0.2, + BPMN) | Transversal | Red | 🟩 | APROBADAS (D-RED-01..16 2026-12-17; D-RED-17 A 2026-12-28) | IN_PROGRESS (Etapa 0b construida: perfiles, capacidades y vidriera con RLS por persona; faltan el outbox, la consolidación del comprador y `PersonAuditLog`) | P0 | Con D-RED-17 A, cada módulo de la Red lee sus hechos del ERP con un lector propio hasta que exista el outbox; faltan el outbox, la consolidación del comprador y `PersonAuditLog` | #584, #634 |
| M04 | Identidad única | SSD-IAM-002 → absorbido en SPEC-IAM-001 (M02): §11, §16, §21.3 y §36 | Ambos | Red | ↪ | APROBADAS 2026-12-17 (D-IAM2-01..06, heredadas por SPEC-IAM-001) | IN_PROGRESS (PR 1 #585 y PR 3 #586 mergeados; falta PR 4: CHECK BR-IAM2-008, que SPEC-IAM-001 sigue como BR-IAM-022 y D-IAM-04) | P0 | Se sigue en M02: volver a medir C2/C3/C4 en prod (solo lectura) antes del PR 4 (D-IAM-04) | #584, #585, #586, #635 |
| M05 | N1 Perfiles de la Red | SSD-PRF-001 (+ BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-17 (01-07 A, 08 B, 09-12 A) | IN_PROGRESS (tablas + RLS por persona en #589) | P0 | Programar el servicio, empezando por el borrado de cuenta con perfil (D-PRF-09 A) y la tabla `PersonAuditLog` (D-PRF-07 A) | #584, #589, #593 |
| M06 | N3 Colaboraciones | SSD-COL-001 | Ambos | Red | 🟩 | APROBADAS 2026-12-17 (01-11 A, 12 B) | IN_PROGRESS (tablas con RLS, API de los dos lados, pantallas del panel y de la App Cliente, avisos, chat del acuerdo y Process Intelligence) | P0 | Eventos de vista y publicación de eventos, con el outbox | #588, #893, #896, #901, #903, #904, #905 |
| M07 | Caja | SPEC-CASH-001 (+ BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-15 | IN_PROGRESS (D-CASH) | P1 | Terminar D-CASH; D-CASH-13 espera el outbox D2 | #521, #526, #581 |
| M08 | Ventas | SPEC-SAL-001 (+ BPMN) | Panel | Base | 🟩 | APROBADAS | IN_PROGRESS (D-SAL; D-SAL-11 espera el outbox D2) | P1 | D-SAL-11 tras D2 | #537–#560 |
| M09 | Pagos | SPEC-PAY-001 (+ BPMN) | Ambos | Base | 🟩 | APROBADAS | IN_PROGRESS (D-PAY-01..03, 15 hechas) | P1 | D-PAY-04, D-PAY-10 (migración de enum: consultar), D-PAY-14 | #578, #582 |
| M10 | Inventario | SPEC-INV-001 (SSD v0.3, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-21 (D-INV-01..09, opción A) | IN_PROGRESS (ajuste con decimales en #649, aviso de vencimiento en #650, pantalla Stock con la plantilla del panel y paginada en #734; stock y conteo agrupados por modelo y color en #883; tipo y causa de movimiento como enumerados, D-INV-04, en #897) | P1 | Con migración (OK y backup del día): un solo escritor de lotes con Compras al final (D-INV-01 + D-PROC-19) | #618, #649, #650, #734, #883, #897 |
| M11 | Catálogo | SPEC-CAT-001 (SSD v0.3, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-21 (D-CAT-01..09, opción A) | IN_PROGRESS (historial de precios, D-CAT-04, en #648; pantallas de Mercadería con la plantilla del panel, D-CAT-07, en #735 a #738; alícuota de IVA por producto, D-CAT-01, en #886; código de barras único por negocio, D-CAT-08, en #888) | P1 | Alícuota de IVA: columna en la importación y vista de revisión | #617, #648, #735–#738, #886, #888 |
| M12 | N4 Atribución | SSD-ATR-001 | Ambos | Red | 🟩 | APROBADAS (01-07 2026-12-17; 08-11 A 2026-12-28) | IN_PROGRESS (PR B: captura; PR C: atribución, tab del panel, `?ref=` en la tienda, y «Mis códigos» y «Mis resultados» del creador; PR D: aviso al creador y Process Intelligence; alertas al comercio por códigos con muchas anulaciones) | P1 | Serie semanal en Reportes (§28.F, con SSD-RPT-001) | #584, #630, #879, #882, #889, #892 |
| M13 | Captura en pedidos y ventas | Adenda ORD/SAL → Pedidos absorbido en SPEC-ORD-001 (§24.4, BR-ORD-024); contrato del puerto y campos en SSD-ATR-001 §24.2; eventos en SSD-RED-000 §25. Las reglas de Ventas y Devoluciones (BR-ADS-001..004, D-ADS-01 y 03) siguen solo en la adenda | Ambos | Red | ↪ | APROBADAS 2026-12-17 (D-ADS-01..03) | IN_PROGRESS (captura en el API y campos en Ventas y en la tienda; faltan los eventos) | P1 | Pedidos: D-ORD-05. Ventas y Devoluciones: pasar BR-ADS y D-ADS a SPEC-SAL-001 en su próxima versión (con OK del Owner) | #584, #635 |
| M14 | N2 Creadores | SSD-CRE-001 (+ BPMN) | Ambos | Red | 🟩 | APROBADAS (01-07 2026-12-17, 05 B para Instagram 2026-12-23; 08-13 A 2026-12-28) | IN_PROGRESS (tablas, API, App, panel y chat del creador en #595–#606; Instagram conectado, OR-B4-061) | P1 | Auditoría y eventos (D-CRE-09); fotos en el portfolio después de verificar que se quite la ubicación de la foto (D-CRE-08 A) | #584, #595–#606, #613 |
| M15 | N9 Comisiones de vendedores (ERP) | SSD-SCM-001 (SSD v0.1, + BPMN) | Panel | Red | 🟩 | APROBADAS 2026-12-28 (D-SCM-01..08, opción A) | NOT_STARTED (sin código AS-IS: TO-BE sobre ventas, anulaciones, devoluciones y familias existentes) | P1 | Programar; los pedidos no generan comisión (D-SCM-01 A) | #636 |
| M16 | N8 Trabajo | SSD-JOB-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-JOB-01..08, opción A) | NOT_STARTED (sin código AS-IS: TO-BE sobre la capacidad CANDIDATO, las invitaciones y el chat existentes) | P1 | Programar; primero activar la invitación desde la sesión de quien entra solo con Google (D-JOB-05 A), en su propio PR | #637 |
| M17 | Compras y proveedores | SPEC-PROC-001 (SSD v0.3, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-19 (D-PROC-01..22, opción sugerida) | IN_PROGRESS (pasos 1, 1b, 2 y 3 mergeados: #609 a #612; faltan los pasos 4 a 8) | P2 | Paso 4: baja de proveedor, CUIT único, auditoría y rulings (D-PROC-15, 17, 18) | #609, #610, #611, #612 |
| M18 | Mensajería | SPEC-MSG-001 (SSD v0.2, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-28 (D-MSG-01..09: 01 C, 02 B, 07 B, resto A) | IMPLEMENTED (AS-IS); sin los `.bak` (D-MSG-04, #740) ni las columnas sin uso `readAt` y `deliveredAt` (D-MSG-09, #762) | P2 | Siguen la marca «resuelta» (D-MSG-01) y la retención (D-MSG-05). Pantalla exenta de la plantilla (D-UI-04 A) | #619, #740, #762 |
| M19 | Clientes | SPEC-CUS-001 (SSD v0.2, + BPMN; absorbe Fidelización) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-CUS-01..09: 04 C, 05 C, resto A) | IN_PROGRESS (baja de clientes, D-CUS-01, en #741; sin `limiteCredito`, D-CUS-08, en #761; lista paginada con resumen y filtro por nivel, D-CUS-09, en #764 y #767; cuenta corriente, OR-B4-081 y 082, en #868 y #870) | P2 | Datos del receptor para facturar (D-CUS-03): en el PR #906, lleva columnas, con OK y backup del día | #620, #741, #761, #764, #767, #868, #870 |
| M20 | Carrito y checkout | SPEC-CHK-001 (SSD v0.3, + BPMN) | App Cliente | Base | 🟩 | APROBADAS (D-CHK-02 A 2026-12-23; D-CHK-01 y 03..09 A 2026-12-28) | IMPLEMENTED (AS-IS; «Tu carrito» de todas las tiendas, OR-B4-063) | P2 | Programar el checkout sin duplicados (D-CHK-03 A) | #622 |
| M21 | Entregas | SPEC-FUL-001 (SSD v0.5, + BPMN) | Ambos | Base | 🟩 | APROBADAS 2026-12-28 (D-FUL-01..06, opción A); PENDIENTE D-FUL-07 (rutas por calles) | IN_PROGRESS (teléfono del cliente solo con el pedido en camino, D-FUL-06, en #742; tabla `Entrega` borrada, D-FUL-01, en #760; tiempo de llegada y mapa en vivo del negocio, FUL-V05, en #823; pago al repartidor desde la caja, D-FUL-04, en la rama `feat/pago-repartidor-caja`) | P2 | Siguen D-FUL-02 (entrega parcial) y D-FUL-05 (espera D2); D-FUL-03 ya era el estado del código | #615, #742, #760 |
| M22 | Process Intelligence | SPEC-PI-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-PI-01..09, opción A) | IN_PROGRESS (Fase 0; control de integridad semanal en producción, D-PI-01, en #759; auditoría de creación del pedido, D-PI-08, en #654) | P2 | Lanzar una vez a mano el control semanal desde Actions y revisar el informe; los logs de la Red entran según D-PI-09 A | #623, #654, #759 |
| M23 | Organización (equipo y legajo) | SPEC-ORG-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-ORG-01..09, opción A) | IN_PROGRESS (tipo de documento por sus bytes, D-ORG-01, en #754; aprobación en una transacción y sin aprobarse a sí mismo, D-ORG-03, en #755; un documento vencido no cuenta para aprobar, D-ORG-02, en #757) | P2 | Bloqueo por legajo por defecto en todo endpoint de negocio (D-ORG-08 A); aviso 30 días antes del vencimiento (resto de D-ORG-02). El alta desde postulación espera SSD-JOB-001 | #621, #754, #755, #757 |
| M24 | N5 Liquidaciones de la Red | SSD-STL-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-STL-01..08: 01 B, resto A) | IN_PROGRESS (tablas, API, pantallas, avisos y Process Intelligence) | P2 | Confirmar las precisiones de §36; el premio de Impulsa espera SSD-BST-001 | #638 |
| M25 | N6 Social | SSD-SOC-001 (SSD v0.1, + BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-28 (D-SOC-01..09: 08 B, 09 B, resto A) | NOT_STARTED (sin código AS-IS: TO-BE sobre el perfil público y el pipeline de fotos existentes) | P2 | Programar; para publicar y comentar hacen falta 18 años (D-SOC-01 A) | #639 |
| M26 | Descubrimiento en Explorer | SSD-EXP-RED-001 (adenda EXP escrita como SSD v0.1, + BPMN) | App Cliente | Red | 🟩 | APROBADAS 2026-12-28 (D-EXP-01..06: 01 B, 03 B, resto A) | NOT_STARTED (Explorar de productos y tiendas existe sin SPEC; la búsqueda de personas, creadores y publicaciones es TO-BE) | P2 | Programar con un buscador propio en el área de la Red (D-EXP-01 B). El SPEC del Explorar que ya existe es la fila M41 | #640 |
| M27 | Reportes | SPEC-RPT-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-RPT-01..09, opción A) | IMPLEMENTED (AS-IS); sin `/audit-logs` (D-RPT-02, #740); Reportes y Auditoría con la plantilla del panel y descarga CSV (#743); Ingresos y gastos (OR-B4-083, #884); Rentabilidad del comercio (SSD-RNT-001, #880) | P3 | Nombres de personas de otro negocio en la auditoría (D-RPT-08): la política RLS de `Usuario` los oculta; resolver cómo leerlos | #624, #740, #743, #880, #884 |
| M28 | Facturación y fiscal | SPEC-BIL-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | PENDIENTES (9): D-BIL-01..09 | IN_PROGRESS (ARCA) | P3 | Decidir credenciales con ARCA (D-BIL-01) y momento de emisión de lo online (D-BIL-02), con el contador | #625 |
| M29 | Plataforma (admin) | SPEC-PLT-001 (SSD v0.2, + BPMN) | Plataforma | Base | 🟩 | APROBADAS (D-PLT-03 B 2026-12-26; las demás A 2026-12-28) | IMPLEMENTED (AS-IS); cambios del diseño con nombre en la auditoría (D-PLT-09, #753); MFA para toda la plataforma (D-PLT-01, #765); planes y suscripciones a Wapsell (OR-B4-074 a 076), con cobro automático a la espera de las credenciales de Mercado Pago en producción; facturas de Wapsell en PDF (OR-B4-086, #898) | P3 | Suspender un negocio desde su detalle (D-PLT-06, con D-TEN-01) | #627, #753, #765, #837, #839, #841, #895, #898 |
| M30 | Negocios (tenancy) | SPEC-TEN-001 (SSD v0.2, + BPMN) | Plataforma | Base | 🟩 | APROBADAS 2026-12-28 (D-TEN-01..09: 03 B, resto A) | IMPLEMENTED (AS-IS); sin `BusinessMiddleware` ni `/tenants/my-empresas` (D-TEN-06, D-TEN-07, #751) | P3 | Estado del negocio para suspender y cerrar (D-TEN-01); borrar la columna `handle` (migración con OK y backup del día) | #626, #751 |
| M31 | Integraciones | SPEC-INT-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-INT-01..09, opción A) | IN_PROGRESS (Mercado Pago, ARCA; sin SMS, notificaciones diferidas ni kafka, D-INT-06 y 07, #751; conectar y desconectar Mercado Pago queda en la auditoría, D-INT-09, #753) | P3 | Guardar los avisos de Mercado Pago (D-INT-04, lleva tabla) y el worker común (D-INT-03); sacar `kafkajs` y `twilio` de `package.json` | #628, #751, #753 |
| M32 | Workflow / BPM | SPEC-BPM-001 | Panel | Base | 🟩 | PENDIENTES (8): D-BPM-01..08 (D1 y D2 sin aprobar) | NOT_STARTED (motor en pausa desde 2026-12-15) | P3 | Aprobar D-BPM-01..08; el motor espera D2, D1 y la fase 2 de `businessId` | #632 |
| M33 | Contabilidad | SPEC-ACC-001 (SSD v0.2, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-28 (D-ACC-01..09, opción A; 04 A retira la cuenta corriente sin código) | IN_PROGRESS (cuenta corriente sin código retirada, D-ACC-04, en #763; deuda de cada cliente desde sus ventas con saldo en #768) | P3 | Exportaciones para el contador (D-ACC-01). Cuenta corriente dentro de Clientes publicada (OR-B4-081, #868): fiado, cobro y deudas anteriores. Reglas para fiar, cuenta de cada cliente y cuotas (OR-B4-082, SSD-CTA-001; D-CTA-01..04 confirmadas 2027-01-01, opción A; #870) | #629, #763, #768, #868, #870 |
| M34 | N7 Reputación | SSD-REP-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-REP-01..07: 01 C, 02 B, resto A) | IN_PROGRESS (la comercial existe: valoraciones de pedidos con promedio y cantidad; la profesional es TO-BE y espera a COL) | P3 | La parte profesional se programa después de COL (opiniones y hechos por separado, D-REP-01 C) | #641 |
| M35 | N10 Impulsa | SSD-BST-001 (SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-BST-01..08, opción A; 05 pide consulta legal antes de programar) | NOT_STARTED (sin código AS-IS; depende de ATR y STL, sin construir) | P3 | Consulta legal de las bases (D-BST-05) antes de la Etapa 5; depende de ATR y STL | #642 |
| M36 | Event logs de la Red | Adenda PI → absorbida en SPEC-PI-001 (§13, P-PI-05, D-PI-09) y en la §28 de cada SSD de la Red, que declara su event log y su bandera | Panel | Red | ↪ | APROBADA 2026-12-28: D-PI-09 A en SPEC-PI-001 (sin adenda aparte) | IN_PROGRESS (Atribución y Colaboraciones ya tienen su registro) | P3 | Cerrada por D-PI-09 A | #635 |
| M37 | Cupones de creador y premios | SSD-OFF-LOY-RED-001 (adenda OFF/LOY escrita como SSD v0.1, + BPMN) | Ambos | Red | 🟩 | APROBADAS 2026-12-28 (D-OFL-01..07, opción A) | NOT_STARTED (Ofertas, fidelización y mejor precio existen sin SPEC; cupones TO-BE, segunda etapa de D-ATR-03) | P3 | Programar después de ATR (y el premio, después de BST) | #643 |
| M38 | Smart Inventory Vision (conteo por CCTV y visión clásica) | [WAP-INV-CV-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/WAP-INV-CV-001_Smart_Inventory_Vision_v0.1.md) (iniciativa v0.1 del Owner, sin esqueleto `ssd-modulo`) | Panel | Base | 🟨 | — | NOT_STARTED (sin código AS-IS; extiende SSD-INV-QR-001 y SPEC-INV-001) | P2 | Fase 0: Discovery AS-IS y prueba de factibilidad con cámaras e imágenes reales; partir de `SesionInventario`/`ConteoInventario` existentes. Nada se programa sin SSD aprobado (§16) | — |
| M39 | Alta rápida de productos (foto, sugerencia, código y QR) | [SSD-CAT-ALTA-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-CAT-ALTA-001_Alta_Rapida_Productos_v0.1.md) (SSD v0.1, + BPMN) | Panel | Base | 🟩 | APROBADAS 2026-12-22 y 2026-12-23 (D-ALTA-01..11; 03 C, resto A) | IN_PROGRESS (primera etapa, alta en pasos sin IA, en producción desde el 2026-12-23; datos sugeridos por código desde el catálogo base, D-ALTA-04, en #681; extiende P-CAT-01 y reutiliza SSD-INV-QR-001) | P1 | Probar la primera etapa con un teléfono real; revisar qué queda de la etapa con IA | #660, #680, #681 |
| M40 | Carga desde documentos del proveedor (foto de la factura → compra, control y stock) | [SSD-PROC-DOC-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-PROC-DOC-001_Carga_Desde_Documentos_v0.1.md) (SSD v0.1, + BPMN) | Panel | Base | 🟩 | D-DOC-01..16 APROBADAS 2026-12-28 | IN_PROGRESS (extiende SPEC-PROC-001 paso 6 y reutiliza SSD-CAT-ALTA-001 y SSD-INV-QR-001) | P1 | E0 hecha (PR #715); E1 (carga sin IA con QR de ARCA y foto adjunta) en el PR #717 y #718; E2 (lectura con IA, cupo y «Sugerencias con IA») en su PR; sigue E3 | — |
| M41 | Explorar (marketplace AS-IS) | Sin SPEC (abierta por D-EXP-06 A, 2026-12-28) | App Cliente | Base | ⬜ | — | IMPLEMENTED (AS-IS; productos y tiendas, sin SPEC) | P3 | Escribir SPEC-EXP-001 del Explorar que ya existe | — |
| M42 | Ofertas y Fidelización | Sin SPEC (abierta por D-OFL-07 A, 2026-12-28) | Panel | Base | ⬜ | — | IMPLEMENTED (AS-IS; ofertas, reglas de fidelización y mejor precio D5, sin SPEC) | P3 | Escribir el SPEC de Ofertas y Fidelización | — |
| M43 | Correo de Plataforma (buzones, envíos masivos y automatizaciones) | [SSD-MAIL-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-MAIL-001_Correo_de_Plataforma_v0.1.md) (SSD v0.11, sin esqueleto `ssd-modulo`) | Plataforma | Base | 🟧 | APROBADAS 2026-12-29 y 2026-12-30 (D-MAIL-01..19) | IMPLEMENTED (fases 1 a 7: bandeja, editor, borradores, adjuntos, plantillas, envíos masivos, bienvenida y serie, Papelera, etiquetas, filtros, aperturas y clics) | P2 | **Pendiente del Owner, sin código:** (1) activar en Resend el seguimiento de aperturas y clics del dominio de envíos masivos y sumar `email.opened` y `email.clicked` al webhook (D-MAIL-19, BR-MAIL-054); hasta entonces no se cuenta nada. (2) Sumar `novedades.wapsell.com` a `PLATFORM_MAIL_DOMAIN` y crear el buzón `hola@novedades.wapsell.com`. (3) Rotar `RESEND_INBOUND_WEBHOOK_SECRET` | #804, #806, #809, #812, #814, #817, #825, #829, #830 |
| M44 | Buscador único (búsqueda, filtros y piezas iguales en todas las pantallas) | [SSD-SRC-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-SRC-001_Buscador_Unico_v0.1.md) (SSD v0.1, sin esqueleto `ssd-modulo`: transversal) | Ambos | Base | 🟧 | APROBADAS D-SRC-01..07 (2026-12-30) | IN_PROGRESS (etapa 1, base y Productos, en #850, corrección en #878; etapa 2, resto de inventario, en #911; etapa 3, Compras y Ventas, escrita) | P1 | Etapa 3: publicar Compras y Ventas | #850, #878, #911 |
| M45 | Finanzas (ingresos y egresos por cuenta, estado de resultados, balance, flujo de fondos y valuación) | [SSD-FIN-001](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-FIN-001_Finanzas_Ingresos_Egresos_Valuacion_v0.1.md) (SSD v0.2, + 2 BPMN) | Panel | Base | 🟩 | APROBADAS 2027-01-01 (D-FIN-01..16: 07 B costo de reposición, 16 C solo el Owner, resto A) | NOT_STARTED (antes de la fase 1 se publicó «Ingresos y gastos», OR-B4-083, en #884, con los ingresos anteriores a Wapsell ya cargados) | P2 | Fase 1: categorías en los gastos de caja | #874, #884 |

## Documentos sin fila propia

Tienen SSD y código, pero no un número de módulo. Falta decidir si llevan fila o si se siguen dentro del módulo que amplían.

| Documento | Amplía | Estado | PRs |
|---|---|---|---|
| SSD-SUC-001 Multisucursal | M30, M07, M10 | Etapa 1 en producción (sucursales y alcance de las personas). Faltan cajas y stock por sucursal: hasta entonces no se abre una segunda | #890, #891, #902 |
| SSD-PINV-001 Separar Productos e Inventario | M10, M11 | Fase 1 en producción | #869, #885, #887 |
| SSD-CAT-FOTO-001 Fotos de productos | M11 | Galería, sin fondo, ajuste y estilo en producción | #861, #862, #865 a #867 |
| SSD-CTA-001 Cuenta corriente | M19, M33 | En producción | #868, #870, #871 |
| SSD-RNT-001 Rentabilidad e ingresos recurrentes | M27, M29 | En producción; D-RNT-01..05 PENDIENTES | #880 |
| [SSD-IAM-004](../../06-SPECIFICATIONS/DRAFTS/DOMAIN-SPECS/SSD-IAM-004_Roles_Permisos_y_Perfiles_v0.1.md) Roles, permisos y perfiles | M02 | SSD v0.1 en DRAFT. Describe lo que ya está en producción (56 permisos, 8 roles, 21 perfiles, varios por persona); D-IAM4-01..13 PENDIENTES | #863, #894, #899, #921 |

## Postergados (fuera del backlog por ahora)

Comunidades, compras grupales, asistente IA y predicción, motor de recomendación. Ver el plan maestro, §2.4.

## Limitaciones

- Los estados de implementación de A1–A4 resumen los PRs conocidos. **Hay que verificarlos contra el código** cuando se trabaje cada módulo.
- A4 Compras: el nivel 🟩 se infiere del tamaño del documento y de su carpeta BPMN. El estado de sus decisiones no se revisó.
- `IMPLEMENTED (AS-IS)` quiere decir que existe código en producción. No quiere decir que cumpla el TO-BE de su SPEC.
