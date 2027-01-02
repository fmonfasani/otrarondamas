# SSD-RNT-001 — Rentabilidad del comercio e ingresos recurrentes de Wapsell

> Cada elemento lleva su clasificación: **EXISTENTE** (en `main` antes de este documento), **PROGRAMADO** (escrito en la misma propuesta de cambio, sin publicar), **APROBADO** (decisión del Owner), **PROPUESTO** o **PENDIENTE**. Los montos de los ejemplos son inventados.

| Campo | Valor |
|---|---|
| Versión | 0.1, 2027-01-01 |
| Estado | **DRAFT**. Las decisiones D-RNT-01..05 (§27) están PENDIENTES |
| Dominios | Reporting & Analytics (DOM-16) para Rentabilidad; Platform Administration (DOM-20) para Ingresos |
| Se apoya en | SSD-FIN-001 (D-FIN-07, 08, 16), SPEC-RPT-001, SPEC-PLT-001, OR-B4-074, OR-B4-075, OR-B4-076, ADR-DAT-009 |
| Código verificado | `origin/main` `d250615d` |
| BPMN | [`SSD-RNT-001-bpmn/`](SSD-RNT-001-bpmn/) |

## 1. Contexto y objetivos

El comercio ve cuánto vende, pero no cuánto le queda. Wapsell cobra planes, pero no ve su ingreso por mes ni quién se va. Los datos para responder ya se guardan: falta leerlos.

| ID | Objetivo | Cómo se comprueba |
|---|---|---|
| O-RNT-01 | Que el dueño sepa qué productos dejan plata y cuáles la pierden | UAT-01, UAT-02 |
| O-RNT-02 | Que vea cuánta plata tiene parada en mercadería | UAT-03 |
| O-RNT-03 | Que ningún número parezca más seguro de lo que es | BR-RNT-04, BR-RNT-05 |
| O-RNT-04 | Que Wapsell mida su ingreso recurrente con plata cobrada, no prometida | BR-RNT-10 |

## 2. Alcance y exclusiones

**Entra:** ganancia bruta por producto y categoría, ventas a pérdida, capital en stock, cobertura, productos sin ventas; MRR, ARR, ARPA, altas, expansión, contracción, bajas y retención neta de Wapsell.

**No entra:** gastos, sueldos, alquiler y resultado neto (SSD-FIN-001 F1 a F3); costo de reposición (D-FIN-07 B, pide una columna nueva); ajuste por inflación (F6); valuación del negocio (F5); CAC, LTV y ROIC de Wapsell (faltan sus costos, D-RNT-05); rentabilidad por sucursal (las ventas no guardan el local).

## 3. Actores y roles

| Actor | Qué hace |
|---|---|
| Owner del negocio | Ve Rentabilidad |
| Administrador y resto del equipo | No la ven (D-FIN-16 C) |
| Equipo de Wapsell con `PLATFORM_BUSINESSES_VIEW` | Ve Ingresos |

## 4. Casos de uso

| ID | Caso | Principal | Alternativas y errores |
|---|---|---|---|
| UC-RNT-01 | Ver la ganancia de un período | El Owner elige un período y ve ganancia, costo y margen | Sin ventas: todo en cero. Fechas mal escritas: 400. Otro rol: 403 |
| UC-RNT-02 | Encontrar ventas a pérdida | Ve los productos vendidos por debajo de su costo | Ninguno: lo dice en palabras |
| UC-RNT-03 | Encontrar mercadería parada | Ve los productos con stock y sin ventas, con su plata | Productos sin costo cargado: se cuentan aparte |
| UC-RNT-04 | Ver el ingreso recurrente de Wapsell | El equipo ve MRR y su movimiento por mes | Nadie paga todavía: aviso y guiones, nunca un cálculo inventado |

## 5. Requerimientos funcionales

