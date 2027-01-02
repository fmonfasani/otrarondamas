import type { Prisma } from '@prisma/client';

/**
 * Business audit (OR-B4-041): one catalog of what is recorded, with the name people read
 * and the topic used to filter. Older entries keep their original action names (CREATE,
 * VENTA_CREADA, …); they are named here too, so the trail reads the same for old and new.
 */
export const TOPICS = {
  ventas: 'Ventas',
  pedidos: 'Pedidos',
  devoluciones: 'Devoluciones y reembolsos',
  precios: 'Productos y precios',
  stock: 'Stock',
  caja: 'Caja',
  compras: 'Compras y proveedores',
  equipo: 'Equipo',
  negocio: 'Ajustes del negocio',
  accesos: 'Accesos',
  plataforma: 'Wapsell',
  otros: 'Otros',
} as const;

export type Topic = keyof typeof TOPICS;

/** New actions written from OR-B4-041 on. */
export type AuditAction =
  | 'PRODUCTO_CREADO'
  | 'PRODUCTO_PRECIO_CAMBIADO'
  | 'PRODUCTO_COSTO_CAMBIADO'
  | 'PRODUCTO_PRECIO_SUGERIDO_DESCARTADO'
  | 'OFERTA_CREADA'
  | 'OFERTA_TERMINADA'
  | 'COMBO_CREADO'
  | 'COMBO_EDITADO'
  | 'COMBO_PAUSADO'
  | 'COMBO_REACTIVADO'
  | 'COMBO_TERMINADO'
  | 'COMBO_PUBLICADO'
  | 'COMBO_DESPUBLICADO'
  | 'NEGOCIO_DESCUENTOS_MEDIO_PAGO'
  | 'NEGOCIO_UBICACION'
  // SSD-SUC-001: branches, points of sale and who works in each.
  | 'SUCURSAL_CREADA'
  | 'SUCURSAL_EDITADA'
  | 'SUCURSAL_ACTIVADA'
  | 'SUCURSAL_DESACTIVADA'
  | 'SUCURSAL_SOLO_LECTURA'
  | 'SUCURSAL_TIENDA_ONLINE'
  | 'SUCURSAL_PERSONAS'
  | 'PUNTO_VENTA_CREADO'
  | 'PUNTO_VENTA_EDITADO'
  | 'NEGOCIO_ENVIOS'
  | 'NEGOCIO_TRANSFERENCIA'
  | 'NEGOCIO_MARCA'
  | 'NEGOCIO_LOGO'
  | 'NEGOCIO_PORTADA'
  // D-ALTA-08: «Sugerencias con IA».
  | 'NEGOCIO_IA'
  // D-INT-09 A: the Owner connects or disconnects the store's Mercado Pago account.
  | 'MERCADOPAGO_CONECTADO'
  | 'MERCADOPAGO_DESCONECTADO'
  // OR-B4-074: the Wapsell plan's subscription.
  | 'SUSCRIPCION_INICIADA'
  | 'SUSCRIPCION_ACTIVA'
  | 'SUSCRIPCION_EN_MORA'
  | 'SUSCRIPCION_CANCELADA'
  | 'SUSCRIPCION_PAUSO_TIENDA'
  | 'SUSCRIPCION_CAMBIO_PLAN'
  | 'SUSCRIPCION_PLAN_APLICADO'
  | 'PLATFORM_GRATIFICACION'
  | 'PLATFORM_FACTURA_SUBIDA'
  | 'PLATFORM_FACTURA_QUITADA'
  | 'CLIENTE_MAYORISTA'
  | 'CLIENTE_BAJA'
  | 'CLIENTE_REACTIVADO'
  // OR-B4-081: current account.
  | 'DEUDA_ANTERIOR_ANOTADA'
  | 'DEUDA_ANTERIOR_ANULADA'
  | 'DEUDA_COBRADA'
  // OR-B4-082: rules for selling on credit.
  | 'FIADO_REGLAS'
  | 'FIADO_CLIENTE'
  | 'FIADO_AUTORIZADO'
  | 'ACUERDO_PAGO_ANOTADO'
  | 'ACUERDO_PAGO_ANULADO'
  // OR-B4-083: expenses written by hand.
  | 'GASTO_ANOTADO'
  | 'GASTO_ANULADO'
  | 'PRODUCTO_EDITADO'
  | 'PRODUCTO_ACTIVADO'
  | 'PRODUCTO_DESACTIVADO'
  | 'PRODUCTO_PUBLICADO'
  | 'PRODUCTO_DESPUBLICADO'
  | 'CATEGORIA_EDITADA'
  | 'CATEGORIA_ACTIVADA'
  | 'CATEGORIA_DESACTIVADA'
  | 'PRODUCTOS_MOVIDOS'
  | 'PRESENTACION_CREADA'
  | 'PRESENTACION_EDITADA'
  | 'STOCK_AJUSTE'
  | 'STOCK_CARGA_INICIAL'
  | 'STOCK_CONTEO'
  // SSD-INV-QR-001: product identification, labels and inventory by scanning.
  | 'PRODUCTO_QR_GENERADO'
  | 'PRODUCTO_IDENTIFICADOR_AGREGADO'
  | 'PRODUCTO_IDENTIFICADOR_DESACTIVADO'
  | 'ETIQUETAS_IMPRESION'
  | 'INVENTARIO_SESION_INICIADA'
  | 'INVENTARIO_SESION_CERRADA'
  | 'INVENTARIO_SESION_REABIERTA'
  | 'INVENTARIO_SESION_APROBADA'
  | 'INVENTARIO_SESION_ANULADA'
  // SSD-SUC-001 E3: goods between branches. «TRANSFERENCIA_…» alone is a customer's bank transfer.
  | 'TRANSFERENCIA_STOCK_PEDIDA'
  | 'TRANSFERENCIA_STOCK_APROBADA'
  | 'TRANSFERENCIA_STOCK_RECHAZADA'
  | 'TRANSFERENCIA_STOCK_PREPARANDO'
  | 'TRANSFERENCIA_STOCK_DESPACHADA'
  | 'TRANSFERENCIA_STOCK_RECIBIDA'
  | 'TRANSFERENCIA_STOCK_RESUELTA'
  | 'TRANSFERENCIA_STOCK_CANCELADA'
  | 'PEDIDO_CREADO'
  | 'TRANSFERENCIA_AVISADA'
  | 'TRANSFERENCIA_CONFIRMADA'
  | 'TRANSFERENCIA_RECHAZADA'
  | 'PEDIDO_ESTADO'
  | 'PEDIDOS_PAUSADOS'
  | 'PEDIDOS_REANUDADOS'
  | 'PEDIDO_ASIGNADO'
  | 'ENTREGA_NO_REALIZADA'
  | 'REPARTIDOR_PAGADO'
  | 'CAJA_ABIERTA'
  | 'CAJA_MOVIMIENTO'
  | 'CAJA_ARQUEO'
  | 'CAJA_ARQUEO_AUTORIZADO'
  | 'CAJA_ARQUEO_RECHAZADO'
  | 'CAJA_CONFIGURADA'
  | 'CAJA_MOVIMIENTO_REVERTIDO'
  | 'CAJA_PIN_CONFIGURADO'
  | 'CAJA_CERRADA'
  | 'EQUIPO_INVITACION'
  | 'EQUIPO_ALTA'
  | 'EQUIPO_SUSPENDIDO'
  | 'EQUIPO_REACTIVADO'
  | 'EQUIPO_ROL_CAMBIADO'
  | 'EQUIPO_PERFIL_SUMADO'
  | 'EQUIPO_PERFIL_QUITADO'
  | 'EQUIPO_TRASPASO'
  | 'EQUIPO_BAJA'
  | 'EQUIPO_DELEGACION_ROLES'
  | 'PEDIDO_WAPSELL_CREADO'
  | 'LEGAJO_RECHAZADO'
  | 'EQUIPO_INVITACION_ANULADA'
  | 'EQUIPO_INVITACION_REENVIADA'
  | 'LEGAJO_APROBADO'
  | 'AUDITORIA_EXPORTADA'
  | 'VENTA_ANULADA'
  | 'VENTAS_TOPE_DESCUENTO'
  | 'INVENTARIO_AVISO_VENCIMIENTO'
  | 'MFA_ACTIVADO'
  | 'MFA_DESACTIVADO'
  | 'MFA_RESETEADO'
  | 'MFA_CODIGO_RECUPERACION'
  | 'MFA_CODIGOS_NUEVOS'
  | 'MFA_BLOQUEADO'
  | 'NEGOCIO_REGISTRADO'
  | 'CUIT_CARGADO'
  | 'CUIT_VERIFICADO'
  // SPEC-PROC-001 D-PROC-15/17: suppliers.
  | 'PROVEEDOR_CREADO'
  | 'PROVEEDOR_EDITADO'
  | 'PROVEEDOR_BAJA'
  | 'PROVEEDOR_REACTIVADO'
  // D-DOC-11: a supplier's combo mapped to its components.
  | 'COMBO_PROVEEDOR_GUARDADO'
  | 'COMBO_PROVEEDOR_BORRADO'
  // D-DOC-07: how the supplier writes the quantities.
  | 'PROVEEDOR_FORMATO'
  // D-PROC-17: purchase orders, receptions, payments and returns to suppliers.
  | 'COMPRA_CREADA'
  | 'COMPRA_EDITADA'
  | 'COMPRA_EMITIDA'
  | 'COMPRA_CANCELADA'
  | 'COMPRA_CERRADA'
  | 'COMPRA_RECIBIDA'
  | 'PAGO_PROVEEDOR'
  | 'DEVOLUCION_PROVEEDOR'
  | 'LISTA_PROVEEDOR_APLICADA'
  | 'DOCUMENTO_PROVEEDOR_CARGADO'
  | 'DOCUMENTO_PROVEEDOR_ADJUNTO'
  // SSD-ATR-001 §31: the creators' codes.
  | 'ATRIBUCION_CODIGO_PROPUESTO'
  | 'ATRIBUCION_CODIGO_ACEPTADO'
  | 'ATRIBUCION_CODIGO_RECHAZADO'
  | 'ATRIBUCION_CODIGO_PAUSADO'
  | 'ATRIBUCION_CODIGO_ACTIVADO'
  | 'ATRIBUCION_CODIGO_BAJA'
  // SSD-COL-001 §31: campaigns with creators.
  | 'CAMPANA_CREADA'
  | 'CAMPANA_EDITADA'
  | 'CAMPANA_ABIERTA'
  | 'CAMPANA_POR_CERRAR'
  | 'CAMPANA_CERRADA'
  | 'CAMPANA_CANCELADA'
  | 'ACUERDO_PROPUESTO'
  | 'ACUERDO_CONTRAPROPUESTO'
  | 'ACUERDO_ACEPTADO'
  | 'ACUERDO_RECHAZADO'
  | 'ACUERDO_RETIRADO'
  | 'ACUERDO_INICIADO'
  | 'ACUERDO_CUMPLIDO'
  | 'ACUERDO_INCUMPLIDO'
  | 'ACUERDO_CANCELADO'
  | 'ENTREGABLE_ENVIADO'
  | 'ENTREGABLE_APROBADO'
  | 'ENTREGABLE_CAMBIOS'
  | 'ENTREGABLE_EXTENDIDO'
  | 'ENTREGABLE_VENCIDO'
  // SSD-STL-001 §31: what is owed to the creators.
  | 'LIQUIDACION_CERRADA'
  | 'LIQUIDACION_AJUSTE'
  | 'LIQUIDACION_AJUSTE_ANULADO'
  | 'LIQUIDACION_MONTO_CARGADO'
  | 'LIQUIDACION_PAGO_INFORMADO'
  | 'LIQUIDACION_CONFIRMADA'
  | 'LIQUIDACION_NO_RECIBIDA'
  | 'LIQUIDACION_AVISO'
  | 'LIQUIDACION_RECORDATORIO';

