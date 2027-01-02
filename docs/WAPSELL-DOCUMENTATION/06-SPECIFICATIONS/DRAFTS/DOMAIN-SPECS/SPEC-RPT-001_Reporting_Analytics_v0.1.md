# SSD-RPT-001 — Reportes: lo vendido neto y quién hizo qué

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-RPT-001. El archivo conserva el nombre `SPEC-RPT-001_Reporting_Analytics_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.3 (decisiones aprobadas) — sucede a 0.2 |
| Estado | **DRAFT**. Decisiones nuevas D-RPT-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: OR-B4-036 («vendido» = todo, neto), OR-B4-041 (auditoría del negocio: quién ve, 5 años, CSV), OR-B4-056 (el pedido entregado no se cuenta dos veces), D-SAL-14 (indicadores y alertas del proceso, nunca sobre personas, con candado técnico), D-CASH-20 C, ADR-013, ADR-015, ADR-DAT-019 (cliente del sistema solo en archivos listados) |
| Fecha | 2026-12-19 |
| Dominio | Reporting & Analytics |
| Se usa en | **Panel** del negocio (Reportes y Auditoría) |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | SAL (ventas y pagos), ORD (pedidos), PAY (reembolsos), auditoría (`AuditLog` y su catálogo), IAM (rol y permisos), contexto del negocio |
| AS-IS verificado | `origin/main` `26c3d9f`, 2026-12-19 |
| BPMN | [`SSD-RPT-001-bpmn/`](SSD-RPT-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual (ReportDefinition, MetricDefinition, Dashboard, ReadModel, Aggregation, ExportJob) |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (resumen del período con la definición de OR-B4-036, indicadores y alertas del mostrador de D-SAL-14, auditoría del negocio de OR-B4-041 con descarga CSV, código de métricas y analítica que no está montado), 4 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-RPT-01..09` |
| 0.3 | 2026-12-28 | El Owner aprueba D-RPT con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO (o FUERA DEL MVP, DESCARTADO o EXISTENTE donde la opción lo dice) |

## 2. Resumen ejecutivo

Reportes responde dos preguntas del dueño: **cuánto vendí de verdad en un período** y **quién hizo qué en mi negocio**.

Analogía: es el cuaderno de cierre de mes más el libro de actas. El cuaderno suma lo vendido y resta lo devuelto; el libro anota cada cambio importante y nadie puede borrarlo.

Dónde está hoy (verificado en `26c3d9f`):
- **Resumen del período** (`GET /reportes/resumen`, `REPORTS_VIEW`: Owner y Admin): vendido = ventas de mostrador no anuladas + pedidos de la tienda pagados o entregados, no cancelados ni rechazados; devoluciones = reembolsos hechos o a hacer a mano, incluido el crédito usado en cambios; neto = vendido − devoluciones (OR-B4-036). Trae ticket promedio, comparación con el período anterior del mismo largo, por día, por canal, por medio de pago, los 10 productos más vendidos y por hora. Días de Argentina; hasta 366 días.
- **Cómo viene el mostrador** (D-SAL-14): anuladas, descuentos manuales y autorizados, ventas con saldo y con saldo de más de 7 días, con alertas en palabras. Un candado (`assertNoPersonDimension`) rechaza cualquier reporte que agrupe por personas.
- **Auditoría del negocio** (`/auditoria`, OR-B4-041): el Owner ve todo y descarga CSV (hasta 5.000 filas, la descarga queda registrada); los demás ven solo lo suyo. Filtros por fechas, persona (solo Owner) y tema; detalle con lo que cambió campo por campo y secretos ocultos.
- **Código que parece activo y no lo está:** `src/metrics/`, `src/analytics/` y `src/admin/` no los importa ningún módulo, así que sus endpoints no existen en la API. `/audit-logs` (`AuditModule`) sí está montado, pero ni la App ni las pruebas de integración lo usan.
- **Huecos:** el resumen y la auditoría leen con el cliente del sistema (no limitado a un negocio) y filtran por negocio a mano; la limpieza a 5 años existe pero no se programa; no hay descarga del resumen; no hay reportes de stock, compras ni caja.

## 3. Contexto del negocio

El dueño de un almacén mira Reportes para saber si la semana fue buena y cuánto entró por cada medio de pago, y mira Auditoría cuando algo no le cierra (un precio que cambió, una diferencia de caja). OR-B4-036 fijó qué cuenta como vendido porque los `/metrics/*` viejos mezclaban fuentes y nunca restaban devoluciones.

## 4. Problema y objetivos

| Problema | Objetivo |
|---|---|
| Código de métricas y analítica que nadie monta y confunde | Retirarlo o decidir qué se rescata (D-RPT-01) |
| Dos APIs de auditoría (`/auditoria` y `/audit-logs`) | Una sola (D-RPT-02) |
| Lectura con el cliente del sistema | Leer con el cliente con RLS del negocio (D-RPT-08) |
| La retención de 5 años no corre | Programarla (D-RPT-03) |
| Solo hay reporte de ventas | Sumar caja, stock y compras sin un motor genérico (D-RPT-05) |
| No se puede llevar el resumen a una planilla | Descarga CSV (D-RPT-04) |

## 5. Alcance funcional y exclusiones

**Incluye:**
- Resumen del período con su definición de vendido (EXISTENTE).
- Indicadores y alertas del proceso de venta de mostrador (EXISTENTE).
- Auditoría del negocio: lista, detalle y descarga (EXISTENTE).
- Reportes de caja, stock y compras (PROPUESTO, D-RPT-05).
- Descarga del resumen (PROPUESTO, D-RPT-04).

