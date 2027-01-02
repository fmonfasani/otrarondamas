import type { PlanWapsell } from '@prisma/client';

/**
 * PLAN-PLT-USO-002 §6 — the one registry of what Wapsell offers a Business, in three levels:
 * módulo (a section of the panel's menu), función (a screen of that section) and subfunción (one
 * thing a person does there). Each subfunción says how its use is measured.
 *
 * Coverage is enforced by `feature-registry.spec.ts`: every screen of the panel's menu
 * (`apps/wapsell-remix/app/components/panel/AppShell.tsx`) is a función here, and every action of
 * the business audit catalog (`auditoria/audit-catalog.ts`) is in a subfunción or in
 * `NOT_USAGE_ACTIONS`. A new screen or action without a place here fails the build.
 *
 * Table names, columns and filters below are static code (never input); they are checked against
 * the Prisma schema by the same spec.
 */

/** Where the use of a subfunción is read. */
export type UsageSignal =
  /** Rows of the Business's audit log (`AuditLog.accion`), with who did it. */
  | { tipo: 'auditoria'; acciones: readonly string[] }
  /**
   * Rows of a table of the Business: `tabla` (Prisma model name), its date column, an optional
   * extra SQL condition and the column of the team member who did it (`personaUser`: that column
   * holds a `User.id`, mapped to the `Usuario.id` the audit log uses, so a person counts once).
   */
  | {
      tipo: 'tabla';
      tabla: string;
      fecha: string;
      filtro?: string;
      persona?: string;
      personaUser?: boolean;
    }
  /** Something the Business has set up now (no date): read from `Empresa`. */
  | { tipo: 'configuracion'; prueba: (empresa: UsageBusiness) => boolean }
  /**
   * Times the team opened a screen (PLAN-PLT-USO-002 fase 3, D-PLT-USO-05 B): the panel tags the
   * request with the screen's path and the API counts it per Business and day, never who.
   */
  | { tipo: 'pantalla'; ruta: string };

/** What the configuration signals can read of a Business. */
export interface UsageBusiness {
  configuracion: unknown;
  iaHabilitada: boolean;
  cuitEstado: string | null;
}

export interface Subfuncion {
  clave: string;
  nombre: string;
  senales: readonly UsageSignal[];
  /** The smallest plan that includes it (planes.ts `suma`). Absent: every plan. */
  desdePlan?: PlanWapsell;
}

export interface Funcion {
  clave: string;
  nombre: string;
  /** The screen's path after `/panel` in the menu (`''` is Inicio). */
  ruta: string;
  subfunciones: readonly Subfuncion[];
}

export interface Modulo {
  /** The menu section's `key` in AppShell.tsx, or a transversal area. */
  clave: string;
  nombre: string;
  funciones: readonly Funcion[];
}

const audit = (...acciones: string[]): UsageSignal => ({ tipo: 'auditoria', acciones });
const table = (
  tabla: string,
  options: { fecha?: string; filtro?: string; persona?: string; personaUser?: boolean } = {},
): UsageSignal => ({ tipo: 'tabla', tabla, fecha: options.fecha ?? 'createdAt', ...options });
const screen = (ruta: string): UsageSignal => ({ tipo: 'pantalla', ruta });
/** A quoted SQL column name. */
const q = (column: string) => `"${column}"`;

const config = (cfg: unknown) => (cfg ?? {}) as Record<string, unknown>;
const filled = (v: unknown) => typeof v === 'string' && v.trim() !== '';