| ID | Requerimiento | Estado |
|---|---|---|
| RF-RNT-01 | Ganancia bruta y margen del período, por categoría y por producto | PROGRAMADO |
| RF-RNT-02 | Repartir el descuento de todo el ticket entre sus renglones | PROGRAMADO |
| RF-RNT-03 | Descontar devoluciones; sumar de vuelta el costo solo de lo que volvió al stock | PROGRAMADO |
| RF-RNT-04 | Capital en stock, ganancia por cada $ 100 invertidos y días de cobertura | PROGRAMADO |
| RF-RNT-05 | Diez productos que más dejan, diez a pérdida y diez parados | PROGRAMADO |
| RF-RNT-06 | MRR, ARR, ARPA, negocios que pagan, en días gratis, en riesgo y bonificados | PROGRAMADO |
| RF-RNT-07 | Movimiento mensual: nuevo, expansión, contracción, perdido, bajas y NRR, hasta 24 meses | PROGRAMADO |
| RF-RNT-08 | Medir la adopción de Rentabilidad en el mapa de uso | PROGRAMADO |

## 6. Requerimientos no funcionales

- Solo lectura: ninguna escritura ni migración.
- Cada consulta filtra por negocio; los movimientos se piden de a 5.000 operaciones.
- Importes redondeados a centavos al final de la cuenta, no en cada renglón.
- Sin dimensión por persona (`assertNoPersonDimension`): no sirve para medir empleados.
- Accesible con teclado y en el celular, como el resto de Reportes.

## 7. AS-IS y TO-BE

| Tema | AS-IS (EXISTENTE) | Este incremento (PROGRAMADO) | TO-BE (APROBADO en SSD-FIN-001) |
|---|---|---|---|
| Ventas | Reportes: vendido, cobrado, más vendidos | Igual, misma definición de «vendido» | Igual |
| Costo | Cada salida guarda `costoUnitario`; nadie lo muestra | Se usa para la ganancia | Costo de reposición (F3) |
| Gastos | Solo gastos de caja | No cambia | Categorías y resultado (F1 a F3) |
| Ingresos de Wapsell | `PagoSuscripcion` guarda cobros; sin métricas | MRR, bajas y NRR | Con costos propios: LTV, CAC y ROIC (D-RNT-05) |

## 8. Reglas de negocio

| ID | Regla | Estado |
|---|---|---|
| BR-RNT-01 | «Vendido» es lo mismo que en Reportes (BR-FIN-023) | PROGRAMADO |
| BR-RNT-02 | El costo es el que guardó cada salida de stock, no el de hoy | PROGRAMADO |
| BR-RNT-03 | Ganancia = vendido con costo conocido − devuelto − costo de lo que se fue | PROGRAMADO |
| BR-RNT-04 | Lo vendido sin costo cargado no cuenta como ganancia; se avisa cuánto es | PROGRAMADO |
| BR-RNT-05 | Un pedido pagado que no salió usa el costo de hoy y se muestra como estimado | PROGRAMADO |
| BR-RNT-06 | Capital en stock = unidades con lote × costo de hoy | PROGRAMADO |
| BR-RNT-07 | Cobertura = capital ÷ costo vendido por día del período; sin ventas, guion | PROGRAMADO |
| BR-RNT-08 | Precio y costo se comparan tal como se cargaron, con o sin IVA (D-RNT-04) | PROGRAMADO |
| BR-RNT-10 | Solo cobros aprobados suman al MRR; días gratis y gratificaciones van aparte | PROGRAMADO |
| BR-RNT-11 | Un cobro de varios meses se reparte entre esos meses | PROGRAMADO |
| BR-RNT-12 | Un negocio deja de pagar al cancelar o al pasar los 7 días de gracia (D-RNT-02) | PROGRAMADO |
| BR-RNT-13 | NRR = lo que pagan ahora los que ya pagaban ÷ lo que pagaban | PROGRAMADO |
| BR-RNT-14 | No cuentan los negocios internos ni los de prueba | PROGRAMADO |

## 9. Permisos

No hay permisos nuevos ni cambios en el motor. `GET /reportes/rentabilidad` pide `REPORTS_VIEW` y además el rol Owner. `GET /platform-admin/revenue` pide `PLATFORM_BUSINESSES_VIEW`, que ningún rol de negocio tiene.

## 10. C4 Context

```mermaid
flowchart LR
  O([Owner del negocio]) -->|mira su ganancia| W[Wapsell]
  P([Equipo de Wapsell]) -->|mira los ingresos| W
  MP[Mercado Pago] -->|avisa cada cobro del plan| W
```

## 11. C4 Container