**Excluye:**
- Libro IVA ventas y comprobantes: son de Facturación (SPEC-BIL-001); Reportes enlaza, no recalcula (D-RPT-07).
- Event logs y minería de procesos: son de Process Intelligence (SSD-PI-001).
- Métricas de toda la plataforma (Plataforma → Inicio, Uso, Actividad, Rendimiento): son de SPEC-PLT-001.
- Rankings de personas (D-SAL-14, D-CASH-20).

## 6. Actores, roles y permisos

| Actor | Qué hace | Permiso | Estado |
|---|---|---|---|
| Owner | Reportes; toda la auditoría; descarga CSV | `REPORTS_VIEW`, `AUDIT_VIEW_ALL` | EXISTENTE |
| Admin | Reportes; su propia auditoría | `REPORTS_VIEW`, `AUDIT_VIEW_OWN` | EXISTENTE |
| Vendedor, Gestor de stock, Repartidor | Su propia auditoría | `AUDIT_VIEW_OWN` | EXISTENTE |
| Owner o Admin | Descargar el resumen | `REPORTS_VIEW` | PROPUESTO (D-RPT-04) |

El controlador vuelve a verificar el permiso contra la matriz de roles para que valga en cualquier modo de autorización (`reports.controller.ts`, `auditoria.controller.ts`). En el menú del panel, Reportes es solo para Owner y Admin; Auditoría aparece para todos (`AppShell.tsx:166-167`).

## 7. Contexto del dominio y DDD

Reportes es un dominio **de lectura**: su lenguaje es período, vendido, devuelto, neto, canal, medio, alerta y entrada de auditoría. No escribe datos de negocio. Su única escritura es la entrada `AUDITORIA_EXPORTADA` al descargar. Es dueño de las **definiciones** (qué cuenta como vendido) y de las vistas, no de las ventas ni de los pagos.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  SAL["Ventas (SAL)"] -- "Venta, VentaItem, Pago" --> RPT["Reportes"]
  ORD["Pedidos (ORD)"] -- "Pedido, PedidoItem, Pago" --> RPT
  PAY["Pagos (PAY)"] -- "Reembolso" --> RPT
  AUD["Auditoría (catálogo y AuditLog)"] -- "entradas" --> RPT
  IAM["IAM"] -- "rol y permisos" --> RPT
  BIL["Facturación (BIL)"] -. "libro IVA (PROPUESTO, enlace)" .-> RPT
  PI["Process Intelligence"] -. "hallazgos (PROPUESTO)" .-> RPT
