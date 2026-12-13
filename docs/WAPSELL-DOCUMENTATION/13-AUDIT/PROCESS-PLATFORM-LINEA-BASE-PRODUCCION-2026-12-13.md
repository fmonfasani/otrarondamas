# Línea base de procesos en producción (2026-12-13)

- **Qué es:** el paso 1 del plan de controles D3 (`06-SPECIFICATIONS/DRAFTS/02-PROCESS-PLATFORM-D3-CONTROLES-APROBACION-E2E-v0.1.md` §7 y §7.1).
- **Quién la corrió:** el Owner, en el servidor de producción, el 2026-12-13 a la 01:27 (hora del servidor), con el comando de D3 §7.1. Solo lectura.
- **Regla:** las afirmaciones sobre el código citan archivo y línea (rutas de la API relativas a `apps/api/src/`). Lo deducido dice **deducido**; lo que no verifiqué dice **NO VERIFICADO**.
- **No incluye** ids de negocios ni de pedidos: están en el archivo `process-check-2026-12-13.jsonl` del servidor.

## 1. Resultado

Salida `exit 1` (hay al menos una violación, `process-intelligence/process-check.cli.ts:39`).

| Negocio | Pedidos | Eventos | Violaciones |
|---|---|---|---|
| A | 0 | 0 | ninguna |
| B | 0 | 0 | ninguna |
| C | 7 | 33 | **INV-1: 6** («entregado sin venta») |
| D | 0 | 0 | ninguna |

INV-2, INV-3, INV-4 e INV-7 no registran violaciones en ningún negocio.

## 2. Qué significa INV-1

Todo pedido `ENTREGADO` tiene exactamente una venta, y ningún otro pedido tiene una (`process-intelligence/order-integrity.service.ts:10`). El chequeo compara el estado con la existencia de la venta (`order-integrity.service.ts:130-142`). «Entregado sin venta» quiere decir que el pedido está entregado y no existe ninguna `Venta` con su `pedidoId`.

## 3. Por qué hay 6 pedidos entregados sin venta

### 3.1 Hoy el código no puede producir este caso

- Las dos maneras de llegar a `ENTREGADO` pasan por `updateStatus`. El panel lo llama directamente, y el repartidor, cuando valida el código del cliente, también lo llama (`orders/deliveries.service.ts:284-292`).
- Dentro de `updateStatus`, en la misma transacción del cambio de estado, `ENTREGADO` llama a `becomeSale` (`orders/orders.service.ts:446-448`). `becomeSale` crea la venta, o devuelve la que ya existía (`orders/orders.service.ts:729-796`).
- Ningún archivo de `apps/api/src` borra ventas: no hay `venta.delete` ni `venta.deleteMany`.
- La FK de la venta al pedido es `onDelete: Restrict` y `pedidoId` es único por negocio (`prisma/schema.prisma:1919`, `:1923`).

### 3.2 La venta al entregar existe desde el 2026-11-30

- La regla que crea la venta al entregar (OR-B4-056, que modifica OR-B2-013) entró con el commit `ffb0720`, PR #301, el 2026-11-30.
- Antes de ese commit, `orders.service.ts` no creaba ventas para los pedidos (`git show ffb0720^:apps/api/src/orders/orders.service.ts`).
- La migración `20261130010000_venta_al_entregar` agregó `Venta.pedidoId` y no completó datos anteriores (descripción del commit `ffb0720`: «additive»).

### 3.3 Conclusión (deducida)

Los 6 pedidos se entregaron **antes** de que el PR #301 llegara a producción. Por eso no tienen venta. No es una falla del código actual: es historia anterior a la regla.

**NO VERIFICADO:** las fechas de entrega de esos 6 pedidos. La consulta de §4 lo confirma. Si alguno se entregó después de aplicada la migración, la causa es otra: una escritura fuera de la API, como SQL manual o un seed. En ese caso hay que investigarla antes de seguir.

## 4. Consulta para confirmar (solo lectura)

Corre dentro de una transacción `READ ONLY`, así que no puede escribir. Usa el usuario y la base que ya tiene configurados el contenedor de Postgres. El nombre `wapsell-postgres` sale de `docker-compose.wapsell.yml:33` y es el mismo que usa el deploy de producción para el backup (`scripts/deploy-docker.sh:121`).