```mermaid
flowchart LR
  B[Navegador] --> R[Panel web · Remix]
  R -->|HTTPS + JWT| A[API · NestJS]
  A -->|lectura| D[(PostgreSQL)]
  MP[Mercado Pago] -->|webhook EXISTENTE| A
```

## 12. C4 Component

```mermaid
flowchart TB
  subgraph Reportes
    PC[ProfitabilityController] --> PS[ProfitabilityService] --> PF[profitability.ts · cálculo puro]
    PS --> RS[ReportsService.totals]
  end
  subgraph Plataforma
    AC[PlatformAdminController] --> IS[PlatformInsightsService.revenue] --> SR[saas-revenue.ts · cálculo puro]
  end
```

## 13. BPMN 2.0

[`RNT-revisar-rentabilidad.bpmn`](SSD-RNT-001-bpmn/RNT-revisar-rentabilidad.bpmn): el dueño revisa el período, carga los costos que faltan y decide sobre precios y mercadería parada.

## 14. ERD

Sin entidades nuevas. Las que se leen:

```mermaid
erDiagram
  Empresa ||--o{ Producto : tiene
  Producto ||--o{ Lote : "stock"
  Producto ||--o{ MovimientoStock : "sale y entra"
  Empresa ||--o{ Venta : vende
  Empresa ||--o{ Pedido : recibe
  Venta ||--o{ VentaItem : incluye
  Pedido ||--o{ PedidoItem : incluye
  Empresa ||--o{ SuscripcionWapsell : "paga su plan"
  SuscripcionWapsell ||--o{ PagoSuscripcion : cobra
  Empresa ||--o{ GratificacionPlan : recibe
```

`MovimientoStock.referenciaId` nombra la venta o el pedido, sin clave foránea (EXISTENTE).

## 15. UML Sequence

```mermaid
sequenceDiagram
  actor O as Owner
  participant W as Panel
  participant A as API
  participant D as PostgreSQL
  O->>W: Reportes · Rentabilidad
  W->>A: GET /reportes/rentabilidad?desde&hasta
  A->>A: REPORTS_VIEW y rol Owner
  alt otro rol
    A-->>W: 403
  else Owner
    A->>D: ventas y pedidos del período, productos, lotes
    A->>D: salidas de stock de esas operaciones
    A->>A: profitability()
    A-->>W: resumen
    W-->>O: ganancia, avisos y listas
  end
```

## 16. State Diagram

Cómo cuenta un negocio para el MRR:

```mermaid
stateDiagram-v2
  [*] --> SinPagar
  SinPagar --> DiasGratis: pone la tarjeta
  DiasGratis --> Paga: primer cobro aprobado
  Paga --> Paga: cobro del mes
  Paga --> EnRiesgo: falla un cobro
  EnRiesgo --> Paga: se cobra
  EnRiesgo --> Baja: pasan 7 días
  Paga --> Baja: cancela
  Baja --> Paga: vuelve a pagar
```

## 17. Contratos API

Los dos son nuevos: no cambian ninguno existente.

| Método y ruta | Entrada | Salida | Errores |
|---|---|---|---|
| `GET /reportes/rentabilidad` | `desde`, `hasta` (AAAA-MM-DD) | `ventas, devoluciones, costo, costoEstimado, ganancia, margen, ventasSinCosto, porcentajeSinCosto, categorias[], masGanancia[], aPerdida[], stock{}` | 400, 401, 403 |
| `GET /platform-admin/revenue` | `months` (1 a 24, 6 si falta) | `mrr, arr, negocios, pagan, arpa, enPrueba{}, enRiesgo{}, bonificado{}, meses[]` | 401, 403 |

Un valor que no se puede calcular va en `null`, nunca en cero.

## 18. Eventos

No emite ni consume eventos de dominio. La visita a la pantalla queda en el mapa de uso (PLAN-PLT-USO-002).

## 19. Ownership de entidades

| Entidad | Dueño | Este módulo |
|---|---|---|
| Venta, VentaItem | Sales | Lee |
| Pedido, PedidoItem | Orders | Lee |
| MovimientoStock, Lote | Inventory | Lee |
| Producto y su costo | Catalog | Lee |
| SuscripcionWapsell, PagoSuscripcion, GratificacionPlan | Platform Administration | Lee |