```

Relación: Reportes es **conformista** con SAL, ORD y PAY (lee sus tablas). La auditoría es una capacidad compartida (ADR-014): cada dominio escribe con `recordAudit` en su transacción y Reportes la muestra.

## 9. Dependencias con otros dominios

| Dominio | Qué lee | Para qué | Estado |
|---|---|---|---|
| SAL | `Venta` (no anulada, sin pedido), `VentaItem`, `Pago` aprobado, `Autorizacion` de `ventas.descuentoSobreTope` | Vendido, productos, medios, indicadores | EXISTENTE |
| ORD | `Pedido` (pagado o entregado, no cancelado ni rechazado), `PedidoItem` | Vendido online | EXISTENTE |
| PAY | `Reembolso` en `EXITO` o `PENDIENTE_MANUAL` | Devoluciones | EXISTENTE |
| Auditoría | `AuditLog` con usuario | Lista, detalle, CSV | EXISTENTE |
| IAM | Rol canónico del miembro | Permisos | EXISTENTE |
| BIL | Comprobantes autorizados | Enlace al libro IVA | PROPUESTO (D-RPT-07) |
| CASH, INV, PROC | Turnos, stock, compras | Reportes nuevos | PROPUESTO (D-RPT-05) |

## 10. Glosario

| Término | Significado |
|---|---|
| Vendido | Ventas de mostrador no anuladas + pedidos pagados o entregados, no cancelados ni rechazados, por su total guardado (OR-B4-036) |
| Devoluciones | Reembolsos hechos o a hacer a mano, incluido el crédito usado en un cambio |
| Neto | Vendido − devoluciones |
| Crédito de cambio | Medio `cambio`: se cuenta como vendido en la venta nueva, no como dinero que entra |
| Período anterior | El período inmediatamente previo del mismo largo |
| Alerta del proceso | Frase sobre cómo vino el mostrador, nunca sobre una persona (D-SAL-14) |
| Tema | Grupo de la auditoría: ventas, pedidos, devoluciones, precios, stock, caja, equipo, negocio, accesos, Wapsell, otros |

## 11. Procesos AS-IS

| ID | Proceso | Pasos | Estado |
|---|---|---|---|
| P-RPT-01 | Ver el resumen del período | Elegir período (chips o fechas) → validar fechas y largo → sumar período y período anterior → armar por día, canal, medio, producto y hora → indicadores y alertas → candado contra personas → pantalla | EXISTENTE |
| P-RPT-02 | Consultar la auditoría | Filtrar por fechas, tema y (solo Owner) persona → página de 50 → detalle con cambios y secretos ocultos | EXISTENTE |
| P-RPT-03 | Descargar la auditoría | Owner → mismos filtros → CSV de hasta 5.000 filas con BOM para Excel → queda registrada `AUDITORIA_EXPORTADA` | EXISTENTE |
| P-RPT-04 | Retención de la auditoría | `cleanupOldLogs` borra lo de más de 5 años | EXISTENTE sin programar |

Detalles verificados:
- El pedido entregado también genera una venta (OR-B4-056); el resumen excluye esas ventas (`pedidoId: null`) para no contar dos veces (`reports.service.ts`).
- Un pedido rechazado se reembolsó como uno cancelado y no cuenta (P04-V03).
- Los canales se traducen: mostrador, mayorista, online para ventas; mensajes, tienda online, WhatsApp para pedidos.
- El CSV de auditoría neutraliza fórmulas (texto que empieza con `=`, `+`, `-` o `@`).

## 12. Procesos TO-BE

| ID | Proceso | Cambio | Decisión |
|---|---|---|---|
| P-RPT-01 | Resumen | Lee con el cliente con RLS del negocio | D-RPT-08 |
| P-RPT-04 | Retención | Corre sola cada mes | D-RPT-03 |
| P-RPT-05 | Descargar el resumen | CSV del mismo período, Owner y Admin | D-RPT-04 |
| P-RPT-06 | Reportes de operación | Caja, stock y compras como pestañas, cada uno con la definición de su dominio | D-RPT-05 |
| P-RPT-07 | Libro IVA | Enlace a la vista de Facturación | D-RPT-07 |

## 13. Catálogo de procesos y subprocesos

| ID | Nombre | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-RPT-01 | Resumen del período | Abrir Reportes | Totales, comparación, series y alertas | EXISTENTE |
| P-RPT-01.1 | Validar el período | P-RPT-01 | Rango [desde, hasta+1) en hora de Argentina, máx. 366 días | EXISTENTE |
| P-RPT-01.2 | Indicadores del mostrador | P-RPT-01 | `proceso` y `alertas` | EXISTENTE |
| P-RPT-02 | Lista de auditoría | Abrir Auditoría | Página de 50 | EXISTENTE |
| P-RPT-02.1 | Detalle | Abrir una entrada | Cambios campo por campo | EXISTENTE |
| P-RPT-03 | Descarga de auditoría | Botón del Owner | CSV | EXISTENTE |
| P-RPT-04 | Retención | Horario | Borrado de más de 5 años | EXISTENTE sin programar |
| P-RPT-05 | Descarga del resumen | Botón | CSV | PROPUESTO |
| P-RPT-06 | Reportes de operación | Pestaña | Resumen por dominio | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Actor | Principal | Alternativos |
|---|---|---|---|---|
| CU-RPT-01 | Ver cómo fue la semana | Owner o Admin | Elige «7 días» y ve neto, ticket y comparación | Fechas inválidas: «Las fechas van como AAAA-MM-DD.»; más de 366 días: rechazo |
| CU-RPT-02 | Ver por qué medio entró la plata | Owner o Admin | Ve «Cobrado por medio de pago» sin el crédito de cambio | Sin cobros: lista vacía |
| CU-RPT-03 | Encontrar quién cambió un precio | Owner | Filtra el tema «Productos y precios» y abre la entrada | Admin: solo ve lo suyo |
| CU-RPT-04 | Llevarse la auditoría a Excel | Owner | Descarga el CSV | Más de 5.000 filas: se corta y avisa (`X-Recortado`) |
| CU-RPT-05 | Ver alertas del mostrador | Owner o Admin | Ve «Se anuló el 8 % de las ventas…» | Poco volumen: sin alertas |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterio |
|---|---|---|
| HU-RPT-01 | Como dueño quiero saber cuánto vendí neto en un período | Vendido, devoluciones y neto siguen OR-B4-036; el pedido entregado no se cuenta dos veces (EXISTENTE) |
| HU-RPT-02 | Como dueño quiero ver si el mostrador anda bien sin que eso se use para juzgar a alguien | Las alertas hablan del proceso y el reporte no puede agrupar por persona (EXISTENTE) |
| HU-RPT-03 | Como dueño quiero saber quién hizo qué y no poder borrarlo | La auditoría no se edita ni se borra desde la App y se guarda 5 años (EXISTENTE; la limpieza no corre, D-RPT-03) |
| HU-RPT-04 | Como dueño quiero llevarme el resumen a una planilla | Descargo un CSV del período (D-RPT-04) |
| HU-RPT-05 | Como dueño quiero ver la caja y el stock del mes en Reportes | Pestañas Caja y Stock con la definición de cada dominio (D-RPT-05) |

## 16. Reglas de negocio

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-RPT-001 | Vendido = ventas de mostrador no anuladas + pedidos pagados o entregados, no cancelados ni rechazados, por su total guardado | OR-B4-036, `reports.service.ts` | EXISTENTE |
| BR-RPT-002 | La venta que nace de un pedido entregado no se cuenta: ya cuenta el pedido | OR-B4-056 | EXISTENTE |
| BR-RPT-003 | Devoluciones = reembolsos en `EXITO` o `PENDIENTE_MANUAL`, incluido el crédito de cambio | OR-B4-036 | EXISTENTE |
| BR-RPT-004 | El crédito de cambio no suma a «cobrado por medio» | OR-B4-035 regla 2, `EXCHANGE_METHOD` | EXISTENTE |
| BR-RPT-005 | Los días son de Argentina y el período tiene como máximo 366 días | `reports.service.ts` | EXISTENTE |
| BR-RPT-006 | La comparación es con el período anterior del mismo largo | OR-B4-036 | EXISTENTE |
| BR-RPT-007 | Ningún reporte agrupa ni nombra personas; si lo intenta, la API lo rechaza | D-SAL-14 C, `process-indicators.ts` | EXISTENTE |
| BR-RPT-008 | Las alertas piden volumen mínimo: 3 anuladas y más del 5 %; 3 descuentos autorizados y más del 10 %; saldo de más de 7 días | `processAlerts` | EXISTENTE |
| BR-RPT-009 | Solo el Owner ve la auditoría de todo el negocio y la descarga; los demás ven lo suyo | OR-B4-041 | EXISTENTE |
| BR-RPT-010 | Los secretos (contraseñas, hashes, tokens, claves) nunca se muestran | OR-B4-041, `redact` | EXISTENTE |
| BR-RPT-011 | Cada descarga de auditoría queda registrada | OR-B4-041, `AUDITORIA_EXPORTADA` | EXISTENTE |
| BR-RPT-012 | La auditoría se guarda 5 años y la App nunca la edita ni la borra | OR-B4-041 | EXISTENTE (limpieza sin programar) |
| BR-RPT-013 | Reportes muestra la cifra del dominio dueño; no redefine su semántica | SPEC-RPT-001 v0.1 §11 | PROPUESTO para los reportes nuevos |

## 17. Validaciones y excepciones

| Situación | Respuesta | Estado |
|---|---|---|
| Fecha que no es AAAA-MM-DD | 400 «Las fechas van como AAAA-MM-DD.» | EXISTENTE |
| Hasta antes que desde | 400 «El período no es válido.» | EXISTENTE |
| Más de 366 días | 400 con el máximo | EXISTENTE |
| Rol sin `REPORTS_VIEW` | 403; la pantalla dice que es para Owner y administradores | EXISTENTE |
| Día que no existe en auditoría (2026-02-30) | Se rechaza | EXISTENTE |
| Admin filtra por otra persona | 403 (`AUDIT_VIEW_ALL`) | EXISTENTE |
| Descarga de más de 5.000 filas | Se corta y lo indica en la cabecera `X-Recortado` | EXISTENTE |
| Un reporte con una clave de persona | Error del candado antes de salir de la API | EXISTENTE |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class ResumenDelPeriodo {
    desde
    hasta
    vendido
    devoluciones
    neto
    operaciones
    ticketPromedio
  }
  class PeriodoAnterior {
    neto
    operaciones
    variacion
  }
  class ProcessFacts {
    ventas
    anuladas
    descuentosManuales
    descuentosAutorizados
    conSaldo
    conSaldoViejo
  }
  class ProcessAlert {
    codigo
    mensaje
  }
  class EntradaDeAuditoria {
    id
    fecha
    tema
    accion
    persona
    cambios
  }
  ResumenDelPeriodo "1" --> "1" PeriodoAnterior
  ResumenDelPeriodo "1" --> "1" ProcessFacts
  ResumenDelPeriodo "1" --> "*" ProcessAlert
```