export const MODULES: readonly Modulo[] = [
  {
    clave: 'inicio',
    nombre: 'Inicio',
    funciones: [
      {
        clave: 'inicio',
        nombre: 'Inicio',
        ruta: '',
        subfunciones: [{ clave: 'inicio.ver', nombre: 'Mirar el tablero', senales: [screen('/')] }],
      },
    ],
  },
  {
    clave: 'mensajeria',
    nombre: 'Mensajería',
    funciones: [
      {
        clave: 'mensajes',
        nombre: 'Mensajes',
        ruta: '/mensajes',
        subfunciones: [
          {
            clave: 'mensajes.responder',
            nombre: 'Responder a clientes',
            senales: [
              table('Message', {
                filtro: '"authorUserId" IS NOT NULL AND NOT "automatic"',
                persona: 'authorUserId',
                personaUser: true,
              }),
            ],
          },
          {
            clave: 'mensajes.adjuntos',
            nombre: 'Mandar fotos, archivos o audios',
            senales: [
              table('Message', {
                filtro: `${q('authorUserId')} IS NOT NULL AND ${q('type')}::text IN ('IMAGE', 'FILE', 'VOICE')`,
                persona: 'authorUserId',
                personaUser: true,
              }),
            ],
          },
          {
            clave: 'mensajes.reenviar',
            nombre: 'Reenviar mensajes',
            senales: [
              table('Message', {
                filtro: '"authorUserId" IS NOT NULL AND "forwarded"',
                persona: 'authorUserId',
                personaUser: true,
              }),
            ],
          },
          {
            clave: 'mensajes.automaticos',
            nombre: 'Saludo y ausencia automáticos',
            senales: [table('Message', { filtro: '"automatic"' })],
          },
          {
            clave: 'mensajes.reacciones',
            nombre: 'Reaccionar y destacar',
            senales: [
              table('Reaction', { persona: 'userId', personaUser: true }),
              table('MessageStar', { persona: 'userId', personaUser: true }),
            ],
          },
          {
            clave: 'mensajes.encuestas',
            nombre: 'Encuestas',
            senales: [table('Poll')],
            desdePlan: 'CADENA',
          },
          {
            clave: 'mensajes.programados',
            nombre: 'Mensajes programados',
            senales: [table('ScheduledMessage')],
            desdePlan: 'CADENA',
          },
          {
            clave: 'mensajes.etiquetas',
            nombre: 'Etiquetar clientes',
            senales: [table('CustomerLabelAssignment')],
          },
          {
            clave: 'mensajes.respuestas-rapidas',
            nombre: 'Respuestas rápidas configuradas',
            senales: [
              {
                tipo: 'configuracion',
                prueba: (e) => {
                  const list = config(e.configuracion).respuestasRapidas;
                  return Array.isArray(list) && list.length > 0;
                },
              },
            ],
          },
          {
            clave: 'mensajes.bloquear',
            nombre: 'Bloquear personas',
            senales: [audit('PERSONA_BLOQUEADA', 'PERSONA_DESBLOQUEADA')],
          },
        ],
      },
    ],
  },
  {
    clave: 'pedidos',
    nombre: 'Pedidos',
    funciones: [
      {
        clave: 'pedidos',
        nombre: 'Pedidos',
        ruta: '/pedidos',
        subfunciones: [
          { clave: 'pedidos.recibir', nombre: 'Recibir pedidos', senales: [table('Pedido')] },
          {
            clave: 'pedidos.estado',
            nombre: 'Cambiar el estado',
            senales: [audit('PEDIDO_ESTADO', 'PEDIDO_CREADO')],
          },
          {
            clave: 'pedidos.cancelar',
            nombre: 'Cancelar pedidos',
            senales: [audit('PEDIDO_CANCELADO', 'CANCELAR_ORDEN')],
          },
          {
            clave: 'pedidos.envio',
            nombre: 'Pedidos con envío',
            senales: [table('Pedido', { filtro: `${q('tipoEntrega')}::text = 'ENVIO'` })],
          },
        ],
      },
      {
        clave: 'pedidos-vivo',
        nombre: 'Pedidos en vivo',
        ruta: '/pedidos/vivo',
        subfunciones: [
          {
            clave: 'pedidos-vivo.pausar',
            nombre: 'Pausar y reanudar pedidos',
            senales: [audit('PEDIDOS_PAUSADOS', 'PEDIDOS_REANUDADOS')],
          },
          {
            clave: 'pedidos-vivo.ver',
            nombre: 'Mirar la cola',
            senales: [screen('/pedidos/vivo')],
          },
        ],
      },
      {
        // D-PAY-22..27: orders paid by transfer, confirmed by the business.
        clave: 'transferencias',
        nombre: 'Transferencias',
        ruta: '/pedidos/transferencias',
        subfunciones: [
          {
            clave: 'transferencias.confirmar',
            nombre: 'Confirmar transferencias',
            senales: [
              audit('TRANSFERENCIA_AVISADA', 'TRANSFERENCIA_CONFIRMADA', 'TRANSFERENCIA_RECHAZADA'),
            ],
          },
        ],
      },
      {
        clave: 'entregas',
        nombre: 'Entregas',
        ruta: '/pedidos/entregas',
        subfunciones: [
          {
            clave: 'entregas.asignar',
            nombre: 'Asignar repartidor',
            senales: [audit('PEDIDO_ASIGNADO', 'ENTREGA_NO_REALIZADA')],
            desdePlan: 'CADENA',
          },
          {
            clave: 'entregas.pagar',
            nombre: 'Pagar a repartidores',
            senales: [audit('REPARTIDOR_PAGADO'), table('PagoRepartidor')],
            desdePlan: 'CADENA',
          },
          {
            clave: 'entregas.seguimiento',
            nombre: 'Seguimiento en vivo',
            senales: [table('PosicionRepartidor', { persona: 'usuarioId' })],
            desdePlan: 'CADENA',
          },
        ],
      },
    ],
  },
  {
    clave: 'ventas',
    nombre: 'Ventas',
    funciones: [
      {
        clave: 'ventas',
        nombre: 'Ventas',
        ruta: '/ventas',
        subfunciones: [
          {
            clave: 'ventas.registrar',
            nombre: 'Registrar ventas en el mostrador',
            senales: [
              table('Venta', { filtro: "estado::text <> 'ANULADA'", persona: 'usuarioId' }),
              audit('CREAR_VENTA', 'VENTA_CREADA', 'PAGO'),
            ],
          },
          {
            clave: 'ventas.cliente',
            nombre: 'Vender a un cliente identificado',
            senales: [table('Venta', { filtro: '"clienteId" IS NOT NULL', persona: 'usuarioId' })],
          },
          {
            clave: 'ventas.descuento',
            nombre: 'Aplicar descuentos',
            senales: [
              table('Venta', { filtro: 'descuento > 0', persona: 'usuarioId' }),
              audit('VENTAS_TOPE_DESCUENTO'),
            ],
          },
          {
            clave: 'ventas.mercadopago',
            nombre: 'Cobrar con Mercado Pago o QR',
            senales: [
              table('Pago', {
                filtro: "medio IN ('MERCADOPAGO', 'QR') AND estado::text = 'APROBADO'",
                persona: 'usuarioId',
              }),
            ],
          },
        ],
      },
      {
        clave: 'historial',
        nombre: 'Historial',
        ruta: '/ventas/historial',
        subfunciones: [
          {
            clave: 'historial.anular',
            nombre: 'Anular o modificar ventas',
            senales: [audit('VENTA_ANULADA', 'ACTUALIZAR_VENTA')],
          },
          {
            clave: 'historial.ver',
            nombre: 'Consultar el historial',
            senales: [screen('/ventas/historial')],
          },
        ],
      },
      {
        clave: 'devoluciones',
        nombre: 'Devoluciones',
        ruta: '/devoluciones',
        subfunciones: [
          {
            clave: 'devoluciones.gestionar',
            nombre: 'Autorizar, recibir y cambiar',
            senales: [
              table('DevolucionCliente', { persona: 'creadoPorId' }),
              audit('AUTORIZAR', 'RECIBIR', 'CAMBIO', 'CANCELAR'),
            ],
          },
          {
            clave: 'devoluciones.reembolsar',
            nombre: 'Reembolsar',
            senales: [audit('REEMBOLSO', 'REEMBOLSO_ENQUEUED')],
          },
        ],
      },
    ],
  },
  {
    clave: 'caja',
    nombre: 'Caja',
    funciones: [
      {
        clave: 'caja',
        nombre: 'Caja',
        ruta: '/caja',
        subfunciones: [
          {
            clave: 'caja.abrir-cerrar',
            nombre: 'Abrir y cerrar la caja',
            senales: [
              table('AperturaCaja', { fecha: 'fechaApertura', persona: 'usuarioId' }),
              audit('CAJA_ABIERTA', 'CAJA_CERRADA'),
            ],
          },
          {
            clave: 'caja.configurar',
            nombre: 'PIN y tope de diferencia',
            senales: [audit('CAJA_PIN_CONFIGURADO', 'CAJA_CONFIGURADA')],
          },
        ],
      },
      {
        clave: 'caja-movimientos',
        nombre: 'Movimientos',
        ruta: '/caja/movimientos',
        subfunciones: [
          {
            clave: 'caja-movimientos.registrar',
            nombre: 'Registrar y revertir movimientos',
            senales: [
              table('MovimientoCaja', { persona: 'usuarioId' }),
              audit('CAJA_MOVIMIENTO', 'CAJA_MOVIMIENTO_REVERTIDO'),
            ],
          },
        ],
      },
      {
        clave: 'caja-arqueo',
        nombre: 'Arqueo',
        ruta: '/caja/arqueo',
        subfunciones: [
          {
            clave: 'caja-arqueo.arquear',
            nombre: 'Hacer arqueos',
            senales: [table('ArqueoCaja', { persona: 'usuarioId' }), audit('CAJA_ARQUEO')],
          },
          {
            clave: 'caja-arqueo.diferencias',
            nombre: 'Autorizar o rechazar diferencias',
            senales: [audit('CAJA_ARQUEO_AUTORIZADO', 'CAJA_ARQUEO_RECHAZADO')],
          },
        ],
      },
      {
        clave: 'caja-cierres',
        nombre: 'Cierres',
        ruta: '/caja/cierres',
        subfunciones: [
          {
            clave: 'caja-cierres.ver',
            nombre: 'Consultar cierres',
            senales: [screen('/caja/cierres')],
          },
        ],
      },
    ],
  },
  {
    clave: 'clientes',
    nombre: 'Clientes',
    funciones: [
      {
        clave: 'clientes',
        nombre: 'Clientes',
        ruta: '/clientes',
        subfunciones: [
          { clave: 'clientes.nuevos', nombre: 'Clientes nuevos', senales: [table('Cliente')] },
          {
            clave: 'clientes.gestionar',
            nombre: 'Mayoristas, bajas y reactivaciones',
            senales: [audit('CLIENTE_MAYORISTA', 'CLIENTE_BAJA', 'CLIENTE_REACTIVADO')],
          },
        ],
      },
      {
        clave: 'cuenta-corriente',
        nombre: 'Cuenta corriente',
        ruta: '/clientes/cuenta-corriente',
        subfunciones: [
          {
            clave: 'cuenta-corriente.cobrar',
            nombre: 'Cobrar lo que deben los clientes',
            senales: [audit('DEUDA_COBRADA')],
          },
          {
            clave: 'cuenta-corriente.anterior',
            nombre: 'Anotar deudas anteriores',
            senales: [audit('DEUDA_ANTERIOR_ANOTADA', 'DEUDA_ANTERIOR_ANULADA')],
          },
          {
            clave: 'cuenta-corriente.reglas',
            nombre: 'Decidir a quién y cuánto fiarle',
            senales: [audit('FIADO_REGLAS', 'FIADO_CLIENTE', 'FIADO_AUTORIZADO')],
          },
          {
            clave: 'cuenta-corriente.cuotas',
            nombre: 'Arreglar cuotas',
            senales: [audit('ACUERDO_PAGO_ANOTADO', 'ACUERDO_PAGO_ANULADO')],
          },
        ],
      },
    ],
  },
  // SSD-PINV-001 (fase 1): the same two sections as the panel's menu.
  {
    clave: 'productos',
    nombre: 'Productos',
    funciones: [
      {
        clave: 'productos',
        nombre: 'Productos',
        ruta: '/mercaderia',
        subfunciones: [
          {
            clave: 'productos.crear',
            nombre: 'Crear y editar productos',
            senales: [
              audit(
                'PRODUCTO_CREADO',
                'PRODUCTO_EDITADO',
                'PRODUCTO_ACTIVADO',
                'PRODUCTO_DESACTIVADO',
              ),
            ],
          },
          {
            clave: 'productos.publicar',
            nombre: 'Publicar en la tienda',
            senales: [audit('PRODUCTO_PUBLICADO', 'PRODUCTO_DESPUBLICADO')],
          },
          {
            clave: 'productos.presentaciones',
            nombre: 'Presentaciones',
            senales: [audit('PRESENTACION_CREADA', 'PRESENTACION_EDITADA')],
          },
          {
            clave: 'productos.ia',
            nombre: 'Alta con IA',
            senales: [
              table('LecturaIA', {
                persona: 'usuarioId',
                filtro: "\"uso\" NOT IN ('LOGO', 'PORTADA')",
              }),
            ],
          },
          {
            clave: 'productos.ia-activada',
            nombre: 'Sugerencias con IA activadas',
            senales: [
              audit('NEGOCIO_IA'),
              { tipo: 'configuracion', prueba: (e) => e.iaHabilitada },
            ],
          },
          {
            clave: 'productos.catalogo-base',
            nombre: 'Adoptar el catálogo base',
            senales: [table('Producto', { filtro: '"catalogoBaseItemId" IS NOT NULL' })],
          },
        ],
      },
      {
        clave: 'etiquetas',
        nombre: 'Etiquetas y QR',
        ruta: '/inventario/etiquetas',
        subfunciones: [
          {
            clave: 'etiquetas.codigos',
            nombre: 'QR y códigos de productos',
            senales: [
              audit(
                'PRODUCTO_QR_GENERADO',
                'PRODUCTO_IDENTIFICADOR_AGREGADO',
                'PRODUCTO_IDENTIFICADOR_DESACTIVADO',
              ),
            ],
          },
          {
            clave: 'etiquetas.imprimir',
            nombre: 'Imprimir etiquetas',
            senales: [
              table('TrabajoImpresion', { persona: 'creadoPorId' }),
              audit('ETIQUETAS_IMPRESION'),
            ],
          },
        ],
      },
      {
        clave: 'categorias',
        nombre: 'Categorías',
        ruta: '/mercaderia/categorias',
        subfunciones: [
          {
            clave: 'categorias.ordenar',
            nombre: 'Editar y ordenar categorías',
            senales: [
              audit(
                'CATEGORIA_EDITADA',
                'CATEGORIA_ACTIVADA',
                'CATEGORIA_DESACTIVADA',
                'PRODUCTOS_MOVIDOS',
              ),
            ],
          },
        ],
      },
      {
        clave: 'ofertas',
        nombre: 'Ofertas',
        ruta: '/mercaderia/ofertas',
        subfunciones: [
          {
            clave: 'ofertas.crear',
            nombre: 'Crear y terminar ofertas',
            senales: [
              table('Oferta', { persona: 'usuarioId' }),
              audit('OFERTA_CREADA', 'OFERTA_TERMINADA'),
            ],
          },
          {
            clave: 'ofertas.fidelizacion',
            nombre: 'Reglas de fidelización',
            senales: [table('ReglaFidelizacion')],
          },
        ],
      },
      {
        // SSD-CAT-COMBO-001: several products sold together at one price.
        clave: 'combos',
        nombre: 'Combos',
        ruta: '/mercaderia/combos',
        subfunciones: [
          {
            clave: 'combos.armar',
            nombre: 'Armar, pausar y terminar combos',
            senales: [
              table('Combo', { persona: 'usuarioId' }),
              audit(
                'COMBO_CREADO',
                'COMBO_EDITADO',
                'COMBO_PAUSADO',
                'COMBO_REACTIVADO',
                'COMBO_TERMINADO',
                'COMBO_PUBLICADO',
                'COMBO_DESPUBLICADO',
              ),
            ],
          },
        ],
      },
      {
        clave: 'precios',
        nombre: 'Precios',
        ruta: '/mercaderia/precios',
        subfunciones: [
          {
            clave: 'precios.cambiar',
            nombre: 'Cambiar precios y costos',
            senales: [audit('PRODUCTO_PRECIO_CAMBIADO', 'PRODUCTO_COSTO_CAMBIADO')],
          },
          {
            clave: 'precios.sugeridos',
            nombre: 'Revisar precios sugeridos',
            senales: [audit('PRODUCTO_PRECIO_SUGERIDO_DESCARTADO')],
          },
        ],
      },
      {
        clave: 'fotos',
        nombre: 'Fotos',
        ruta: '/mercaderia/fotos',
        subfunciones: [
          { clave: 'fotos.cargar', nombre: 'Cargar fotos', senales: [table('ProductoFoto')] },
        ],
      },
      {
        clave: 'importar',
        nombre: 'Importar',
        ruta: '/mercaderia/importar',
        subfunciones: [
          {
            clave: 'importar.catalogo',
            nombre: 'Importar el catálogo',
            senales: [table('ImportacionCatalogo', { persona: 'usuarioId' })],
          },
        ],
      },
      {
        clave: 'actividad',
        nombre: 'Actividad',
        ruta: '/mercaderia/actividad',
        subfunciones: [
          {
            clave: 'actividad.ver',
            nombre: 'Consultar la actividad',
            senales: [screen('/mercaderia/actividad')],
          },
        ],
      },
    ],
  },
  {
    clave: 'inventario',
    nombre: 'Inventario',
    funciones: [
      {
        clave: 'stock',
        nombre: 'Stock',
        ruta: '/inventario',
        subfunciones: [
          {
            clave: 'stock.ajustar',
            nombre: 'Ajustar stock',
            senales: [audit('STOCK_AJUSTE')],
          },
          {
            clave: 'stock.carga-inicial',
            nombre: 'Carga inicial',
            senales: [audit('STOCK_CARGA_INICIAL')],
          },
        ],
      },
      {
        clave: 'conteo',
        nombre: 'Conteo',
        ruta: '/inventario/conteo',
        subfunciones: [
          {
            clave: 'conteo.contar',
            nombre: 'Contar stock',
            senales: [audit('STOCK_CONTEO')],
          },
        ],
      },
      {
        clave: 'inventarios',
        nombre: 'Inventarios',
        ruta: '/inventario/sesiones',
        subfunciones: [
          {
            clave: 'inventarios.sesiones',
            nombre: 'Inventarios por escaneo',
            senales: [
              table('SesionInventario', { persona: 'creadaPorId' }),
              audit(
                'INVENTARIO_SESION_INICIADA',
                'INVENTARIO_SESION_CERRADA',
                'INVENTARIO_SESION_REABIERTA',
                'INVENTARIO_SESION_APROBADA',
                'INVENTARIO_SESION_ANULADA',
              ),
            ],
          },
          {
            clave: 'inventarios.escanear',
            nombre: 'Escanear productos',
            senales: [table('LecturaInventario', { persona: 'usuarioId' })],
          },
        ],
      },
      {
        clave: 'transferencias-stock',
        nombre: 'Transferencias entre sucursales',
        ruta: '/inventario/transferencias',
        subfunciones: [
          {
            clave: 'transferencias-stock.mover',
            nombre: 'Mover mercadería entre sucursales',
            senales: [
              table('TransferenciaStock', { persona: 'solicitadaPorId' }),
              audit(
                'TRANSFERENCIA_STOCK_PEDIDA',
                'TRANSFERENCIA_STOCK_APROBADA',
                'TRANSFERENCIA_STOCK_RECHAZADA',
                'TRANSFERENCIA_STOCK_PREPARANDO',
                'TRANSFERENCIA_STOCK_DESPACHADA',
                'TRANSFERENCIA_STOCK_RECIBIDA',
                'TRANSFERENCIA_STOCK_RESUELTA',
                'TRANSFERENCIA_STOCK_CANCELADA',
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    clave: 'compras',
    nombre: 'Compras',
    funciones: [
      {
        clave: 'compras',
        nombre: 'Compras',
        ruta: '/compras',
        subfunciones: [
          {
            clave: 'compras.ordenes',
            nombre: 'Armar y emitir órdenes de compra',
            senales: [
              table('Compra', { persona: 'usuarioId' }),
              audit('COMPRA_CREADA', 'COMPRA_EDITADA', 'COMPRA_EMITIDA', 'COMPRA_CANCELADA'),
            ],
          },
          {
            clave: 'compras.recibir',
            nombre: 'Recibir mercadería',
            senales: [audit('COMPRA_RECIBIDA', 'COMPRA_CERRADA')],
          },
        ],
      },
      {
        clave: 'proveedores',
        nombre: 'Proveedores',
        ruta: '/compras/proveedores',
        subfunciones: [
          {
            clave: 'proveedores.gestionar',
            nombre: 'Alta y edición de proveedores',
            senales: [
              audit(
                'PROVEEDOR_CREADO',
                'PROVEEDOR_EDITADO',
                'PROVEEDOR_BAJA',
                'PROVEEDOR_REACTIVADO',
              ),
            ],
          },
          {
            clave: 'proveedores.combos',
            nombre: 'Combos y formatos',
            senales: [
              audit('COMBO_PROVEEDOR_GUARDADO', 'COMBO_PROVEEDOR_BORRADO', 'PROVEEDOR_FORMATO'),
            ],
          },
          {
            clave: 'proveedores.listas',
            nombre: 'Listas de precios',
            senales: [
              table('ImportacionListaProveedor', { persona: 'usuarioId' }),
              audit('LISTA_PROVEEDOR_APLICADA'),
            ],
          },
        ],
      },
      {
        clave: 'sugerencia',
        nombre: 'Sugerencia',
        ruta: '/compras/sugerencia',
        subfunciones: [
          {
            clave: 'sugerencia.ver',
            nombre: 'Ver la compra sugerida',
            senales: [screen('/compras/sugerencia')],
          },
        ],
      },
      {
        clave: 'comparar',
        nombre: 'Comparar',
        ruta: '/compras/comparar',
        subfunciones: [
          {
            clave: 'comparar.ver',
            nombre: 'Comparar proveedores',
            senales: [screen('/compras/comparar')],
          },
        ],
      },
      {
        clave: 'a-pagar',
        nombre: 'A pagar',
        ruta: '/compras/a-pagar',
        subfunciones: [
          {
            clave: 'a-pagar.pagar',
            nombre: 'Pagar a proveedores',
            senales: [table('PagoProveedor', { persona: 'usuarioId' }), audit('PAGO_PROVEEDOR')],
          },
        ],
      },
      {
        clave: 'documentos',
        nombre: 'Facturas y remitos',
        ruta: '/compras/documentos',
        subfunciones: [
          {
            clave: 'documentos.cargar',
            nombre: 'Cargar facturas y remitos',
            senales: [
              table('DocumentoProveedor', { persona: 'usuarioId' }),
              audit('DOCUMENTO_PROVEEDOR_CARGADO', 'DOCUMENTO_PROVEEDOR_ADJUNTO'),
            ],
          },
          {
            clave: 'documentos.bandeja',
            nombre: 'Bandeja de documentos',
            senales: [table('BandejaDocumento', { persona: 'usuarioId' })],
          },
          {
            clave: 'documentos.devolver',
            nombre: 'Devolver mercadería al proveedor',
            senales: [
              table('DevolucionProveedor', { persona: 'usuarioId' }),
              audit('DEVOLUCION_PROVEEDOR'),
            ],
          },
        ],
      },
    ],
  },
  {
    clave: 'colaboradores',
    nombre: 'Colaboradores',
    funciones: [
      {
        clave: 'equipo',
        nombre: 'Equipo',
        ruta: '/equipo',
        subfunciones: [
          {
            clave: 'equipo.invitar',
            nombre: 'Invitar gente',
            senales: [
              table('Invitacion'),
              audit(
                'EQUIPO_INVITACION',
                'EQUIPO_INVITACION_ANULADA',
                'EQUIPO_INVITACION_REENVIADA',
                'EQUIPO_ALTA',
              ),
            ],
          },
          {
            clave: 'equipo.gestionar',
            nombre: 'Roles, suspensiones y bajas',
            senales: [
              audit(
                'EQUIPO_SUSPENDIDO',
                'EQUIPO_REACTIVADO',
                'EQUIPO_ROL_CAMBIADO',
                'EQUIPO_PERFIL_SUMADO',
                'EQUIPO_PERFIL_QUITADO',
                'EQUIPO_DELEGACION_ROLES',
                'EQUIPO_BAJA',
                'EQUIPO_TRASPASO',
              ),
            ],
          },
          {
            clave: 'equipo.legajos',
            nombre: 'Aprobar legajos',
            senales: [audit('LEGAJO_APROBADO', 'LEGAJO_RECHAZADO')],
          },
        ],
      },
      {
        clave: 'mi-legajo',
        nombre: 'Mi legajo',
        ruta: '/mi-legajo',
        subfunciones: [
          {
            clave: 'mi-legajo.documentos',
            nombre: 'Cargar documentación',
            senales: [table('DocumentoLegajo')],
          },
        ],
      },
      {
        clave: 'roles',
        nombre: 'Roles y permisos',
        ruta: '/roles',
        subfunciones: [
          {
            clave: 'roles.a-medida',
            nombre: 'Roles a medida',
            senales: [table('RolNegocio')],
            desdePlan: 'FRANQUICIA',
          },
        ],
      },
    ],
  },
  {
    clave: 'pagos',
    nombre: 'Pasarelas de pago',
    funciones: [
      {
        clave: 'cobros',
        nombre: 'Cobros',
        ruta: '/cobros/movimientos',
        subfunciones: [
          {
            clave: 'cobros.online',
            nombre: 'Cobros online aprobados',
            senales: [
              table('Pago', { filtro: "medio = 'MERCADOPAGO' AND estado::text = 'APROBADO'" }),
            ],
          },
        ],
      },
      {
        clave: 'reembolsos',
        nombre: 'Reembolsos',
        ruta: '/cobros/reembolsos',
        subfunciones: [
          {
            clave: 'reembolsos.online',
            nombre: 'Reembolsos online',
            senales: [audit('REEMBOLSO_ENQUEUED')],
          },
        ],
      },
      {
        clave: 'cobros-configuracion',
        nombre: 'Configuración · Mercado Pago, CUIT y transferencia',
        ruta: '/cobros',
        subfunciones: [
          {
            clave: 'cobros-configuracion.mercadopago',
            nombre: 'Mercado Pago conectado',
            senales: [
              audit('MERCADOPAGO_CONECTADO', 'MERCADOPAGO_DESCONECTADO'),
              {
                tipo: 'configuracion',
                prueba: (e) => {
                  const mp = config(e.configuracion).mercadoPago as
                    { userId?: unknown } | undefined;
                  return Boolean(mp?.userId);
                },
              },
            ],
          },
          {
            clave: 'cobros-configuracion.cuit',
            nombre: 'CUIT validado',
            senales: [
              audit('CUIT_CARGADO'),
              { tipo: 'configuracion', prueba: (e) => e.cuitEstado === 'VALIDADO' },
            ],
          },
          {
            clave: 'cobros-configuracion.transferencia',
            nombre: 'Acepta transferencias en la tienda',
            senales: [
              audit('NEGOCIO_TRANSFERENCIA'),
              {
                tipo: 'configuracion',
                prueba: (e) => {
                  const t = config(e.configuracion).transferencia as
                    { activo?: unknown } | undefined;
                  return t?.activo === true;
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    clave: 'red',
    nombre: 'Red',
    funciones: [
      {
        clave: 'creadores',
        nombre: 'Creadores',
        ruta: '/creadores',
        subfunciones: [
          {
            clave: 'creadores.buscar',
            nombre: 'Buscar creadores',
            senales: [screen('/creadores')],
          },
        ],
      },
      {
        clave: 'favoritos',
        nombre: 'Favoritos',
        ruta: '/creadores/favoritos',
        subfunciones: [
          {
            clave: 'favoritos.guardar',
            nombre: 'Guardar creadores',
            senales: [table('CreatorBookmark')],
          },
        ],
      },
      {
        clave: 'atribucion',
        nombre: 'Atribución',
        ruta: '/atribucion',
        subfunciones: [
          {
            clave: 'atribucion.ver',
            nombre: 'Ver cuánto vende cada creador',
            senales: [screen('/atribucion')],
          },
          {
            clave: 'atribucion.codigos',
            nombre: 'Proponer y manejar códigos de creador',
            senales: [
              audit(
                'ATRIBUCION_CODIGO_PROPUESTO',
                'ATRIBUCION_CODIGO_PAUSADO',
                'ATRIBUCION_CODIGO_ACTIVADO',
                'ATRIBUCION_CODIGO_BAJA',
              ),
            ],
          },
        ],
      },
      {
        clave: 'campanas',
        nombre: 'Campañas con creadores',
        ruta: '/campanas',
        subfunciones: [
          {
            clave: 'campanas.armar',
            nombre: 'Armar campañas',
            senales: [
              audit('CAMPANA_CREADA', 'CAMPANA_EDITADA', 'CAMPANA_ABIERTA', 'CAMPANA_CANCELADA'),
            ],
          },
          {
            clave: 'campanas.acordar',
            nombre: 'Proponer acuerdos a creadores',
            senales: [audit('ACUERDO_PROPUESTO', 'ACUERDO_RETIRADO', 'ACUERDO_INCUMPLIDO')],
          },
          {
            clave: 'campanas.revisar',
            nombre: 'Revisar lo que entregan los creadores',
            senales: [audit('ENTREGABLE_APROBADO', 'ENTREGABLE_CAMBIOS', 'ENTREGABLE_EXTENDIDO')],
          },
        ],
      },
      {
        clave: 'liquidaciones',
        nombre: 'Liquidaciones con creadores',
        ruta: '/liquidaciones',
        subfunciones: [
          {
            clave: 'liquidaciones.ajustar',
            nombre: 'Ajustar la cuenta con un creador',
            senales: [
              audit(
                'LIQUIDACION_AJUSTE',
                'LIQUIDACION_AJUSTE_ANULADO',
                'LIQUIDACION_MONTO_CARGADO',
              ),
            ],
          },
          {
            clave: 'liquidaciones.pagar',
            nombre: 'Informar pagos a creadores',
            senales: [audit('LIQUIDACION_PAGO_INFORMADO')],
          },
        ],
      },
    ],
  },
  {
    clave: 'reportes',
    nombre: 'Reportes',
    funciones: [
      {
        clave: 'reportes',
        nombre: 'Reportes',
        ruta: '/reportes',
        subfunciones: [
          {
            clave: 'reportes.ver',
            nombre: 'Ver reportes',
            senales: [screen('/reportes')],
            desdePlan: 'CADENA',
          },
        ],
      },
      {
        clave: 'ingresos-gastos',
        nombre: 'Ingresos y gastos',
        ruta: '/reportes/ingresos-y-gastos',
        subfunciones: [
          {
            clave: 'ingresos-gastos.ver',
            nombre: 'Ver lo que entró y salió',
            senales: [screen('/reportes/ingresos-y-gastos')],
          },
          {
            clave: 'ingresos-gastos.anotar',
            nombre: 'Anotar gastos',
            senales: [audit('GASTO_ANOTADO', 'GASTO_ANULADO')],
          },
        ],
      },
      {
        clave: 'rentabilidad',
        nombre: 'Rentabilidad',
        ruta: '/reportes/rentabilidad',
        subfunciones: [
          {
            clave: 'rentabilidad.ver',
            nombre: 'Ver cuánto deja cada producto',
            senales: [screen('/reportes/rentabilidad')],
          },
        ],
      },
      {
        clave: 'auditoria',
        nombre: 'Auditoría',
        ruta: '/auditoria',
        subfunciones: [
          {
            clave: 'auditoria.exportar',
            nombre: 'Descargar la auditoría',
            senales: [audit('AUDITORIA_EXPORTADA')],
          },
          {
            clave: 'auditoria.ver',
            nombre: 'Consultar la auditoría',
            senales: [screen('/auditoria')],
          },
        ],
      },
    ],
  },
  {
    clave: 'ajustes',
    nombre: 'Ajustes',
    funciones: [
      {
        clave: 'sucursales',
        nombre: 'Sucursales',
        ruta: '/sucursales',
        subfunciones: [
          {
            clave: 'sucursales.administrar',
            nombre: 'Abrir, editar y desactivar sucursales',
            senales: [
              audit(
                'SUCURSAL_CREADA',
                'SUCURSAL_EDITADA',
                'SUCURSAL_ACTIVADA',
                'SUCURSAL_DESACTIVADA',
                'SUCURSAL_TIENDA_ONLINE',
                'PUNTO_VENTA_CREADO',
                'PUNTO_VENTA_EDITADO',
              ),
            ],
          },
          {
            clave: 'sucursales.personas',
            nombre: 'Decidir dónde trabaja cada persona',
            senales: [audit('SUCURSAL_PERSONAS')],
          },
        ],
      },
      {
        clave: 'ajustes',
        nombre: 'Ajustes',
        ruta: '/ajustes',
        subfunciones: [
          {
            clave: 'ajustes.contacto',
            nombre: 'Teléfono o dirección en la tienda',
            senales: [
              {
                tipo: 'configuracion',
                prueba: (e) => {
                  const negocio = config(e.configuracion).negocio as
                    Record<string, unknown> | undefined;
                  return filled(negocio?.telefono) || filled(negocio?.direccion);
                },
              },
            ],
          },
          {
            clave: 'ajustes.envios',
            nombre: 'Envíos, ubicación y descuentos por medio de pago',
            senales: [
              audit('NEGOCIO_ENVIOS', 'NEGOCIO_UBICACION', 'NEGOCIO_DESCUENTOS_MEDIO_PAGO'),
            ],
          },
        ],
      },
      {
        clave: 'marca',
        nombre: 'Tu marca',
        ruta: '/marca',
        subfunciones: [
          {
            clave: 'marca.cambiar',
            nombre: 'Marca, logo y portada',
            senales: [audit('NEGOCIO_MARCA', 'NEGOCIO_LOGO', 'NEGOCIO_PORTADA')],
          },
          {
            clave: 'marca.logo-ia',
            nombre: 'Logo o portada con IA',
            senales: [
              table('LecturaIA', {
                persona: 'usuarioId',
                filtro: "\"uso\" IN ('LOGO', 'PORTADA')",
              }),
            ],
          },
        ],
      },
      {
        // OR-B4-074: the Owner pays the Wapsell plan with a monthly Mercado Pago debit.
        clave: 'plan',
        nombre: 'Tu plan',
        ruta: '/plan',
        subfunciones: [
          {
            clave: 'plan.pagar',
            nombre: 'Pagar el plan con débito automático',
            senales: [
              audit('SUSCRIPCION_INICIADA', 'SUSCRIPCION_CANCELADA', 'SUSCRIPCION_CAMBIO_PLAN'),
            ],
          },
        ],
      },
      {
        clave: 'pedidos-wapsell',
        nombre: 'Pedidos a Wapsell',
        ruta: '/pedidos-wapsell',
        subfunciones: [
          {
            clave: 'pedidos-wapsell.pedir',
            nombre: 'Pedirle algo a Wapsell',
            senales: [
              table('PedidoWapsell', { persona: 'creadoPorId' }),
              audit('PEDIDO_WAPSELL_CREADO'),
            ],
          },
        ],
      },
    ],
  },
  {
    clave: 'accesos',
    nombre: 'Accesos',
    funciones: [
      {
        clave: 'sesion',
        nombre: 'Sesión y seguridad',
        ruta: '#accesos',
        subfunciones: [
          { clave: 'sesion.entrar', nombre: 'Iniciar sesión', senales: [audit('LOGIN')] },
          {
            clave: 'sesion.mfa',
            nombre: 'Verificación en dos pasos',
            senales: [
              audit(
                'MFA_ACTIVADO',
                'MFA_DESACTIVADO',
                'MFA_RESETEADO',
                'MFA_CODIGO_RECUPERACION',
                'MFA_CODIGOS_NUEVOS',
              ),
            ],
          },
        ],
      },
    ],
  },
  {
    clave: 'tienda',
    nombre: 'Tienda online',
    funciones: [
      {
        clave: 'tienda',
        nombre: 'Tienda (lado cliente)',
        ruta: '#tienda',
        subfunciones: [
          { clave: 'tienda.carritos', nombre: 'Carritos', senales: [table('Cart')] },
          {
            clave: 'tienda.checkout',
            nombre: 'Compras en la tienda',
            senales: [table('CheckoutPedido')],
          },
          {
            clave: 'tienda.valoraciones',
            nombre: 'Valoraciones de pedidos',
            senales: [table('ValoracionPedido')],
          },
        ],
      },
    ],
  },
];

/**
 * Audit actions that are not a Business using Wapsell: Wapsell's own actions, outcomes the
 * system writes by itself, and leaving the panel.
 */
export const NOT_USAGE_ACTIONS: readonly string[] = [
  'PLATFORM_VIEW',
  'PLATFORM_CREATE',
  'PLATFORM_ROL_DISENADO',
  'PLATFORM_ROL_BAJA',
  'PLATFORM_PEDIDO_ATENDIDO',
  'PLATFORM_GUIA_PREPARADA',
  'PLATFORM_PLAN_CAMBIADO',
  // SSD-SUC-001: the plan's limit does it, not a person.
  'SUCURSAL_SOLO_LECTURA',
  // SSD-ATR-001: the creator answers from the App, not someone of the Business.
  'ATRIBUCION_CODIGO_ACEPTADO',
  'ATRIBUCION_CODIGO_RECHAZADO',
  // SSD-COL-001: the creator's answers, what either of them may do, and what the calendar does.
  'ACUERDO_CONTRAPROPUESTO',
  'ACUERDO_ACEPTADO',
  'ACUERDO_RECHAZADO',
  'ACUERDO_CANCELADO',
  'ACUERDO_INICIADO',
  'ACUERDO_CUMPLIDO',
  'ENTREGABLE_ENVIADO',
  'ENTREGABLE_VENCIDO',
  'CAMPANA_POR_CERRAR',
  'CAMPANA_CERRADA',
  // SSD-STL-001: the calendar closes the month, and the creator answers from the App.
  'LIQUIDACION_CERRADA',
  'LIQUIDACION_CONFIRMADA',
  'LIQUIDACION_NO_RECIBIDA',
  'LIQUIDACION_AVISO',
  'LIQUIDACION_RECORDATORIO',
  // OR-B4-074: Mercado Pago's notices and the hourly sweep write these, not a person.
  'SUSCRIPCION_ACTIVA',
  'SUSCRIPCION_EN_MORA',
  'SUSCRIPCION_PAUSO_TIENDA',
  // OR-B4-076: the sweep applies the chosen plan; Wapsell sets its share of the plan.
  'SUSCRIPCION_PLAN_APLICADO',
  'PLATFORM_GRATIFICACION',
  'PLATFORM_FACTURA_SUBIDA',
  'PLATFORM_FACTURA_QUITADA',
  'PLATFORM_SUSPENDIO_TIENDA',
  'PLATFORM_SUSPENDIO_PRODUCTO',
  'PLATFORM_LEVANTO_SUSPENSION_TIENDA',
  'PLATFORM_LEVANTO_SUSPENSION_PRODUCTO',
  'PLATFORM_SUSPENDIO_OPINION',
  'PLATFORM_LEVANTO_SUSPENSION_OPINION',
  'DESIGN_DRAFT_SAVE',
  'DESIGN_DRAFT_DISCARD',
  'DESIGN_PUBLISH',
  'DESIGN_RESTORE',
  'LOGOUT',
  'NEGOCIO_REGISTRADO',
  'CUIT_VERIFICADO',
  'MFA_BLOQUEADO',
  'INVENTARIO_AVISO_VENCIMIENTO',
  'REEMBOLSO_COMPLETADO',
  'REEMBOLSO_FALLIDO',
  'REEMBOLSO_ERROR',
  'REEMBOLSO_RETRY_SCHEDULED',
];

/** Plans in order, smallest first (planes.ts). */
export const PLAN_ORDER: readonly PlanWapsell[] = ['NEGOCIO', 'CADENA', 'FRANQUICIA', 'HOLDING'];

/** Whether a Business on `plan` has the subfunción (D-PLT-USO-08 A: by plan, limits not enforced yet). */
export const includedIn = (sub: Subfuncion, plan: PlanWapsell) =>
  !sub.desdePlan || PLAN_ORDER.indexOf(plan) >= PLAN_ORDER.indexOf(sub.desdePlan);

/** Every subfunción with its función and módulo. */
export function flatSubfunctions() {
  return MODULES.flatMap((modulo) =>
    modulo.funciones.flatMap((funcion) =>
      funcion.subfunciones.map((subfuncion) => ({ modulo, funcion, subfuncion })),
    ),
  );
}

/** Whether a node has something to measure it by (screens count since fase 3). */
export const measurable = (sub: Subfuncion) => sub.senales.length > 0;

/** The screens the panel may tag a request with (`/` is Inicio); anything else is not counted. */
export const SCREEN_PATHS: ReadonlySet<string> = new Set(
  flatSubfunctions().flatMap(({ subfuncion }) =>
    subfuncion.senales.flatMap((s) => (s.tipo === 'pantalla' ? [s.ruta] : [])),
  ),
);