export const ACTIONS: Record<string, { tema: Topic; nombre: string }> = {
  CUIT_CARGADO: { tema: 'negocio', nombre: 'Cargó el CUIT del negocio' },
  NEGOCIO_IA: { tema: 'negocio', nombre: 'Activó o desactivó las Sugerencias con IA' },
  MERCADOPAGO_CONECTADO: { tema: 'negocio', nombre: 'Conectó Mercado Pago' },
  MERCADOPAGO_DESCONECTADO: { tema: 'negocio', nombre: 'Desconectó Mercado Pago' },
  SUSCRIPCION_INICIADA: { tema: 'negocio', nombre: 'Empezó a pagar un plan de Wapsell' },
  SUSCRIPCION_ACTIVA: { tema: 'negocio', nombre: 'Se pagó el plan de Wapsell' },
  SUSCRIPCION_EN_MORA: { tema: 'negocio', nombre: 'No se pudo cobrar el plan de Wapsell' },
  SUSCRIPCION_CANCELADA: { tema: 'negocio', nombre: 'Se dio de baja el plan de Wapsell' },
  SUSCRIPCION_PAUSO_TIENDA: {
    tema: 'negocio',
    nombre: 'La tienda se pausó por 7 días sin pagar el plan',
  },
  // OR-B4-076: the Owner changes the plan (from its next debit), and Wapsell's share of it.
  SUSCRIPCION_CAMBIO_PLAN: { tema: 'negocio', nombre: 'Eligió otro plan de Wapsell' },
  SUSCRIPCION_PLAN_APLICADO: { tema: 'negocio', nombre: 'Empezó el plan de Wapsell que eligió' },
  PLATFORM_GRATIFICACION: {
    tema: 'plataforma',
    nombre: 'Wapsell cambió la gratificación del plan',
  },
  // OR-B4-086: Wapsell's invoices for the plan.
  PLATFORM_FACTURA_SUBIDA: { tema: 'plataforma', nombre: 'Wapsell subió una factura del plan' },
  PLATFORM_FACTURA_QUITADA: { tema: 'plataforma', nombre: 'Wapsell quitó una factura del plan' },
  CUIT_VERIFICADO: { tema: 'negocio', nombre: 'ARCA verificó el CUIT del negocio' },
  PRODUCTO_CREADO: { tema: 'precios', nombre: 'Creó un producto' },
  PRODUCTO_PRECIO_CAMBIADO: { tema: 'precios', nombre: 'Cambió un precio' },
  PRODUCTO_COSTO_CAMBIADO: { tema: 'precios', nombre: 'Actualizó el costo de un producto' },
  PRODUCTO_PRECIO_SUGERIDO_DESCARTADO: { tema: 'precios', nombre: 'Descartó un precio sugerido' },
  OFERTA_CREADA: { tema: 'precios', nombre: 'Creó una oferta' },
  OFERTA_TERMINADA: { tema: 'precios', nombre: 'Terminó una oferta' },
  COMBO_CREADO: { tema: 'precios', nombre: 'Armó un combo' },
  COMBO_EDITADO: { tema: 'precios', nombre: 'Cambió un combo' },
  COMBO_PAUSADO: { tema: 'precios', nombre: 'Pausó un combo' },
  COMBO_REACTIVADO: { tema: 'precios', nombre: 'Reactivó un combo' },
  COMBO_TERMINADO: { tema: 'precios', nombre: 'Terminó un combo' },
  COMBO_PUBLICADO: { tema: 'precios', nombre: 'Publicó un combo en la tienda' },
  COMBO_DESPUBLICADO: { tema: 'precios', nombre: 'Sacó un combo de la tienda' },
  CLIENTE_MAYORISTA: { tema: 'precios', nombre: 'Cambió si un cliente es mayorista' },
  // SSD-CUS-001 D-CUS-01 A: a customer leaves the sale searches and keeps their history.
  CLIENTE_BAJA: { tema: 'ventas', nombre: 'Dio de baja a un cliente' },
  CLIENTE_REACTIVADO: { tema: 'ventas', nombre: 'Reactivó a un cliente' },
  DEUDA_ANTERIOR_ANOTADA: { tema: 'ventas', nombre: 'Anotó una deuda anterior de un cliente' },
  DEUDA_ANTERIOR_ANULADA: { tema: 'ventas', nombre: 'Anuló una deuda anterior de un cliente' },
  DEUDA_COBRADA: { tema: 'ventas', nombre: 'Cobró lo que debía un cliente' },
  FIADO_REGLAS: { tema: 'ventas', nombre: 'Activó o apagó las reglas para fiar' },
  FIADO_CLIENTE: { tema: 'ventas', nombre: 'Cambió cuánto se le fía a un cliente' },
  FIADO_AUTORIZADO: { tema: 'ventas', nombre: 'Fió por encima de la regla' },
  ACUERDO_PAGO_ANOTADO: { tema: 'ventas', nombre: 'Arregló cuotas con un cliente' },
  ACUERDO_PAGO_ANULADO: { tema: 'ventas', nombre: 'Anuló las cuotas de un cliente' },
  NEGOCIO_DESCUENTOS_MEDIO_PAGO: {
    tema: 'precios',
    nombre: 'Cambió los descuentos por medio de pago',
  },
  PRODUCTO_EDITADO: { tema: 'precios', nombre: 'Editó un producto' },
  PRODUCTO_ACTIVADO: { tema: 'precios', nombre: 'Activó un producto' },
  PRODUCTO_DESACTIVADO: { tema: 'precios', nombre: 'Desactivó un producto' },
  PRODUCTO_PUBLICADO: { tema: 'precios', nombre: 'Publicó un producto en la tienda' },
  PRODUCTO_DESPUBLICADO: { tema: 'precios', nombre: 'Sacó un producto de la tienda' },
  CATEGORIA_EDITADA: { tema: 'precios', nombre: 'Editó una categoría' },
  CATEGORIA_ACTIVADA: { tema: 'precios', nombre: 'Activó una categoría' },
  CATEGORIA_DESACTIVADA: { tema: 'precios', nombre: 'Desactivó una categoría' },
  PRODUCTOS_MOVIDOS: { tema: 'precios', nombre: 'Movió productos de categoría' },
  PRESENTACION_CREADA: { tema: 'precios', nombre: 'Agregó una presentación a un producto' },
  PRESENTACION_EDITADA: { tema: 'precios', nombre: 'Editó una presentación' },
  STOCK_AJUSTE: { tema: 'stock', nombre: 'Ajustó el stock' },
  STOCK_CARGA_INICIAL: { tema: 'stock', nombre: 'Cargó el stock inicial' },
  STOCK_CONTEO: { tema: 'stock', nombre: 'Registró un conteo físico' },
  PRODUCTO_QR_GENERADO: { tema: 'stock', nombre: 'Generó el QR de un producto' },
  PRODUCTO_IDENTIFICADOR_AGREGADO: { tema: 'stock', nombre: 'Asoció un código a un producto' },
  PRODUCTO_IDENTIFICADOR_DESACTIVADO: {
    tema: 'stock',
    nombre: 'Desactivó un código de un producto',
  },
  ETIQUETAS_IMPRESION: { tema: 'stock', nombre: 'Preparó etiquetas para imprimir' },
  INVENTARIO_SESION_INICIADA: { tema: 'stock', nombre: 'Empezó un inventario por escaneo' },
  INVENTARIO_SESION_CERRADA: { tema: 'stock', nombre: 'Terminó de contar un inventario' },
  INVENTARIO_SESION_REABIERTA: { tema: 'stock', nombre: 'Volvió a contar un inventario' },
  INVENTARIO_SESION_APROBADA: { tema: 'stock', nombre: 'Aprobó los ajustes de un inventario' },
  INVENTARIO_SESION_ANULADA: { tema: 'stock', nombre: 'Anuló un inventario' },
  TRANSFERENCIA_STOCK_PEDIDA: { tema: 'stock', nombre: 'Pidió mercadería a otra sucursal' },
  TRANSFERENCIA_STOCK_APROBADA: { tema: 'stock', nombre: 'Aprobó enviar mercadería' },
  TRANSFERENCIA_STOCK_RECHAZADA: { tema: 'stock', nombre: 'Rechazó un pedido de mercadería' },
  TRANSFERENCIA_STOCK_PREPARANDO: { tema: 'stock', nombre: 'Empezó a preparar mercadería' },
  TRANSFERENCIA_STOCK_DESPACHADA: {
    tema: 'stock',
    nombre: 'Despachó mercadería a otra sucursal',
  },
  TRANSFERENCIA_STOCK_RECIBIDA: { tema: 'stock', nombre: 'Recibió mercadería de otra sucursal' },
  TRANSFERENCIA_STOCK_RESUELTA: {
    tema: 'stock',
    nombre: 'Resolvió la diferencia de una transferencia',
  },
  TRANSFERENCIA_STOCK_CANCELADA: { tema: 'stock', nombre: 'Canceló un pedido de mercadería' },
  GASTO_ANOTADO: { tema: 'caja', nombre: 'Anotó un gasto' },
  GASTO_ANULADO: { tema: 'caja', nombre: 'Anuló un gasto' },
  PROVEEDOR_CREADO: { tema: 'compras', nombre: 'Agregó un proveedor' },
  PROVEEDOR_EDITADO: { tema: 'compras', nombre: 'Editó los datos de un proveedor' },
  PROVEEDOR_BAJA: { tema: 'compras', nombre: 'Dio de baja a un proveedor' },
  PROVEEDOR_REACTIVADO: { tema: 'compras', nombre: 'Reactivó a un proveedor' },
  COMBO_PROVEEDOR_GUARDADO: { tema: 'compras', nombre: 'Armó o cambió un combo de un proveedor' },
  COMBO_PROVEEDOR_BORRADO: { tema: 'compras', nombre: 'Borró un combo de un proveedor' },
  PROVEEDOR_FORMATO: { tema: 'compras', nombre: 'Cambió cómo escribe las cantidades un proveedor' },
  COMPRA_CREADA: { tema: 'compras', nombre: 'Armó una orden de compra' },
  COMPRA_EDITADA: { tema: 'compras', nombre: 'Editó una orden de compra en borrador' },
  COMPRA_EMITIDA: { tema: 'compras', nombre: 'Emitió una orden de compra' },
  COMPRA_CANCELADA: { tema: 'compras', nombre: 'Canceló una orden de compra' },
  COMPRA_CERRADA: { tema: 'compras', nombre: 'Cerró una orden de compra con faltante' },
  COMPRA_RECIBIDA: { tema: 'compras', nombre: 'Recibió mercadería de una compra' },
  PAGO_PROVEEDOR: { tema: 'compras', nombre: 'Registró un pago a un proveedor' },
  DEVOLUCION_PROVEEDOR: { tema: 'compras', nombre: 'Devolvió mercadería a un proveedor' },
  // D-PROC-11 / D-PROC-17: a supplier's price list applied to its costs.
  LISTA_PROVEEDOR_APLICADA: {
    tema: 'compras',
    nombre: 'Aplicó la lista de precios de un proveedor',
  },
  DOCUMENTO_PROVEEDOR_CARGADO: {
    tema: 'compras',
    nombre: 'Cargó una factura, remito o nota de un proveedor',
  },
  DOCUMENTO_PROVEEDOR_ADJUNTO: {
    tema: 'compras',
    nombre: 'Adjuntó la foto de un documento de un proveedor',
  },
  ATRIBUCION_CODIGO_PROPUESTO: { tema: 'ventas', nombre: 'Le propuso un código a un creador' },
  ATRIBUCION_CODIGO_ACEPTADO: { tema: 'ventas', nombre: 'El creador aceptó su código' },
  ATRIBUCION_CODIGO_RECHAZADO: { tema: 'ventas', nombre: 'El creador rechazó su código' },
  ATRIBUCION_CODIGO_PAUSADO: { tema: 'ventas', nombre: 'Se pausó el código de un creador' },
  ATRIBUCION_CODIGO_ACTIVADO: {
    tema: 'ventas',
    nombre: 'Volvió a activar el código de un creador',
  },
  ATRIBUCION_CODIGO_BAJA: { tema: 'ventas', nombre: 'Se dio de baja el código de un creador' },
  CAMPANA_CREADA: { tema: 'negocio', nombre: 'Creó una campaña con creadores' },
  CAMPANA_EDITADA: { tema: 'negocio', nombre: 'Cambió una campaña' },
  CAMPANA_ABIERTA: { tema: 'negocio', nombre: 'Abrió una campaña' },
  CAMPANA_POR_CERRAR: { tema: 'negocio', nombre: 'Una campaña terminó con acuerdos pendientes' },
  CAMPANA_CERRADA: { tema: 'negocio', nombre: 'Se cerró una campaña' },
  CAMPANA_CANCELADA: { tema: 'negocio', nombre: 'Canceló una campaña' },
  ACUERDO_PROPUESTO: { tema: 'negocio', nombre: 'Le propuso un acuerdo a un creador' },
  ACUERDO_CONTRAPROPUESTO: {
    tema: 'negocio',
    nombre: 'Se propusieron otros términos en un acuerdo',
  },
  ACUERDO_ACEPTADO: { tema: 'negocio', nombre: 'Se aceptó un acuerdo con un creador' },
  ACUERDO_RECHAZADO: { tema: 'negocio', nombre: 'El creador rechazó un acuerdo' },
  ACUERDO_RETIRADO: { tema: 'negocio', nombre: 'Retiró la propuesta a un creador' },
  ACUERDO_INICIADO: { tema: 'negocio', nombre: 'Empezó un acuerdo con un creador' },
  ACUERDO_CUMPLIDO: { tema: 'negocio', nombre: 'Se cumplió un acuerdo con un creador' },
  ACUERDO_INCUMPLIDO: { tema: 'negocio', nombre: 'Marcó un acuerdo como incumplido' },
  ACUERDO_CANCELADO: { tema: 'negocio', nombre: 'Se canceló un acuerdo con un creador' },
  ENTREGABLE_ENVIADO: { tema: 'negocio', nombre: 'El creador envió una publicación' },
  ENTREGABLE_APROBADO: { tema: 'negocio', nombre: 'Aprobó una publicación' },
  ENTREGABLE_CAMBIOS: { tema: 'negocio', nombre: 'Pidió cambios en una publicación' },
  ENTREGABLE_EXTENDIDO: { tema: 'negocio', nombre: 'Dio más plazo para una publicación' },
  ENTREGABLE_VENCIDO: { tema: 'negocio', nombre: 'Venció una publicación sin enviar' },
  LIQUIDACION_CERRADA: { tema: 'negocio', nombre: 'Cerró el mes de la cuenta con un creador' },
  LIQUIDACION_AJUSTE: { tema: 'negocio', nombre: 'Ajustó la cuenta con un creador' },
  LIQUIDACION_AJUSTE_ANULADO: {
    tema: 'negocio',
    nombre: 'Anuló un ajuste de la cuenta con un creador',
  },
  LIQUIDACION_MONTO_CARGADO: { tema: 'negocio', nombre: 'Cargó un honorario a convenir' },
  LIQUIDACION_PAGO_INFORMADO: { tema: 'negocio', nombre: 'Informó un pago a un creador' },
  LIQUIDACION_CONFIRMADA: { tema: 'negocio', nombre: 'El creador confirmó que le pagaron' },
  LIQUIDACION_NO_RECIBIDA: { tema: 'negocio', nombre: 'El creador avisó que no le llegó un pago' },
  LIQUIDACION_AVISO: { tema: 'negocio', nombre: 'Wapsell avisó que hay una cuenta para pagar' },
  LIQUIDACION_RECORDATORIO: {
    tema: 'negocio',
    nombre: 'Wapsell recordó una cuenta sin pagar',
  },
  CAJA_ABIERTA: { tema: 'caja', nombre: 'Abrió la caja' },
  CAJA_MOVIMIENTO: { tema: 'caja', nombre: 'Registró un movimiento de caja' },
  CAJA_ARQUEO: { tema: 'caja', nombre: 'Hizo un arqueo' },
  CAJA_ARQUEO_AUTORIZADO: { tema: 'caja', nombre: 'Autorizó una diferencia de caja' },
  CAJA_ARQUEO_RECHAZADO: { tema: 'caja', nombre: 'Rechazó una diferencia de caja' },
  CAJA_CONFIGURADA: { tema: 'caja', nombre: 'Cambió el tope de diferencia de caja' },
  CAJA_MOVIMIENTO_REVERTIDO: { tema: 'caja', nombre: 'Revirtió un movimiento de caja' },
  CAJA_PIN_CONFIGURADO: { tema: 'caja', nombre: 'Configuró su PIN de caja' },
  CAJA_CERRADA: { tema: 'caja', nombre: 'Cerró la caja' },
  EQUIPO_INVITACION: { tema: 'equipo', nombre: 'Invitó a alguien al equipo' },
  EQUIPO_ALTA: { tema: 'equipo', nombre: 'Se sumó al equipo' },
  EQUIPO_SUSPENDIDO: { tema: 'equipo', nombre: 'Suspendió a alguien del equipo' },
  EQUIPO_REACTIVADO: { tema: 'equipo', nombre: 'Reactivó a alguien del equipo' },
  EQUIPO_ROL_CAMBIADO: { tema: 'equipo', nombre: 'Cambió el rol de alguien del equipo' },
  EQUIPO_PERFIL_SUMADO: { tema: 'equipo', nombre: 'Le sumó un perfil a alguien del equipo' },
  EQUIPO_PERFIL_QUITADO: { tema: 'equipo', nombre: 'Le quitó un perfil a alguien del equipo' },
  EQUIPO_DELEGACION_ROLES: {
    tema: 'equipo',
    nombre: 'Habilitó o quitó asignar roles a un Administrador',
  },
  EQUIPO_BAJA: { tema: 'equipo', nombre: 'Dio de baja a alguien del equipo' },
  LEGAJO_RECHAZADO: { tema: 'equipo', nombre: 'Rechazó un legajo' },
  EQUIPO_TRASPASO: {
    tema: 'equipo',
    nombre: 'Pasó el trabajo pendiente de alguien a otra persona',
  },
  EQUIPO_INVITACION_ANULADA: { tema: 'equipo', nombre: 'Anuló una invitación' },
  EQUIPO_INVITACION_REENVIADA: { tema: 'equipo', nombre: 'Reenvió una invitación' },
  LEGAJO_APROBADO: { tema: 'equipo', nombre: 'Aprobó un legajo' },
  AUDITORIA_EXPORTADA: { tema: 'otros', nombre: 'Descargó la auditoría' },
  VENTA_ANULADA: { tema: 'ventas', nombre: 'Anuló una venta' },
  VENTAS_TOPE_DESCUENTO: { tema: 'ventas', nombre: 'Cambió el tope de descuento manual' },
  INVENTARIO_AVISO_VENCIMIENTO: {
    tema: 'stock',
    nombre: 'Cambió con cuántos días de anticipación avisa los vencimientos',
  },
  MFA_ACTIVADO: { tema: 'accesos', nombre: 'Activó la verificación en dos pasos' },
  MFA_DESACTIVADO: { tema: 'accesos', nombre: 'Desactivó la verificación en dos pasos' },
  MFA_RESETEADO: { tema: 'accesos', nombre: 'Reseteó la verificación en dos pasos de alguien' },
  MFA_CODIGO_RECUPERACION: { tema: 'accesos', nombre: 'Entró con un código de recuperación' },
  MFA_CODIGOS_NUEVOS: { tema: 'accesos', nombre: 'Generó códigos de recuperación nuevos' },
  NEGOCIO_REGISTRADO: { tema: 'negocio', nombre: 'Registró el negocio' },
  SUCURSAL_CREADA: { tema: 'negocio', nombre: 'Abrió una sucursal' },
  SUCURSAL_EDITADA: { tema: 'negocio', nombre: 'Cambió los datos de una sucursal' },
  SUCURSAL_ACTIVADA: { tema: 'negocio', nombre: 'Activó una sucursal' },
  SUCURSAL_DESACTIVADA: { tema: 'negocio', nombre: 'Desactivó una sucursal' },
  SUCURSAL_SOLO_LECTURA: {
    tema: 'negocio',
    nombre: 'Una sucursal quedó en solo lectura por el plan',
  },
  SUCURSAL_TIENDA_ONLINE: {
    tema: 'negocio',
    nombre: 'Cambió la sucursal que atiende la tienda online',
  },
  SUCURSAL_PERSONAS: { tema: 'equipo', nombre: 'Cambió dónde trabaja una persona' },
  PUNTO_VENTA_CREADO: { tema: 'negocio', nombre: 'Creó un punto de venta' },
  PUNTO_VENTA_EDITADO: { tema: 'negocio', nombre: 'Cambió un punto de venta' },
  NEGOCIO_UBICACION: { tema: 'negocio', nombre: 'Cambió la ubicación en el mapa' },
  NEGOCIO_ENVIOS: { tema: 'negocio', nombre: 'Cambió los envíos y el retiro' },
  NEGOCIO_TRANSFERENCIA: { tema: 'negocio', nombre: 'Cambió el cobro por transferencia' },
  NEGOCIO_MARCA: { tema: 'negocio', nombre: 'Cambió la marca de la tienda' },
  NEGOCIO_LOGO: { tema: 'negocio', nombre: 'Cambió el logo del negocio' },
  NEGOCIO_PORTADA: { tema: 'negocio', nombre: 'Cambió la portada del negocio' },
  MFA_BLOQUEADO: { tema: 'accesos', nombre: 'Verificación bloqueada por intentos fallidos' },
  // Older names, still in the data.
  CREAR_VENTA: { tema: 'ventas', nombre: 'Registró una venta' },
  VENTA_CREADA: { tema: 'ventas', nombre: 'Registró una venta' },
  ACTUALIZAR_VENTA: { tema: 'ventas', nombre: 'Modificó una venta' },
  CANCELAR_ORDEN: { tema: 'pedidos', nombre: 'Canceló un pedido' },
  PEDIDO_CANCELADO: { tema: 'pedidos', nombre: 'Canceló un pedido' },
  PEDIDO_CREADO: { tema: 'pedidos', nombre: 'Entró un pedido pagado' },
  TRANSFERENCIA_AVISADA: { tema: 'pedidos', nombre: 'Un cliente avisó que transfirió' },
  TRANSFERENCIA_CONFIRMADA: { tema: 'pedidos', nombre: 'Confirmó que llegó una transferencia' },
  TRANSFERENCIA_RECHAZADA: { tema: 'pedidos', nombre: 'Dijo que una transferencia no llegó' },
  PEDIDO_ESTADO: { tema: 'pedidos', nombre: 'Cambió el estado de un pedido' },
  PEDIDOS_PAUSADOS: { tema: 'pedidos', nombre: 'Pausó los pedidos nuevos' },
  PEDIDOS_REANUDADOS: { tema: 'pedidos', nombre: 'Volvió a tomar pedidos' },
  PEDIDO_ASIGNADO: { tema: 'pedidos', nombre: 'Le dio un envío a un repartidor' },
  ENTREGA_NO_REALIZADA: { tema: 'pedidos', nombre: 'No pudo entregar un pedido' },
  REPARTIDOR_PAGADO: { tema: 'pedidos', nombre: 'Le pagó los envíos a un repartidor' },
  // OR-B4-067: who of the team blocked a customer or a creator in the chats.
  PERSONA_BLOQUEADA: { tema: 'negocio', nombre: 'Bloqueó a una persona en los chats' },
  PERSONA_DESBLOQUEADA: { tema: 'negocio', nombre: 'Desbloqueó a una persona en los chats' },
  PAGO: { tema: 'ventas', nombre: 'Registró un pago' },
  REEMBOLSO: { tema: 'devoluciones', nombre: 'Hizo un reembolso' },
  REEMBOLSO_ENQUEUED: { tema: 'devoluciones', nombre: 'Pidió un reembolso online' },
  REEMBOLSO_COMPLETADO: { tema: 'devoluciones', nombre: 'Reembolso online completado' },
  REEMBOLSO_FALLIDO: { tema: 'devoluciones', nombre: 'Reembolso online fallido' },
  REEMBOLSO_ERROR: { tema: 'devoluciones', nombre: 'Error en un reembolso online' },
  REEMBOLSO_RETRY_SCHEDULED: { tema: 'devoluciones', nombre: 'Reintento de reembolso' },
  AUTORIZAR: { tema: 'devoluciones', nombre: 'Autorizó una devolución' },
  RECIBIR: { tema: 'devoluciones', nombre: 'Recibió una devolución' },
  CAMBIO: { tema: 'devoluciones', nombre: 'Hizo un cambio' },
  CANCELAR: { tema: 'devoluciones', nombre: 'Canceló una devolución' },
  LOGIN: { tema: 'accesos', nombre: 'Inició sesión' },
  LOGOUT: { tema: 'accesos', nombre: 'Cerró sesión' },
  PLATFORM_VIEW: { tema: 'plataforma', nombre: 'Wapsell abrió el negocio' },
  PLATFORM_CREATE: { tema: 'plataforma', nombre: 'Wapsell creó el negocio' },
  PLATFORM_ROL_DISENADO: { tema: 'plataforma', nombre: 'Wapsell diseñó un rol' },
  PLATFORM_ROL_BAJA: { tema: 'plataforma', nombre: 'Wapsell dio de baja un rol' },
  PLATFORM_PEDIDO_ATENDIDO: { tema: 'plataforma', nombre: 'Wapsell atendió un pedido' },
  PLATFORM_PLAN_CAMBIADO: { tema: 'plataforma', nombre: 'Wapsell cambió el plan del negocio' },
  PLATFORM_SUSPENDIO_TIENDA: { tema: 'plataforma', nombre: 'Wapsell suspendió la tienda' },
  PLATFORM_SUSPENDIO_PRODUCTO: { tema: 'plataforma', nombre: 'Wapsell suspendió un producto' },
  PLATFORM_SUSPENDIO_OPINION: {
    tema: 'plataforma',
    nombre: 'Wapsell suspendió la opinión de un cliente',
  },
  PLATFORM_LEVANTO_SUSPENSION_OPINION: {
    tema: 'plataforma',
    nombre: 'Wapsell levantó la suspensión de una opinión',
  },
  PLATFORM_LEVANTO_SUSPENSION_TIENDA: {
    tema: 'plataforma',
    nombre: 'Wapsell levantó la suspensión de la tienda',
  },
  PLATFORM_LEVANTO_SUSPENSION_PRODUCTO: {
    tema: 'plataforma',
    nombre: 'Wapsell levantó la suspensión de un producto',
  },
  // PLAN-PLT-USO-002 fase 5: a guide for the Owner, prepared as a draft in Plataforma's mail.
  PLATFORM_GUIA_PREPARADA: {
    tema: 'plataforma',
    nombre: 'Wapsell preparó una guía para el Owner',
  },
  PEDIDO_WAPSELL_CREADO: { tema: 'plataforma', nombre: 'Hizo un pedido a Wapsell' },
  // D-PLT-09 A: the design system's changes, written since DSM Stage 3 under these names.
  DESIGN_DRAFT_SAVE: { tema: 'plataforma', nombre: 'Wapsell guardó un borrador del diseño' },
  DESIGN_DRAFT_DISCARD: { tema: 'plataforma', nombre: 'Wapsell descartó el borrador del diseño' },
  DESIGN_PUBLISH: { tema: 'plataforma', nombre: 'Wapsell publicó el diseño' },
  DESIGN_RESTORE: { tema: 'plataforma', nombre: 'Wapsell restauró una versión del diseño' },
};