```bash
docker exec -i wapsell-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
BEGIN READ ONLY;
SELECT p.numero,
       p."entregadoAt",
       (SELECT max(a."createdAt") FROM "AuditLog" a
         WHERE a."entidadId" = p.id
           AND a."valoresPosteriores"->>'estado' = 'ENTREGADO') AS entregado_segun_auditoria,
       (SELECT finished_at FROM _prisma_migrations
         WHERE migration_name = '20261130010000_venta_al_entregar') AS ventas_al_entregar_desde
FROM "Pedido" p
LEFT JOIN "Venta" v ON v."empresaId" = p."empresaId" AND v."pedidoId" = p.id
WHERE p.estado = 'ENTREGADO' AND v.id IS NULL
ORDER BY 2, 3;
ROLLBACK;
SQL
```

Muestra el número de pedido, no datos del cliente. Si las dos fechas de entrega de cada fila son anteriores a `ventas_al_entregar_desde`, se confirma §3.3. `entregadoAt` puede venir vacía en pedidos viejos, porque esa columna entró el mismo día con el PR #298; por eso la consulta también trae la fecha de la auditoría.

## 5. Qué hacer con los 6 (decisión del Owner)

| Opción | Qué pasa | Riesgo |
|---|---|---|
| **A. Aceptarlos como históricos** | Los 6 quedan como incidentes `ACEPTADO` con el motivo «entregado antes de OR-B4-056». El control INV-1 los excluye por id y sigue vigilando todo lo nuevo | Ninguno sobre los datos. Esas entregas no aparecen como ventas en los reportes |
| B. Crear las ventas que faltan | Un script crea una venta por pedido, con la fecha de entrega | Escribe en producción. Cambia reportes y numeración de ventas pasados. Si los pedidos tenían pagos, también los mueve a las ventas nuevas (`orders.service.ts:774-777`). Necesita su propio PR, prueba y sí del Owner |

Recomendación: **A**. Son 6 pedidos de antes de la regla, y crear ventas con fecha pasada toca números que ya se usaron.

**Decisión del Owner (2026-12-13): A.** Los 6 se aceptan como históricos y el control INV-1 vigila solo pedidos nuevos. Cómo se recorta (fecha de corte o lista de los 6 ids) se fija al escribir el control en el motor; mientras tanto nada cambia en producción y el CLI actual sigue contando los 6 (`order-integrity.service.ts:130-142` no tiene filtro de fecha).

## 6. Umbrales realistas para aprobar un proceso

Con 7 pedidos en total y un solo negocio con actividad, el punto de partida de D3 §5 (200 casos cerrados) no se alcanza. Propuesta para el nivel 3 («sombra limpia»):

1. **Tiempo:** 14 días en `SHADOW` en el negocio piloto, que es el único con pedidos.
2. **Caminos, no cantidad:** cada camino principal del BPMN TO-BE se recorre al menos una vez en producción durante la sombra. En PR-01, los caminos son retiro en el local, envío con repartidor, entrega fallida, cancelación, rechazo, vencimiento de la aceptación y cambio pedido por el negocio. Si un camino no ocurre solo, vale un **pedido de prueba** hecho a propósito en el piloto y marcado como prueba.
3. **Mínimo de casos reales:** 10 casos cerrados en el período. Si en 14 días no se llega, la sombra sigue hasta llegar, con un máximo de 30 días. Después de los 30 días alcanza con el criterio 2.
4. **Sin pendientes:** 0 `VIOLACION` abiertas (los 6 históricos cuentan si quedan `ACEPTADO`, opción A) y 0 `DESVIO` sin explicar.
5. **Revisión de los umbrales:** cuando un negocio supere 100 pedidos por mes, el mínimo pasa al 10 % de los pedidos del mes, con un tope de 200.

Los procesos con menos actividad, como compras, caja y devoluciones, usan el mismo criterio: todos los caminos recorridos al menos una vez y 10 casos o 30 días.

## 7. Decisiones del Owner

| # | Pregunta | Respuesta (2026-12-13) |
|---|---|---|
| 1 | Qué hacer con los 6 pedidos | **A:** se aceptan como históricos; el control vigila solo pedidos nuevos |
| 2 | Los umbrales de §6 | **Aprobados**, puntos 1 a 4, con el negocio que hoy tiene pedidos como único piloto. El punto 5 (revisión por volumen) no se presentó para aprobar y sigue como propuesta |
| 3 | Orden de trabajo | **El renombre a `businessId` (D1 §4.4) va antes del motor.** El motor arranca cuando las tablas que usa ya tengan `businessId` |

## 8. Qué no verifiqué

- Las fechas de entrega de los 6 pedidos (§4).
- Si alguno de los 6 tiene pagos aprobados, lo que importa para la opción B.
