# SSD-ORD/SAL Adenda RED-001 — Captura del código de atribución y eventos de venta (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-ADS-01..03 **APROBADAS por el Owner 2026-12-17** (opción recomendada) |
| Fecha | 2026-12-17 |
| Modifica (adenda, no reemplaza) | SSD-SAL-001 (Ventas), SPEC-ORD-001 (Pedidos), SPEC-RET (Devoluciones, módulo `devoluciones/`) |
| Origen | D-RED-14, D-RED-15, SSD-ATR-001 §9.1 (decisiones aprobadas 2026-12-17) |
| Regla madre | R-RED-012/013/014: el ERP no depende de la Red; la única escritura es la captura, en su propia tabla |

---

## 1. Qué cambia en el ERP (y qué no)

| Cambia | No cambia |
|---|---|
| Dos DTOs aceptan un campo **opcional** `codigoAtribucion` | Columnas de `Venta`, `Pedido`, `Pago`, `DevolucionCliente` |
| La venta y el pedido llaman a `AttributionCapturePort.capture(tx, …)` **dentro de su transacción** | Reglas de precio, stock, caja y cobro |
| Cinco puntos del ERP escriben un evento en el outbox, en su transacción | Respuestas existentes (solo se agrega un campo opcional) |

Analogía: el talonario de «¿quién te recomendó?» se abrocha al ticket, pero el ticket se imprime igual que siempre. Si el talonario se traba, el ticket sale igual.

## 2. Puntos de integración (verificado en el código)

| # | Punto | Archivo y símbolo | Qué se agrega |
|---|---|---|---|
| P1 | Venta de mostrador | `src/sales/sales.service.ts` · `create` (`:349`) → `createSale` (`:360`), `tx.venta.create` (`:443`) | Captura (`origenTipo: VENTA`) + evento `sales.SaleCompleted` |
| P2 | Pedido online | `src/store/store.service.ts` · `tx.pedido.create` (`:477`) | Captura (`origenTipo: PEDIDO`); **sin** evento (el pedido no es venta) |
| P3 | Venta nacida de un pedido entregado | `src/sales/sale-from-order.ts` · `tx.venta.create` (`:27`) | Evento `sales.SaleCompleted` con `pedidoId` (Atribución busca la captura del pedido) |
| P4 | Anulación de venta | `src/sales/sales.service.ts` · `annul` (estado `ANULADA`, `:872`/`:887`) | Evento `sales.SaleVoided` |
| P5 | Devolución procesada | `src/devoluciones/devoluciones.service.ts` · paso a `PROCESADA` (`:702` reembolso, `:840`, `:982` cambio) | Evento `returns.ReturnCompleted` |

**Verificar las líneas al implementar**: son las de `origin/main` `f3323720` y pueden haberse movido.

## 3. Captura

### 3.1 Contrato

```ts
// exportado por src/attribution/ports/attribution-capture.port.ts (PROPUESTO)
export interface AttributionCapturePort {
  /** Dentro de la transacción del llamador. Nunca lanza por un código malo. */
  capture(
    tx: Prisma.TransactionClient,
    businessId: string,
    origen: { tipo: 'VENTA' | 'PEDIDO'; id: string },
    codigo: string | undefined,
    via: 'LINK' | 'CODIGO_MOSTRADOR' | 'CODIGO_CHECKOUT',
    linkVistoAt?: Date,
  ): Promise<{ estado: 'CAPTURADA' | 'NO_VALIDA' | 'SIN_CODIGO' }>;
}
```

- **BR-ADS-001:** código ausente → `SIN_CODIGO`, sin escribir nada.
- **BR-ADS-002:** código inexistente, pausado, en baja, propuesto sin aceptar o de otro negocio → `NO_VALIDA`, sin escribir nada y **sin lanzar error** (BR-ATR-005).
- **BR-ADS-003:** un error **inesperado** del puerto, por ejemplo de base, **sí** hace fallar la transacción. Es el mismo tratamiento que cualquier otra escritura de la venta: no se traga en silencio. Alternativa: D-ADS-02.
- **BR-ADS-004:** el link guardado tiene que tener `linkVistoAt` dentro de los 7 días. Si está vencido → `SIN_CODIGO`.

### 3.2 DTOs

| DTO | Campo nuevo | Validación |
|---|---|---|
| `CreateSaleDto` (`src/sales/dto/create-sale.dto.ts`) | `codigoAtribucion?: string` | `@IsOptional() @Matches(/^[A-Za-z0-9]{3,20}$/)`; se pasa a mayúsculas en el servicio |
| Creación del pedido de tienda (DTO de `store/`) | `codigoAtribucion?: string`, `codigoVia?: 'LINK' \| 'CODIGO_CHECKOUT'`, `linkVistoAt?: string (ISO)` | Ídem; `linkVistoAt` no puede estar en el futuro |
| `QuoteSaleDto` | **No cambia** | Cotizar no captura |

Respuesta de la venta y del pedido: campo opcional `atribucion?: { estado: 'CAPTURADA' | 'NO_VALIDA' }`, que se omite si es `SIN_CODIGO`.

### 3.3 Idempotencia

