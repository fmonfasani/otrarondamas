# PLAN-PLT-USO-002 — Mapa de uso de Wapsell: módulos, funciones y subfunciones

| Campo | Valor |
|---|---|
| Dominio | Platform Administration (SPEC-PLT-001), evolución de «Uso de funciones» |
| Versión | 0.1 — 2026-12-29 |
| Estado | **PROPUESTA**. Nada aprobado ni implementado. Decisiones `D-PLT-USO-05..10` pendientes del Owner. |
| Amplía | PLAN-PLT-USO-001 (sus fases 0 y 1 siguen valiendo; este plan reemplaza su §2 a partir del #3) |
| Código revisado | `main` @ `8fbec7d` (2026-12-29) |

## 1. Objetivo

Pasar de 7 indicadores sueltos a un **mapa completo del uso de Wapsell en tres niveles**, por negocio y para toda la plataforma:

- **Módulo:** una sección del menú del panel (Ventas, Caja, Compras…).
- **Función:** una pantalla de ese módulo (Ventas › Historial, Compras › Comparar…).
- **Subfunción:** una acción concreta dentro de la pantalla (anular una venta, autorizar una diferencia de caja, aplicar una lista de proveedor…).

Para cada nodo, la plataforma responde: cuántos negocios lo usan, con qué frecuencia, cuánta gente del equipo, desde cuándo, cómo viene la tendencia y quién lo tiene disponible y no lo usa.

## 2. La taxonomía ya existe en el código

| Nivel | Fuente verificada | Tamaño |
|---|---|---|
| Módulo | `apps/wapsell-remix/app/components/panel/AppShell.tsx:85-205` (`allGroups()`, `key` de cada grupo) | 13 secciones + «Mis entregas» del repartidor |
| Función | Mismo archivo, `tabs` de cada grupo (ruta, nombre y roles que la ven) | 42 pantallas |
| Subfunción | `apps/api/src/auditoria/audit-catalog.ts` (`ACTIONS`: acción → tema y nombre legible) | ~140 acciones con nombre, en 12 temas |

Además hay subfunciones que no se auditan pero quedan en tablas (mensajería, catálogo, tienda) y una medición por pedido HTTP que hoy no distingue negocio (§3, fuente D).

## 3. Fuentes de señal

| Fuente | Qué mide | Existe | Límites (verificados) |
|---|---|---|---|
| **A. Tablas de dominio** | «Usó» = creó filas con `businessId` y `createdAt` | Sí | Solo escrituras. Lo «configurado» vive en `Empresa.configuracion` (JSON) sin historia |
| **B. Auditoría del negocio** (`AuditLog` + `audit-catalog.ts`) | Cada acción con fecha, negocio y persona (`usuarioId`) | Sí | Solo escrituras. `AuditLog` **no tiene índices** salvo la clave (schema líneas 88–107; no hay `CREATE INDEX` en migraciones). Mensajería no se audita. Algunas acciones existen solo desde OR-B4-041 |
| **C. Logs de proceso** (`apps/api/src/process-intelligence/*-event-log.ts`) | Flujos completos de ventas, pedidos, caja, cobros y compras, reconstruidos en solo lectura | Sí | Por caso, no por pantalla. Pensados para Process Intelligence, no para uso |
| **D. Pedidos HTTP por negocio** | Qué pantallas y endpoints abre cada negocio, **incluidas las lecturas** (ver reportes, mirar historial) | No | El middleware de `apps/api/src/main.ts:18-33` ya registra cada pedido por patrón de ruta en `PerformanceCollector`, pero a propósito sin negocio ni persona («never ids, data or who»). Sumar el negocio cambia esa regla: D-PLT-USO-05 |
| `AnalyticsEvent` | Eventos de producto | Tabla sí | Ningún código fuera de `apps/api/src/analytics/` la escribe. No conviene revivirla si se hace D |

## 4. El mapa

«Hoy» indica con qué fuente se puede medir sin construir telemetría: **A**, **B**, **C**, o **D** (solo con la telemetría nueva).

### Inicio
| Función | Subfunciones | Hoy |
|---|---|---|
| Inicio | Abrir el tablero | D |

### Mensajería
| Función | Subfunciones | Hoy |
|---|---|---|
| Mensajes | Responder (mensaje del equipo, `Message.authorUserId`, `automatic = false`) · mandar foto, archivo o audio (`Message.type`) · reenviar (`forwarded`) · reaccionar (`Reaction`) · destacar (`MessageStar`) · encuestas (`Poll`) · mensajes programados (`ScheduledMessage`) · etiquetar clientes (`CustomerLabelAssignment`) · asignar conversaciones (`Conversation` asignada) · saludo y ausencia automáticos (`automatic = true`) · bloquear personas (`PERSONA_BLOQUEADA`) | A, B |

### Pedidos
| Función | Subfunciones | Hoy |
|---|---|---|
| Pedidos | Recibir pedido (`PEDIDO_CREADO`) · cambiar estado (`PEDIDO_ESTADO`) · cancelar (`PEDIDO_CANCELADO`, `CANCELAR_ORDEN`) · retiro o envío (`Pedido.tipoEntrega`) · canal (`Pedido.canalOrigen`) | A, B, C |
| Pedidos en vivo | Pausar y reanudar (`PEDIDOS_PAUSADOS`, `PEDIDOS_REANUDADOS`) · mirar la cola | B, D |
| Entregas | Asignar repartidor (`PEDIDO_ASIGNADO`) · entrega fallida (`ENTREGA_NO_REALIZADA`) · pagar repartidores (`REPARTIDOR_PAGADO`, `PagoRepartidor`) · posición en vivo (`PosicionRepartidor`) | A, B |

### Ventas
| Función | Subfunciones | Hoy |
|---|---|---|
| Ventas (mostrador) | Registrar venta (`CREAR_VENTA`, `VENTA_CREADA`) · con cliente (`Venta.clienteId`) · con descuento (`Venta.descuento`) · descuento por medio de pago (`medioPagoDescuento`) · medio de pago (`Pago.medio`) · tope de descuento (`VENTAS_TOPE_DESCUENTO`) | A, B, C |
| Historial | Anular venta (`VENTA_ANULADA`) · modificar (`ACTUALIZAR_VENTA`) · consultar | A, B, D |
| Devoluciones | Autorizar, recibir, cambio, cancelar (`AUTORIZAR`, `RECIBIR`, `CAMBIO`, `CANCELAR`) · reembolsar (`REEMBOLSO*`) | A, B |

### Caja
| Función | Subfunciones | Hoy |
|---|---|---|
| Caja | Abrir y cerrar (`CAJA_ABIERTA`, `CAJA_CERRADA`) · PIN (`CAJA_PIN_CONFIGURADO`) · tope de diferencia (`CAJA_CONFIGURADA`) | A, B, C |
| Movimientos | Registrar y revertir (`CAJA_MOVIMIENTO`, `CAJA_MOVIMIENTO_REVERTIDO`) | A, B |
| Arqueo | Arqueo (`CAJA_ARQUEO`) · autorizar o rechazar diferencia (`CAJA_ARQUEO_AUTORIZADO`, `_RECHAZADO`) | A, B |
| Cierres | Consultar cierres | D |

### Clientes
| Función | Subfunciones | Hoy |
|---|---|---|
| Clientes | Alta (`Cliente`) · mayorista (`CLIENTE_MAYORISTA`) · baja y reactivación (`CLIENTE_BAJA`, `CLIENTE_REACTIVADO`) | A, B |

### Productos
| Función | Subfunciones | Hoy |
|---|---|---|
| Productos | Crear, editar, activar, desactivar (`PRODUCTO_*`) · publicar en la tienda (`PRODUCTO_PUBLICADO`, `_DESPUBLICADO`) · presentaciones (`PRESENTACION_*`) · alta con IA (`LecturaIA`, `Empresa.iaHabilitada`) · adoptar catálogo base (`Producto.catalogoBaseItemId`) | A, B |
| Etiquetas y QR | Generar QR (`PRODUCTO_QR_GENERADO`) · asociar códigos (`PRODUCTO_IDENTIFICADOR_*`) · imprimir (`ETIQUETAS_IMPRESION`, `TrabajoImpresion`) | A, B |
| Categorías | Editar, activar, mover productos (`CATEGORIA_*`, `PRODUCTOS_MOVIDOS`) | B |
| Ofertas | Crear y terminar (`OFERTA_CREADA`, `OFERTA_TERMINADA`) | A, B |
| Combos | Armar, editar, pausar, publicar y terminar (`COMBO_*`, `Combo`) | A, B |
| Precios | Cambiar precio y costo (`PRODUCTO_PRECIO_CAMBIADO`, `_COSTO_CAMBIADO`) · descartar sugerido (`PRODUCTO_PRECIO_SUGERIDO_DESCARTADO`) | B |
| Fotos | Cargar fotos (`ProductoFoto`) | A |
| Importar | Importar catálogo (`ImportacionCatalogo`) · usar plantilla | A, D |
| Actividad | Consultar | D |

### Inventario
| Función | Subfunciones | Hoy |
|---|---|---|
| Stock | Ajuste (`STOCK_AJUSTE`) · carga inicial (`STOCK_CARGA_INICIAL`) | A, B |
| Conteo | Contar stock (`STOCK_CONTEO`) | B |
| Inventarios | Iniciar, cerrar, reabrir, aprobar, anular (`INVENTARIO_SESION_*`) · lecturas por escaneo (`LecturaInventario`) | A, B |
| Exportar | Consultar · descargar el stock (`STOCK_EXPORTADO`) | B, D |
| Actividad | Consultar | D |

### Compras
| Función | Subfunciones | Hoy |
|---|---|---|
| Compras | Armar, editar, emitir, cancelar, cerrar, recibir (`COMPRA_*`) | A, B, C |
| Proveedores | Alta, edición, baja (`PROVEEDOR_*`) · combos (`COMBO_PROVEEDOR_*`) · formato de cantidades (`PROVEEDOR_FORMATO`) · listas de precios (`ImportacionListaProveedor`) | A, B |
| Sugerencia | Ver la compra sugerida | D |
| Comparar | Comparar proveedores | D |
| A pagar | Pagar a proveedores (`PAGO_PROVEEDOR`, `PagoProveedor`) | A, B |
| Facturas y remitos | Cargar documento (`DOCUMENTO_PROVEEDOR_CARGADO`) · adjuntos · bandeja (`BandejaDocumento`) · lectura con IA (`LecturaIA`) · devolver mercadería (`DEVOLUCION_PROVEEDOR`) | A, B |

### Colaboradores
| Función | Subfunciones | Hoy |
|---|---|---|
| Equipo | Invitar, reenviar, anular (`EQUIPO_INVITACION*`) · suspender, reactivar, baja, cambio de rol (`EQUIPO_*`) · legajos (`LEGAJO_APROBADO`, `_RECHAZADO`) | A, B |
| Mi legajo | Cargar documentación (`DocumentoLegajo`) | A |
| Roles y permisos | Roles a medida (`RolNegocio`) | A |

### Pasarelas de pago
| Función | Subfunciones | Hoy |
|---|---|---|
| Cobros | Cobros online (`Pago` con medio Mercado Pago) | A, C |
| Reembolsos | Reembolsos online (`REEMBOLSO_ENQUEUED`, `_COMPLETADO`, `_FALLIDO`) | A, B |
| Configuración | Conectar o desconectar Mercado Pago (`MERCADOPAGO_*`) · CUIT (`CUIT_CARGADO`, `CUIT_VERIFICADO`, `Empresa.cuitEstado`) | A, B |

### Red
| Función | Subfunciones | Hoy |
|---|---|---|
| Creadores | Buscar y contactar creadores | D (falta verificar qué tablas escribe) |
| Favoritos | Guardar creadores (`CreatorBookmark`) | A |

### Reportes
| Función | Subfunciones | Hoy |
|---|---|---|
| Reportes | Ver reportes · exportar | D |
| Auditoría | Consultar · descargar (`AUDITORIA_EXPORTADA`) | B, D |

### Ajustes
| Función | Subfunciones | Hoy |
|---|---|---|
| Ajustes | Datos de contacto (`Empresa.configuracion.negocio`) · ubicación (`NEGOCIO_UBICACION`) · envíos (`NEGOCIO_ENVIOS`) · descuentos por medio de pago (`NEGOCIO_DESCUENTOS_MEDIO_PAGO`) · IA (`NEGOCIO_IA`) · respuestas rápidas (`configuracion.respuestasRapidas`) | A, B |
| Tu marca | Marca, logo, portada (`NEGOCIO_MARCA`, `_LOGO`, `_PORTADA`) | B |
| Pedidos a Wapsell | Hacer un pedido (`PEDIDO_WAPSELL_CREADO`, `PedidoWapsell`) | A, B |

### Accesos (transversal)
| Función | Subfunciones | Hoy |
|---|---|---|
| Sesión y seguridad | Iniciar sesión (`LOGIN`) · verificación en dos pasos (`MFA_*`) · último acceso al panel (`Membership.lastSeenAt`) | A, B |

### Tienda (lado cliente, solo agregados)
| Función | Subfunciones | Hoy |
|---|---|---|
| Tienda online | Carritos (`Cart`) · checkout (`CheckoutPedido`) · valoraciones (`ValoracionPedido`) | A |

Cobertura sin telemetría nueva: **35 de 42 pantallas** tienen al menos una subfunción medible con A o B. Las 7 restantes (Inicio, Cierres, Actividad, Sugerencia, Comparar, Creadores y Reportes) son de consulta y solo se ven con D.

## 5. Métricas por nodo

Para cada módulo, función y subfunción, en una ventana (7, 30 o 90 días):

| Métrica | Definición |
|---|---|
| Alcance | Negocios con al menos un uso / negocios que la tienen disponible |
| Disponible | Según el plan (`apps/api/src/negocio/planes.ts`, `suma`) y los roles que ven la pantalla (`tabs[].roles`) |
| Frecuencia | Días con uso en la ventana (uso habitual vs. probó una vez) |
| Intensidad | Cantidad de acciones |
| Personas | Personas distintas del equipo que la usaron (`AuditLog.usuarioId`). Nunca clientes |
| Primera y última vez | Por negocio: cuándo la adoptó y si la abandonó |
| Tendencia | Alcance mes a mes |

Por negocio, dos índices:

- **Amplitud:** funciones usadas / funciones disponibles en su plan.
- **Profundidad:** subfunciones usadas dentro de los módulos que usa.

Siempre fuera: el negocio interno (ADR-IDN-014) y las acciones de Wapsell (`PLATFORM_*`, tema `plataforma`).

## 6. Registro único de funciones

Un archivo nuevo en la API, por ejemplo `apps/api/src/platform-admin/usage/feature-registry.ts`, que declare el árbol una sola vez:

```
módulo → función (ruta del menú, roles, planes) → subfunción (señales: tabla+filtro | acción de auditoría | ruta HTTP)
```

- Reutiliza `audit-catalog.ts` para los nombres de las acciones: no duplica textos.
- Tests de cobertura que fallan si aparece algo sin medir: cada pestaña de `AppShell.tsx` pertenece a una función, y cada acción de `ACTIONS` pertenece a una subfunción o está marcada como «no es uso». En la fase con telemetría, cada ruta de controller también.
- El servicio de uso recorre el registro y arma las consultas; la pantalla se dibuja desde el árbol, sin filas escritas a mano.

## 7. Vistas en Plataforma

| Vista | Qué muestra | Cumple BR-PLT-003 |
|---|---|---|
| **Árbol de uso** | Módulos desplegables → funciones → subfunciones, con alcance, frecuencia y tendencia; filtro por plan y por ventana | Sí, agregados |
| **Matriz negocio × módulo** | Mapa de calor: qué negocio usa qué módulo y cuánto | Sí, nombres de negocio y conteos |
| **Ficha de función** | Negocios que la usan y que no (con la tienen disponible), adopción en el tiempo, subfunciones | Sí |
| **Perfil de uso del negocio** | Dentro del detalle del negocio que ya existe: amplitud, profundidad, módulos sin usar, última vez por módulo | Sí; abrirlo ya queda en su auditoría (`PLATFORM_VIEW`) |
| **Funciones sin uso** | Lo que nadie usa o se abandonó: insumo para producto | Sí |
| **Flujos** | Desde los logs de proceso: % de pedidos que llegan a entregados, compras recibidas y pagadas, cajas cerradas con arqueo | Sí |

## 8. Fases

| Fase | Contenido | Migración | Esfuerzo | Riesgo |
|---|---|---|---|---|
| 0 | Corrección de los conteos actuales (PLAN-PLT-USO-001 #1) | No | S | Bajo |
| 1 | Registro de funciones + tests de cobertura + servicio con fuentes A y B + árbol, ficha y matriz | No | L (1–2 semanas) | Medio: consultas sobre `AuditLog` sin índice. Con 17 negocios alcanza; hay que medir en producción (no verificado) |
| 2 | Índice en `AuditLog` (`businessId, fechaHora` y `accion, fechaHora`) + foto diaria agregada (`UsoFuncionDiario`: negocio, subfunción, día, acciones, personas), proceso nocturno, tendencias rápidas e historia de lo configurado | Sí, aditiva | M | Bajo; el índice sobre una tabla grande se crea `CONCURRENTLY` |
| 3 | Telemetría de pedidos por negocio (fuente D): contador en memoria por negocio, ruta y día en el middleware existente, volcado por minuto a la foto diaria. Cubre las pantallas de consulta | Sí, aditiva | M | Decisión de privacidad (D-PLT-USO-05) y volumen. **Implementado así** (D-PLT-USO-05 B): el panel marca el pedido que carga cada pantalla de consulta con su ruta (`X-Wapsell-Pantalla`, solo las 10 pantallas del registro) y la API suma visitas por negocio, pantalla y día en `UsoPantallaDiario`, sin persona. Se eligió la pantalla y no la ruta de la API porque varias pantallas comparten la misma ruta (`GET /auditoria`, `GET /ventas`, `GET /caja/turnos`) |
| 4 | Perfil de uso del negocio, funciones sin uso y flujos de proceso | No | M | Bajo |
| 5 | Acciones desde Plataforma sobre lo que el mapa muestra (guías al Owner) | Según D-PLT-USO-01 | M | Escribe a negocios: solo con el sí del Owner. **Implementado así** (D-PLT-USO-01 B): desde «Tiene y no usó» en el detalle del negocio, «Preparar guía» deja en el Correo de Plataforma (SSD-MAIL-001) un borrador para el Owner con la guía fija de esa función (nombre, dónde está y enlace al panel). No envía nada: el administrador lo revisa y lo manda desde Correo, donde queda auditado al salir (`PLATFORM_MAIL_SEND`). Preparar la guía queda en la auditoría del negocio (`PLATFORM_GUIA_PREPARADA`). Solo funciones con pantalla que el plan incluye y el negocio no usó en 30 días |

Todo es solo lectura salvo la fase 5. Las fases 1 a 4 van después del 1/1/2027.

## 9. Decisiones pendientes

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-PLT-USO-05 | ¿Se registra el uso por negocio a partir de los pedidos HTTP? | No: solo escrituras (A, B) | Sí: negocio, ruta y día, sin persona | Sí, con persona | **B**. Decidida por el Owner el 2026-12-30 («Sí, registrá pantallas») |
| D-PLT-USO-06 | ¿Cuánto tiempo se guarda la foto diaria? | 90 días | 13 meses | Sin límite | **B** (permite comparar contra el mismo mes del año anterior) |
| D-PLT-USO-07 | ¿El uso del Owner cuenta igual que el del equipo? | Igual | Separado por rol | Solo equipo | **B** |
| D-PLT-USO-08 | ¿«Disponible» sale del plan, aunque los límites todavía no se aplican? | Sí, desde `planes.ts` | No, todo disponible para todos hasta que se apliquen | — | **A**, marcado como «según plan» |
| D-PLT-USO-09 | ¿Dónde vive el registro de funciones? | En la API (`platform-admin/usage`) | Paquete compartido con el panel | — | **A**; el test lee `AppShell.tsx` como texto |
| D-PLT-USO-10 | ¿El perfil de uso se le muestra también al Owner del negocio? | No, solo Plataforma | Sí, una versión en Reportes | — | **A** por ahora |

## 10. No verificado

- El volumen real de `AuditLog` en producción y el tiempo de las consultas sin índice.
- Que todas las pantallas escriban la acción de auditoría que su nombre sugiere en todos los caminos (la cobertura del §4 sale del catálogo y del schema, no de ejecutar cada pantalla).
- Qué escribe la pantalla Creadores, más allá de `CreatorBookmark`.
- Que la lectura entre negocios de `AuditLog` con la política RLS `negocio` funcione igual para consultas nuevas. Hoy `PlatformInsightsService.audit()` ya lo hace con las acciones `PLATFORM_*`.

## 11. Recomendación

1. Hacer la fase 0 antes del 1/1.
2. Arrancar la fase 1 después del lanzamiento: el registro y los tests son la base de todo lo demás, y ya muestran 35 de las 42 pantallas sin migración.
3. Decidir D-PLT-USO-05 antes de la fase 3, porque es la única que cambia qué se registra de cada negocio.
