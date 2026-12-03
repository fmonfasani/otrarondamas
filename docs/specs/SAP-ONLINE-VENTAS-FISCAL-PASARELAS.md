# SPEC — Reorganización Comercial, Fiscal y de Pagos

**Producto:** SAP ONLINE / Wapsell  
**Estado:** Decisiones funcionales acordadas; implementación por fases.  
**Fuente:** Acuerdos de producto registrados el 2 de diciembre de 2026.

## Objetivo
Separar el ciclo de pedidos, la operación de ventas, la facturación fiscal, las validaciones fiscales, las devoluciones y los pagos; conservar trazabilidad de extremo a extremo y aislamiento SaaS multi-tenant.

## Navegación acordada
- **Pedidos:** pedidos, pedidos en vivo y entregas. No incluye ventas ni devoluciones.
- **Ventas:** listado/operación de ventas, facturación, validaciones fiscales y devoluciones.
- **Caja:** movimientos y efectos financieros operativos.
- **Pasarelas de pago:** configuración, operaciones, reembolsos y conciliación.
- Comprobantes se administran dentro de Facturación; no crear una sección separada.
- Mailing/notificaciones y WSFEXv1 quedan fuera de alcance.

## Ventas
- Buscar/listar ventas por fecha, cliente, identificador y estado; consultar detalle y pedido de origen.
- Mostrar por separado estados comercial, fiscal y de cobro.
- Mantener eventos y trazabilidad; no borrar ventas confirmadas físicamente.

## Facturación
Integraciones previstas, sujetas a elegibilidad y habilitación por CUIT/tenant:
- WSAA para autenticación/autorización.
- WSFEv1 para comprobantes electrónicos, CAE, notas de crédito/débito y consultas.
- WSMTXCA para comprobantes con detalle de ítems cuando corresponda.
Emitir desde venta elegible; persistir tipo, punto de venta, número, fecha, CAE/vencimiento, respuesta y estado. Reintentos idempotentes. Cada negocio usa su CUIT, certificado, punto de venta y credenciales; nunca facturar ventas de terceros con CUIT de la plataforma.

## Validaciones fiscales
- Consulta registral de CUIT: razón social, estado y datos disponibles.
- Validación de comprobantes vía WSCDC cuando aplique.
- Validaciones por ítem y coordinación WSMTXCA desde Facturación.
- Régimen de percepción de IVA: configuración, evaluación de aplicabilidad, cálculo, registro y reportes; automatización productiva requiere revisión normativa y confirmación de responsabilidad.
- Auditar servicio, entidad consultada, timestamp, actor, resultado, evidencia relevante y error. Minimizar/proteger datos fiscales.

## Devoluciones
- Iniciar desde venta; motivo, artículos/cantidades, importe, modalidad y estado.
- Aprobación/rechazo conforme reglas del negocio.
- Referencias a venta, pedido, comprobante y pago original.
- Coordinar inventario, nota de crédito/ajuste fiscal, reembolso y Caja según corresponda.
- Estados propuestos: REQUESTED, UNDER_REVIEW, APPROVED, REJECTED, PROCESSING, COMPLETED, FAILED, CANCELLED.
- Devolución comercial y reembolso financiero son procesos distintos, relacionados; soportar parciales.

## Pasarelas de pago
- Mercado Pago como primera integración; arquitectura extensible.
- Checkout/preferencias, cobros, estados, webhooks verificados.
- Reembolsos totales/parciales ligados a devolución autorizada.
- Conciliación pasarela ↔ ventas ↔ reembolsos ↔ Caja.
- IDs externos, importes, moneda, timestamps, errores e idempotencia.
- Configuración y secretos por tenant; cifrados y nunca expuestos al frontend.

## Invariantes
1. Toda consulta/mutación se autoriza y filtra por tenant.
2. Venta, comprobante, pago, devolución y movimiento de Caja son entidades separadas y relacionadas.
3. Efectos fiscales/financieros externos son idempotentes, auditables y con fallo explícito.
4. No marcar éxito sin confirmación del proveedor/ARCA.
5. No cambiar contratos ni esquema sin auditoría de compatibilidad, migración y justificación.

## Fuera de alcance
- Email/WhatsApp/mailing.
- WSFEXv1.
- Integraciones bancarias/logísticas nuevas.
- Automatización fiscal no validada legal/funcionalmente.

## Criterios de aceptación
- Sidebar conforme a navegación acordada; sin duplicar ventas en Pedidos.
- Venta vinculada al pedido y estados comercial/fiscal/financiero independientes.
- Emisión fiscal vinculada a venta, persistida e idempotente.
- Validaciones con resultado y evidencia auditables.
- Devolución trazable y coordinación de stock, crédito fiscal, reembolso y Caja.
- Reembolso desde Pasarelas de pago y asociado a devolución.
- Mercado Pago cubre checkout, webhooks, reembolsos y conciliación.
- Credenciales/entidades aisladas por tenant.
- Tests de autorización multi-tenant, idempotencia, fallos de proveedor y estados parciales.

## Dependencias / pendientes
- Confirmar habilitación ARCA y modalidad fiscal de cada CUIT.
- Revisar reglas y alcance legal de percepción de IVA.
- Definir política de aprobación, plazos e inventario de devoluciones.
- Definir fuentes, diferencias y cierre de conciliación de Mercado Pago/Caja.
- Auditoría técnica de módulos, modelos y contratos antes de migraciones.

## Secuencia de implementación
1. Auditoría técnica y de contratos.
2. Navegación y listado/detalle de ventas.
3. Devoluciones y flujo de estados.
4. Mercado Pago: operaciones, webhooks, reembolsos e idempotencia.
5. Facturación/configuración fiscal multi-tenant.
6. Validaciones fiscales y percepción de IVA, tras validación normativa.
7. Pruebas integrales, seguridad y trazabilidad.

Esta SPEC no afirma que las integraciones ARCA o los flujos fiscales estén implementados; documenta el alcance aprobado.