## 20. Integraciones

Ninguna nueva. Usa los cobros que Mercado Pago ya informa (OR-B4-074).

## 21. Seguridad

| Riesgo | Control | Prueba |
|---|---|---|
| Ver la ganancia de otro negocio | El negocio sale de la sesión, nunca de la URL | `p9-3-reportes` |
| Un empleado ve la ganancia | Rol Owner además del permiso | `p9-3-reportes` |
| Un negocio ve los ingresos de Wapsell | Permiso de plataforma | `p14-1-plataforma` |

## 22. Auditoría

Son lecturas: no escriben en la auditoría, como el resto de Reportes y de los indicadores de Plataforma.

## 23. KPIs

| KPI | Fuente |
|---|---|
| Porcentaje de lo vendido con costo cargado | `porcentajeSinCosto` |
| Negocios que abren Rentabilidad por mes | Mapa de uso |
| Plata parada sin ventas | `stock.sinVentas.capital` |
| MRR, ARPA, bajas y NRR de Wapsell | `/platform-admin/revenue` |

## 24. Estrategia de testing

| Nivel | Archivo |
|---|---|
| Unitario | `reports/profitability.spec.ts`, `platform-admin/saas-revenue.spec.ts` |
| Integración, con API y base reales | `p9-3-reportes`, `p14-1-plataforma` |
| Web | `tests/profitability.test.ts` |

## 25. Criterios UAT

| ID | Dado | Cuando | Entonces |
|---|---|---|---|
| UAT-01 | Una venta de $ 1.000 de un producto que costó $ 600 | El Owner mira ese día | Ganancia $ 400, margen 40 % |
| UAT-02 | Un producto vendido por debajo de su costo | Abre Rentabilidad | Aparece en «Los que vendiste a pérdida» |
| UAT-03 | Un producto con stock y sin ventas | Mira el período | Aparece con su plata parada |
| UAT-04 | Una venta sin costo cargado | Mira el período | No suma ganancia y un aviso dice cuánto es |
| UAT-05 | Un Administrador | Entra a la dirección | Ve que es solo para el Owner |
| UAT-06 | Ningún negocio pagó un plan | El equipo abre Ingresos | Ve el aviso, $ 0 y guiones |

## 26. Impacto financiero y ROIC

- **Comercio:** ganancia bruta ÷ capital en stock es su retorno sobre la mercadería en el período. No es un ROIC: faltan gastos, impuestos y el resto del capital.
- **Wapsell:** ROIC = NOPAT ÷ capital invertido. Hoy no se puede calcular, porque los costos propios no están en el sistema (D-RNT-05). MRR, bajas y ARPA son su mitad de ingresos.
- **Valor esperado, a medir y no demostrado:** más negocios que se quedan. Se comprueba comparando las bajas de los negocios que usan la pantalla con las de los que no.

## 27. Decisiones

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-RNT-01 | ¿Quién ve Rentabilidad? | Solo el Owner (programado, igual que D-FIN-16 C) | Owner y Administrador | Un permiso nuevo | A |
| D-RNT-02 | ¿Cuándo deja de contar un negocio que cancela? | Al cancelar (programado) | Al terminar lo que pagó | — | A |
| D-RNT-03 | ¿El MRR lleva IVA? | Como se cobró, con IVA (programado) | Sin IVA | Los dos | C |
| D-RNT-04 | ¿Cómo tratar el IVA en el margen del comercio? | Como se cargó, avisando (programado) | Sin IVA, cuando cada producto tenga su alícuota | — | A ahora, B después |
| D-RNT-05 | ¿Dónde se guardan los costos de Wapsell? | Planilla fuera del sistema | Registro mensual en Plataforma (tabla nueva) | No se guardan | A hasta los primeros pagos, después B |

## 28. Riesgos y límites

- **IVA:** si el precio incluye IVA y el costo se cargó sin IVA, el margen sale más alto que el real (BR-RNT-08).
- **Costo promedio con inflación:** muestra más ganancia que el costo de reposición. Se corrige en SSD-FIN-001 F3.
- **Operaciones en curso:** la sección «Por categoría» no descuenta devoluciones, y lo dice.