/** Generic CREATE/UPDATE are read by what they touched. */
const ENTITY_TOPIC: Record<string, Topic> = {
  Empresa: 'negocio',
  Usuario: 'equipo',
  Venta: 'ventas',
  Pedido: 'pedidos',
  Producto: 'precios',
  DevolucionCliente: 'devoluciones',
  Proveedor: 'compras',
};

export function describeAction(accion: string, entidad: string): { tema: Topic; nombre: string } {
  const known = ACTIONS[accion];
  if (known) return known;
  const tema = ENTITY_TOPIC[entidad] ?? 'otros';
  if (accion === 'UPDATE' && entidad === 'Usuario') return { tema, nombre: 'Cambió sus datos' };
  if (accion === 'UPDATE' && entidad === 'Empresa')
    return { tema, nombre: 'Cambió los datos del negocio' };
  if (accion === 'UPDATE') return { tema, nombre: `Modificó ${entidad}` };
  if (accion === 'CREATE') return { tema, nombre: `Creó ${entidad}` };
  return { tema, nombre: accion };
}

/** Prisma condition for «entries of this topic», old and new names alike. */
export function topicWhere(tema: Topic): Prisma.AuditLogWhereInput {
  const actions = Object.entries(ACTIONS)
    .filter(([, a]) => a.tema === tema)
    .map(([name]) => name);
  const entities = Object.entries(ENTITY_TOPIC)
    .filter(([, t]) => t === tema)
    .map(([name]) => name);
  const or: Prisma.AuditLogWhereInput[] = [];
  if (actions.length) or.push({ accion: { in: actions } });
  if (entities.length)
    or.push({ accion: { in: ['CREATE', 'UPDATE'] }, entidadAfectada: { in: entities } });
  return or.length ? { OR: or } : { id: { in: [] } };
}