Son respuestas calculadas, no tablas (EXISTENTE). Los agregados de v0.1 (`ReportDefinition`, `MetricDefinition`, `Dashboard`, `ReadModel`, `Aggregation`, `ExportJob`) quedan DESCARTADOS (D-RPT-05 A y D-RPT-06 A, aprobadas 2026-12-28: cada dominio expone su resumen y se calcula al vuelo).

## 19. Modelo de datos conceptual y lógico

- **Hoy:** Reportes no tiene tablas propias. Todo se calcula al consultar.
- **`AuditLog`** (capacidad compartida): `businessId`, `usuarioId`, `fechaHora`, `accion`, `entidadAfectada`, `entidadId`, `valoresAnteriores`, `valoresPosteriores`, `motivo`, `autorizacionId`, `ventaId`, `createdAt`.
- **`AnalyticsEvent`** existe en el schema y lo escribe `event-tracking.service.ts`, pero ese servicio no está montado (D-RPT-01).
- **Propuesto:** ninguna tabla nueva mientras se calcule al vuelo (D-RPT-06).

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  VENTA ||--o{ VENTA_ITEM : tiene
  VENTA ||--o{ PAGO : cobra
  PEDIDO ||--o{ PEDIDO_ITEM : tiene
  PEDIDO ||--o{ PAGO : cobra
  REEMBOLSO }o--|| EMPRESA : del
  AUDIT_LOG }o--|| EMPRESA : del
  AUDIT_LOG }o--o| USUARIO : hizo
  AUDIT_LOG }o--o| AUTORIZACION : con
```

| Fuente | Campos que usa Reportes | Para qué |
|---|---|---|
| `Venta` | `total`, `canal`, `estado`, `pedidoId`, `createdAt` | Vendido de mostrador |
| `VentaItem`, `PedidoItem` | `productoId`, `cantidad`, `precioUnitario`, `descuentoItem`, `descuentoFidelizacionPorcentaje`, nombre del producto | Productos más vendidos |
| `Pedido` | `total`, `canalOrigen`, `estado`, `createdAt` | Vendido online |
| `Pago` | `medio`, `monto`, `estado` | Cobrado por medio; saldos |
| `Reembolso` | `montoActual`, `estado`, `createdAt` | Devoluciones |
| `Autorizacion` | `operacion = ventas.descuentoSobreTope`, `fechaAutorizacion` | Descuentos autorizados |
| `AuditLog` | todos | Auditoría |

## 21. Estados y transiciones

### 21.1 Consulta del resumen

```mermaid
stateDiagram-v2
  [*] --> Validando
  Validando --> Rechazada: fechas o largo inválidos
  Validando --> SinPermiso: sin REPORTS_VIEW
  Validando --> Calculando
  Calculando --> Bloqueada: el candado encuentra una clave de persona
  Calculando --> Lista
  Rechazada --> [*]
  SinPermiso --> [*]
  Bloqueada --> [*]
  Lista --> [*]