La venta ya tiene `@@unique([businessId, idempotencyKey])`. Si llega un reintento con la misma clave, devuelve la venta existente **sin volver a capturar**. Además la captura es única por `(businessId, origenTipo, origenId)` (SSD-ATR-001 §6).

## 4. Eventos

Se escriben en `ProcessOutbox` (D-RED-14) **en la misma transacción** (R-RED-015). Sobre según SSD-RED-000 §9.1. `tenant_id = businessId`; `correlation_id = pedidoId ?? ventaId`.

| Evento | Punto | Payload v1 (IDs y montos, nada personal) |
|---|---|---|
| `sales.SaleCompleted` | P1, P3 | `{ ventaId, numero, pedidoId?, canal, totalProductos, envio, compradorUserId?, createdAt }` |
| `sales.SaleVoided` | P4 | `{ ventaId, motivo: 'ANULACION' }` (sin el texto del motivo) |
| `returns.ReturnCompleted` | P5 | `{ devolucionId, ventaId, montoDevuelto, tipo: 'REEMBOLSO' \| 'CAMBIO' }` |

- `compradorUserId`: se resuelve `Venta.clienteId → Cliente.compradorId → Comprador.userId`. Puede ser `null` (venta de mostrador sin cliente, o comprador sin unir). Sirve **solo** para la regla de autocompra (BR-ATR-008). No es un dato personal, es un id interno.
- `totalProductos` = total de la venta **sin** el envío (D-ATR-04).
- Una venta de **cambio**, nacida de una devolución, **no** se captura. Su evento `SaleCompleted` llega sin captura, así que no se atribuye.

### 4.1 Si el outbox de D2 todavía no existe

Plan B (SSD-RED-000 §19, SSD-ATR-001 §15): **no se emiten eventos**. Atribución lee `Venta`, anulaciones y devoluciones desde las tablas, con una marca de agua por `(createdAt, id)` y por `updatedAt`. Los puntos P1 a P5 quedan documentados para cuando exista el outbox. La captura (§3) **sí** se implementa igual, porque no depende del outbox.

## 5. Frontend afectado

| Pantalla existente | Cambio |
|---|---|
| `_business.panel.ventas.tsx` (venta de mostrador) | Campo opcional «Código de creador» debajo del medio de pago; aviso amarillo si vuelve `NO_VALIDA`; nunca bloquea |
| `utils/sales.ts` (`paymentFrom` y el armado del cuerpo) | Envía `codigoAtribucion` si está cargado |
| Tienda `_customer.tienda_.$slug.tsx` | Lee `?ref=`, guarda la cookie por negocio (7 días, `SameSite=Lax`, D-ATR-07) y limpia la URL |
| Checkout de la tienda | Campo «¿Te recomendó alguien?» precargado desde la cookie y editable |

El resto del panel no cambia.

## 6. Pruebas de no regresión (obligatorias en el PR)

| Caso | Resultado esperado |
|---|---|
| Venta sin código | Idéntica a hoy (mismo cuerpo de respuesta, sin `atribucion`) |
| Venta con código inválido | 201, venta creada, `atribucion.estado = NO_VALIDA`, sin captura |
| Venta con código válido | 201 + captura |
| Reintento con la misma `idempotencyKey` y código | Misma venta, una sola captura |
| Pedido con link vencido (más de 7 días) | Pedido creado sin captura |
| Error de base dentro del puerto | La venta falla entera (BR-ADS-003), sin venta a medias |
| Suites existentes de ventas, pedidos y devoluciones | En verde, sin tocar sus aserciones |
| `shadow` y `enforce` | Ambos |

## 7. Seguridad

- El `businessId` sale del contexto autenticado (staff) o del negocio de la tienda, **nunca** del cuerpo.
- La validación del código en el checkout tiene límite de uso y un mensaje único (SSD-ATR-001 §11).
- La cookie no lleva datos personales: solo el código y la fecha.

## 8. Migración

Sin cambios de esquema en tablas del ERP. Las tablas de captura viven en la migración de SSD-ATR-001 (PR B). Si hay outbox, su tabla va en la migración de D2.

## 9. Decisiones (APROBADAS 2026-12-17, opción recomendada)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-ADS-01 | ¿El vendedor ve el @alias del creador al cargar el código? | A) Sí, «Código de @juana.cocina», para confirmar con el cliente · B) No, solo válido o no | **A** |
| D-ADS-02 | Si el puerto de captura falla por un error inesperado | A) La venta falla entera, como cualquier error de base · B) La venta sigue sin captura y se registra el error | **A** (B esconde fallas y deja huecos de medición sin aviso) |
| D-ADS-03 | ¿La venta de cambio puede llevar código? | A) No · B) Sí | **A** (el cambio no es una venta nueva traída por alguien) |

## 10. Trazabilidad

| Regla | Origen | Test |
|---|---|---|
| BR-ADS-001/002 | BR-ATR-005, R-RED-014 | Código inválido → venta OK |
| BR-ADS-003 | D-ADS-02 | Error de base → rollback total |
| §3.3 | Idempotencia existente de `Venta` | Reintento → una captura |
| §4 | D-RED-14, R-RED-015..019 | Evento en la misma transacción; payload sin datos personales |