export const isTopic = (value: unknown): value is Topic =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(TOPICS, value);

/** Never shown, even to the Owner: secrets that could end up in before/after values. */
const SECRET_KEY = /pass(word)?|hash|token|secret|clave|accessToken|refreshToken|apiKey/i;

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEY.test(k) ? '••••' : redact(v),
      ]),
    );
  }
  return value;
}

/** Field by field: what changed between before and after (both already redacted). */
export function changesOf(before: unknown, after: unknown) {
  const a = (before && typeof before === 'object' ? before : {}) as Record<string, unknown>;
  const b = (after && typeof after === 'object' ? after : {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => ({ campo: k, antes: a[k] ?? null, despues: b[k] ?? null }));
}

type AuditWriter = {
  auditLog: { create: (args: { data: Prisma.AuditLogUncheckedCreateInput }) => Promise<unknown> };
};

type AuditBatchWriter = {
  auditLog: {
    createMany: (args: { data: Prisma.AuditLogCreateManyInput[] }) => Promise<unknown>;
  };
};

export type AuditEntry = {
  accion: AuditAction;
  entidad: string;
  entidadId?: string | null;
  antes?: unknown;
  despues?: unknown;
  motivo?: string | null;
};

const json = (v: unknown) =>
  v === undefined || v === null
    ? undefined
    : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

const rowOf = (companyId: string, usuarioId: string | null, entry: AuditEntry) => ({
  businessId: companyId,
  usuarioId,
  accion: entry.accion,
  entidadAfectada: entry.entidad,
  entidadId: entry.entidadId ?? null,
  valoresAnteriores: json(entry.antes),
  valoresPosteriores: json(entry.despues),
  motivo: entry.motivo ?? null,
});

/** Writes one entry, inside the caller's transaction when it has one. */
export function recordAudit(
  db: AuditWriter,
  companyId: string,
  usuarioId: string | null,
  entry: AuditEntry,
) {
  return db.auditLog.create({ data: rowOf(companyId, usuarioId, entry) });
}

/** Many entries in one statement (a change applied to many records at once). */
export function recordAuditMany(
  db: AuditBatchWriter,
  companyId: string,
  usuarioId: string | null,
  entries: AuditEntry[],
) {
  return db.auditLog.createMany({
    data: entries.map((entry) => rowOf(companyId, usuarioId, entry)),
  });
}