```

### 21.2 Entrada de auditoría

```mermaid
stateDiagram-v2
  [*] --> Escrita: en la misma transacción del cambio
  Escrita --> Exportada: aparece en una descarga
  Escrita --> Vencida: más de 5 años (limpieza sin programar)
  Exportada --> Vencida
  Vencida --> [*]
```

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Reportes — contexto
  Person(owner, "Owner")
  Person(admin, "Admin")
  Person(equipo, "Equipo", "Vendedor, Gestor, Repartidor")
  System(sys, "Wapsell", "Panel y API")
  Rel(owner, sys, "Reportes, auditoría completa y CSV")
  Rel(admin, sys, "Reportes y su auditoría")
  Rel(equipo, sys, "Su auditoría")
```

```mermaid
C4Container
  title Reportes — contenedores
  Container(panel, "Panel", "Remix", "reportes, auditoria, auditoria.$id, auditoria.exportar")
  Container(api, "API", "NestJS", "ReportsModule, AuditoriaModule")
  ContainerDb(db, "PostgreSQL", "Prisma", "Venta, Pedido, Pago, Reembolso, AuditLog")
  Rel(panel, api, "Bearer, rol del negocio")
  Rel(api, db, "Cliente del sistema filtrado por negocio (D-RPT-08)")
```

```mermaid
C4Component
  title Reportes — componentes
  Container_Boundary(api, "API") {
    Component(rc, "ReportsController", "/reportes/resumen", "REPORTS_VIEW")
    Component(rs, "ReportsService", "Servicio", "Totales, series, comparación")
    Component(pi, "process-indicators", "Funciones", "Indicadores, alertas y candado")
    Component(ac, "AuditoriaController", "/auditoria", "AUDIT_VIEW_OWN y ALL")
    Component(as, "AuditoriaService", "Servicio", "Lista, detalle, CSV")
    Component(cat, "audit-catalog", "Funciones", "recordAudit, temas, redact")
  }
  Rel(rc, rs, "")
  Rel(rs, pi, "")
  Rel(ac, as, "")
  Rel(as, cat, "")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `ReportsController`, `ReportsService` | `reports/*` (302 líneas el servicio) | EXISTENTE; usa el cliente del sistema (en la lista de ADR-DAT-019) |
| Indicadores y candado | `reports/process-indicators.ts` | EXISTENTE |
| `AuditoriaController`, `AuditoriaService` | `auditoria/*` | EXISTENTE; usa el cliente del sistema |
| Catálogo de acciones | `auditoria/audit-catalog.ts` (`recordAudit`, 11 temas) | EXISTENTE |
| `AuditModule` (`/audit-logs`, `AuditService`, `AuditReportingService`) | `audit/*` | EXISTENTE montado, sin uso en la App ni en integración; `cleanupOldLogs` sin programar | DEPRECADO propuesto (D-RPT-02) |
| `MetricsModule` (`/metrics/*`, cohortes) | `metrics/*` (1.319 líneas) | No montado | DEPRECADO propuesto (D-RPT-01) |
| `AnalyticsModule` (`/analytics/*`, `AnalyticsEvent`) | `analytics/*` (1.350 líneas) | No montado | DEPRECADO propuesto (D-RPT-01) |
| `AdminModule` (`dashboard.controller.ts` con `REPORTS_VIEW`, dos `.bak`) | `admin/*` | No montado | DEPRECADO propuesto (D-RPT-01) |

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE

| Método | Ruta | Permiso | Respuesta |
|---|---|---|---|
| GET | `/reportes/resumen?desde&hasta` | `REPORTS_VIEW` (`metrics.read`) | `desde`, `hasta`, `vendido`, `devoluciones`, `neto`, `operaciones`, `ticketPromedio`, `anterior{neto, operaciones, variacion}`, `porDia[]`, `porCanal[]`, `porMedio[]`, `productos[10]`, `porHora[24]`, `proceso`, `alertas[]` |
| GET | `/reportes/ingresos-y-gastos?desde&hasta` | Rol `OWNER` | OR-B4-083: `ingresos`, `gastos`, `diferencia`, `porDia`, `ingresosPor`, `gastosPor`, `salidas`, `aparte{puesto, retirado}`, `comprasSinPagar`, `diasDePlanilla` |
| POST | `/reportes/ingresos-y-gastos/gastos` | Rol `OWNER` | OR-B4-083: `categoria`, `monto`, `fecha?`, `nota?`, `idempotencyKey?`. Errores `FECHA_INVALIDA`, `FECHA_FUTURA` |
| POST | `/reportes/ingresos-y-gastos/gastos/:id/anular` | Rol `OWNER` | OR-B4-083: `motivo`. Errores `GASTO_NO_ENCONTRADO`, `GASTO_YA_ANULADO` |
| GET | `/auditoria?desde&hasta&usuarioId&tema&page` | `AUDIT_VIEW_OWN` (persona: `AUDIT_VIEW_ALL`) | Página de 50, total, personas para el filtro |
| GET | `/auditoria/exportar` | `AUDIT_VIEW_ALL` | CSV con cabeceras `X-Filas` y `X-Recortado` |
| GET | `/auditoria/:id` | `AUDIT_VIEW_OWN` | Entrada con cambios, secretos ocultos |
| GET | `/audit-logs`, `/audit-logs/:id`, `/audit-logs/summary/aggregates`, `/audit-logs/usuario/:userId` | `AUDIT_VIEW_OWN` o `ALL` | Sin uso conocido (D-RPT-02) |

### 24.2 PROPUESTO

| Método | Ruta | Para qué | Decisión |
|---|---|---|---|
| GET | `/reportes/resumen/exportar?desde&hasta` | CSV del resumen | D-RPT-04 |
| GET | `/reportes/caja`, `/reportes/stock`, `/reportes/compras` | Reportes de operación | D-RPT-05 |

## 25. Eventos de dominio e integración

Reportes no publica eventos (EXISTENTE). Escribe una sola acción de auditoría: `AUDITORIA_EXPORTADA`. Consume, cuando exista el outbox de D2, los hechos que necesite para agregados (PROPUESTO, D-RPT-06). Los nombres `REPORT_GENERATED`, `EXPORT_REQUESTED` y `AGGREGATION_REFRESHED` de v0.1 quedan sin uso mientras no haya trabajos en segundo plano.

## 26. Arquitectura frontend

| Ruta | Para qué | Marco `panel-layout` | Estado |
|---|---|---|---|
| `_business.panel.reportes.tsx` (244 líneas) | Resumen del período | Encabezado propio, tabs de sección, KPIs y filtro de período; sin `PageHeader` ni paginación | EXISTENTE (🟥 en el roadmap) |
| `_business.panel.auditoria.tsx` (118) | Lista de auditoría | Encabezado propio, tabs, filtros, paginación propia | EXISTENTE |
| `_business.panel.auditoria_.$id.tsx` (93) | Detalle | `PageHeader` | EXISTENTE |
| `_business.panel.auditoria_.exportar.tsx` (10) | Descarga | — | EXISTENTE |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Sec["Panel · sección Reportes"]
    V01["RPT-V01 Reportes"]
    V02["RPT-V02 Auditoría"]
    V03["RPT-V03 Detalle de auditoría"]
    V04["RPT-V04 Reportes de operación (PROPUESTO)"]
  end
  V01 <--> V02
  V02 --> V03
  V01 -. "D-RPT-05" .-> V04
  V02 -- "Descargar CSV (Owner)" --> CSV["auditoria.csv"]
```

### 27.2 Flujo de navegación

```mermaid
flowchart LR
  A["Menú Reportes"] --> B{"¿Owner o Admin?"}
  B -- No --> C["Auditoría propia"]
  B -- Sí --> D["RPT-V01 con los últimos 7 días"]
  D --> E["Cambiar período"]
  D --> F["RPT-V02 Auditoría"]
  F --> G["RPT-V03 Detalle"]
```

### 27.3 User journey

```mermaid
journey
  title Cierre de mes del dueño
  section Mirar
    Abre Reportes y elige el mes: 4: Dueño
    Compara con el mes anterior: 4: Dueño
  section Entender
    Ve una alerta de anulaciones: 3: Dueño
    Busca en Auditoría las ventas anuladas: 3: Dueño
  section Guardar
    Descarga la auditoría en CSV: 4: Dueño
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V01["RPT-V01 Reportes"]
    P["Chips de período y fechas"] --> K["KPIs: neto, vendido, devoluciones, ticket"]
    K --> S["Por día, canal, medio, productos"]
    S --> M["Cómo viene el mostrador"]
  end
  P -- "GET /reportes/resumen" --> API["API"]
  subgraph V02["RPT-V02 Auditoría"]
    F["Filtros"] --> L["Lista de 50"] --> X["Descargar CSV"]
  end
  F -- "GET /auditoria" --> API
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> ConDatos
  Cargando --> SinMovimientos: período sin ventas
  Cargando --> Error: fechas inválidas
  Cargando --> SinPermiso: 403
  ConDatos --> ConAlertas: hay alertas del mostrador
```

### RPT-V01 — Reportes

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/reportes?periodo=` o `?desde&hasta` |
| KPIs | Neto del período, vendido, devoluciones, operaciones y ticket promedio, con la variación contra el período anterior |
| Bloques | Vendido por día (gráfico con tabla), por canal, cobrado por medio de pago, productos más vendidos, cómo viene el mostrador |
| Permiso | `REPORTS_VIEW` |
| Marco | D-RPT-09 |

### RPT-V02 — Auditoría

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/auditoria` |
| Filtros | Desde, hasta, tema; persona solo para el Owner |
| Listado | Más nuevo primero, 50 por página |
| Acción | Descargar CSV (solo Owner) |

### RPT-V03 — Detalle de auditoría

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/auditoria/:id` |
| Contenido | Quién, cuándo, tema, acción, cambios campo por campo, motivo; secretos ocultos |

### RPT-V04 — Reportes de operación (PROPUESTO)

| Atributo | Especificación |
|---|---|
| Contenido | Pestañas Caja, Stock y Compras con el resumen de cada dominio |
| Regla | BR-RPT-013 |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Reportes ya muestra indicadores del proceso de venta de mostrador (D-SAL-14). Procesos PI de Reportes: `RPT.CONSULTA` (caso: una consulta del resumen) y `RPT.DESCARGA` (caso: una descarga de auditoría, ya auditada).

### 28.B Contrato canónico

`tenant_id` = negocio; `actor_id` = usuario; `result` = `OK`, `RECHAZADA`, `SIN_PERMISO`, `RECORTADA`; `source` = `api.reportes`, `api.auditoria`.

### 28.C Análisis

- Uso de Reportes por negocio (cuántos lo abren) para priorizar reportes nuevos.
- Alertas del mostrador más frecuentes.

### 28.D Data Mining

Ninguno propio. Los hallazgos de PI (SSD-PI-001) se mostrarían en Reportes cuando existan.

### 28.E Process Mining

No aplica a la consulta. La auditoría es fuente del log de pedidos de PI.

### 28.F Visualización

Las propias vistas RPT-V01..V04.

### 28.G Gobierno de datos

Sin personas en los reportes (BR-RPT-007). La auditoría sí nombra personas porque ese es su fin, y solo el Owner ve las de otros. Retención 5 años (BR-RPT-012).

## 29. Seguridad y aislamiento multi-tenant

- Hoy `ReportsService` y `AuditoriaService` usan el cliente del sistema (`wapsell_system`, no limitado a un negocio) y ponen `businessId` en cada consulta a mano; están en la lista de ADR-DAT-019, que «solo se achica» (D-RPT-08).
- El negocio sale del contexto del usuario autenticado, nunca de un parámetro.
- El permiso se verifica dos veces: decorador y matriz de roles en el controlador.
- El CSV neutraliza fórmulas y oculta secretos.

## 30. Integridad transaccional y concurrencia

- El resumen lee sin transacción: con ventas entrando, una consulta puede no incluir la última (aceptable para un reporte).
- Cada entrada de auditoría se escribe en la misma transacción que el cambio que describe (OR-B4-041).
- La descarga y su registro no van en una transacción: `exportCsv` lee las entradas y después escribe `AUDITORIA_EXPORTADA` con `recordAudit`.

## 31. Auditoría y trazabilidad

Reportes **es** la vista de la auditoría. Pendientes de OR-B4-041 según el registro: descuentos, conexión y desconexión de Mercado Pago, ingresos fallidos y alertas sobre la auditoría. El catálogo ya incluye ajustes de stock (`STOCK_AJUSTE`), tope de descuento (`VENTAS_TOPE_DESCUENTO`) y MFA (A verificar qué falta de lo pendiente).

## 32. Observabilidad y métricas

| Métrica | Estado |
|---|---|
| Duración de `/reportes/resumen` | EXISTENTE en la página Rendimiento de Plataforma (métricas por ruta) |
| Descargas de auditoría | EXISTENTE (entradas `AUDITORIA_EXPORTADA`) |
| Descargas recortadas | PROPUESTO |

## 33. Requisitos no funcionales

| ID | Requisito | Valor |
|---|---|---|
| NFR-RPT-01 | Resumen de 30 días | p95 menor a 1 s (PROPUESTO; hoy sin medir por separado) |
| NFR-RPT-02 | Período máximo | 366 días (EXISTENTE) |
| NFR-RPT-03 | Descarga | Hasta 5.000 filas (EXISTENTE) |
| NFR-RPT-04 | Privacidad | Sin dimensión de persona en reportes (EXISTENTE) |
| NFR-RPT-05 | Retención de auditoría | 5 años (EXISTENTE la regla, sin programar) |

## 34. Testing y estrategia QA

| Prueba | Qué cubre | Estado |
|---|---|---|
| `test/integration/p9-3-reportes.integration-spec.ts` (4) | Definición de vendido y devoluciones | EXISTENTE |
| `reports/process-indicators.spec.ts` (3) | Alertas y candado contra personas | EXISTENTE |
| `test/integration/p15-1-auditoria.integration-spec.ts` (7) | Quién ve qué, detalle, CSV | EXISTENTE |
| `auditoria/product-audit.spec.ts` | Entrada de una edición de producto | EXISTENTE |
| `audit/*.spec.ts`, `metrics/metrics.service.spec.ts`, `analytics/__tests__` | Código no montado o sin uso | Se retiran con D-RPT-01 y D-RPT-02 |
| Resumen con el cliente con RLS | Aislamiento | PROPUESTO (D-RPT-08) |

## 35. Criterios UAT

| ID | Criterio |
|---|---|
| UAT-RPT-01 | Un pedido entregado cuenta una sola vez en vendido |
| UAT-RPT-02 | Un reembolso hecho baja el neto del día en que se hizo |
| UAT-RPT-03 | Un Vendedor no ve Reportes y en Auditoría solo ve lo suyo |
| UAT-RPT-04 | El Admin no puede filtrar Auditoría por otra persona ni descargar |
| UAT-RPT-05 | La descarga del Owner queda registrada |
| UAT-RPT-06 | Ningún reporte trae una clave de persona |

## 36. Migración y compatibilidad

| Cambio | Migración | Compatibilidad |
|---|---|---|
| Retirar `metrics/`, `analytics/`, `admin/` (D-RPT-01) | No (la tabla `AnalyticsEvent` se decide aparte) | Sin efecto: no están montados |
| Retirar `/audit-logs` (D-RPT-02) | No | Verificar antes que ningún cliente lo llame |
| Cliente con RLS (D-RPT-08) | No | Mismas respuestas |
| Programar la limpieza (D-RPT-03) | No | Hoy no hay entradas de más de 5 años |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-RPT-01 | Alguien arregla o amplía `metrics/` creyendo que está en uso | D-RPT-01 |
| R-RPT-02 | Una consulta del cliente del sistema sin filtro de negocio mostraría datos de otro | D-RPT-08 |
| R-RPT-03 | `/audit-logs` expone la auditoría por otro camino: filtra por negocio y por la capacidad `audit.leer_otros`, pero no usa el catálogo de OR-B4-041 ni `redact`, que oculta los secretos | D-RPT-02 |
| R-RPT-04 | Reportes nuevos que redefinen cifras de otro dominio | BR-RPT-013 |
| R-RPT-05 | La auditoría crece sin límite | D-RPT-03 |

### 37.2 Decisiones

Heredadas: OR-B4-035, 036, 041, 056; D-SAL-14; D-CASH-20; ADR-013, ADR-015, ADR-DAT-019.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Apruebo todas», 2026-12-28 12:07 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-RPT-01 | ¿Qué hacemos con `metrics/`, `analytics/` y `admin/`, que no están montados? | Marcarlos DEPRECADOS y retirarlos en un PR aparte; la tabla `AnalyticsEvent` se decide en ese PR | Montarlos | Dejarlos | **A — APROBADA 2026-12-28** |
| D-RPT-02 | ¿Y `/audit-logs`, montado pero sin uso? | Retirar el controlador y dejar una sola API de auditoría (`/auditoria`) | Dejarlo | Unificarlo con `/auditoria` | **A — APROBADA 2026-12-28** |
| D-RPT-03 | ¿Se programa la limpieza de 5 años? | Sí, una vez por mes, en el worker de tareas | No borrar nunca | Archivar en frío antes de borrar | **A — APROBADA 2026-12-28** |
| D-RPT-04 | ¿Descarga del resumen? | CSV del mismo período para quien tiene `REPORTS_VIEW` | Permiso nuevo `REPORTS_EXPORT` | No | **A — APROBADA 2026-12-28** |
| D-RPT-05 | ¿Cómo se suman reportes de caja, stock y compras? | Cada dominio expone su resumen y Reportes los muestra como pestañas, empezando por Caja | Un motor genérico de definiciones (`ReportDefinition`, `MetricDefinition`) | Solo ventas | **A — APROBADA 2026-12-28** |
| D-RPT-06 | ¿Agregados guardados? | No: calcular al vuelo con el tope de 366 días hasta que el volumen lo pida | Agregados diarios en tabla | Read models por evento | **A — APROBADA 2026-12-28** |
| D-RPT-07 | ¿El libro IVA va en Reportes? | Enlace a la vista de Facturación, sin recalcular | Recalcularlo en Reportes | — | **A — APROBADA 2026-12-28** |
| D-RPT-08 | ¿Con qué cliente leen Reportes y Auditoría? | Con el cliente con RLS del negocio (`forCompany`), y se sacan de la lista de ADR-DAT-019 | Como hoy | — | **A — APROBADA 2026-12-28** |
| D-RPT-09 | ¿Cómo queda Reportes en el marco del panel? | `PageHeader`, tabs Reportes y Auditoría, KPIs y `FilterBar` del período; sin detalle 7/5 | Como hoy | — | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-RPT-001..006 | OR-B4-035, 036, 056 | P-RPT-01 | `/reportes/resumen` | RPT-V01 | `p9-3-reportes` |
| BR-RPT-007, 008 | D-SAL-14 | P-RPT-01.2 | `/reportes/resumen` | RPT-V01 | `process-indicators.spec` |
| BR-RPT-009..011 | OR-B4-041 | P-RPT-02, 03 | `/auditoria`, `/auditoria/exportar`, `/auditoria/:id` | RPT-V02, V03 | `p15-1-auditoria` |
| BR-RPT-012 | OR-B4-041 | P-RPT-04 | — | — | PROPUESTO |
| BR-RPT-013 | v0.1 §11 | P-RPT-06 | PROPUESTO | RPT-V04 | PROPUESTO |

## 39. Diagramas de secuencia

### 39.1 Resumen del período

```mermaid
sequenceDiagram
  actor U as Owner o Admin
  participant P as Panel
  participant C as ReportsController
  participant S as ReportsService
  participant DB as PostgreSQL
  U->>P: elige período
  P->>C: GET /reportes/resumen
  C->>C: rol y REPORTS_VIEW
  C->>S: summary(negocio, desde, hasta)
  S->>DB: ventas, pedidos y reembolsos del período y del anterior
  S->>DB: indicadores del mostrador
  S->>S: candado contra personas
  S-->>P: totales, series y alertas
```

### 39.2 Descarga de auditoría

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Panel
  participant C as AuditoriaController
  participant S as AuditoriaService
  participant DB as PostgreSQL
  O->>P: Descargar CSV
  P->>C: GET /auditoria/exportar con filtros
  C->>C: AUDIT_VIEW_ALL
  C->>S: exportCsv
  S->>DB: hasta 5000 entradas
  S->>DB: registra AUDITORIA_EXPORTADA
  S-->>P: CSV con X-Filas y X-Recortado
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-RPT-001-bpmn/RPT-resumen-del-periodo.bpmn`](SSD-RPT-001-bpmn/RPT-resumen-del-periodo.bpmn) | P-RPT-01: resumen con indicadores y candado | Owner o Admin, Sistema | AS-IS |
| [`SSD-RPT-001-bpmn/RPT-auditoria-y-descarga.bpmn`](SSD-RPT-001-bpmn/RPT-auditoria-y-descarga.bpmn) | P-RPT-02 y 03: consulta y descarga | Equipo u Owner, Sistema | AS-IS |
