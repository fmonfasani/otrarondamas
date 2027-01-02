import { Prisma } from '@prisma/client';
import { withBranchFilter, withBranchStamp } from '../branches/branch-scope';

/**
 * Multi-company isolation (INV-01, section 5 of the SDD) implemented as a
 * Prisma Client Extension — not as a middleware that "trusts" each service
 * to filter by businessId by hand.
 *
 * Models with a direct businessId are scoped here. Models that inherit scope
 * through relations must still be queried through an already-scoped parent. A reference to
 * another business's row is refused by the database itself: every reference between business
 * tables carries the business in its key (ADR-DAT-020, Fase 2 PR 4), which replaced the
 * relation-ownership registry this extension used to consult.
 */
// Business-id rename (D1 §4.4): every tenant model is keyed by businessId. Fase 5c removed the
// empresaId path (and its empty MODELS_WITH_COMPANY_ID list) from this extension.

/**
 * Shared catalog models. These may have a nullable tenant field for future
 * overrides, but the current authorization design explicitly treats them as
 * global (D-005); they must not be filtered to one company.
 */
/**
 * DevTicket (Gestión de Desarrollo, D-GD-1/D-GD-2) is platform-level: its nullable businessId only
 * says which Business a CLIENTE ticket is about. It is never read inside a business (wapsell_app
 * has no access, db-roles/grants.sql); only the platform admin path uses it.
 */
export const GLOBAL_MODELS = ['RoleTemplate', 'DevTicket'] as const;

export const MODELS_WITH_BUSINESS_ID = [
  'Cart',
  'CartItem',
  'Conversation',
  'ConversationAssociation',
  'ConversationParticipant',
  'Membership',
  'Message',
  'MessageReadReceipt',
  'MessagingReadPreference',
  // INIT-019 PR 4, module 4b: attachments and reactions carry their message's business.
  'Attachment',
  'Reaction',
  // INIT-019 PR 4, module 4c: role grants and their capabilities carry their membership's business.
  'RoleGrant',
  'CapabilityGrant',
  // E2: each participant's read position carries its participant's business.
  'ConversationReadState',
  // E3: browsers of team members that accepted push notifications.
  'PushSubscription',
  // E4: a team member's starred messages.
  'MessageStar',
  // E6a: each person's inbox, and customer labels.
  'ConversationPreference',
  'CustomerLabel',
  'CustomerLabelAssignment',
  // Composer stage 2: messages programmed for later.
  'ScheduledMessage',
  // OR-B4-067: the customers and creators this business blocked.
  'PersonaBloqueada',
  // Composer stage 2: polls, their options and votes.
  'Poll',
  'PollOption',
  'PollVote',
  // Business-id rename, domain «avisos y métricas» (D1 §4.4): since phase 3 the Prisma field
  // businessId is the database column "businessId"; "empresaId" was dropped in phase 6b.
  'EmailCampaign',
  'EmailLog',
  'EmailPreference',
  'EmailTemplate',
  'Notificacion',
  'NotificationDigest',
  'NotificationPreference',
  'SMSAlert',
  'SMSLog',
  'PhoneNumber',
  'OTPSession',
  'AnalyticsAggregation',
  'AnalyticsDashboard',
  'AnalyticsEvent',
  // Business-id rename, domain «catálogo» (D1 §4.4): since phase 3 the Prisma field businessId is
  // the database column "businessId"; "empresaId" was dropped in phase 6b.
  'Familia',
  'Subfamilia',
  'Tipo',
  'Subtipo',
  'Producto',
  'ProductoFoto',
  'Presentacion',
  'Oferta',
  'OfertaProducto',
  'Combo', // SSD-CAT-COMBO-001
  'ComboComponente',
  'ImportacionCatalogo',
  'PropuestaCatalogoBase',
  'EquivalenciaCategoria', // D-CATB-02 (Owner 2026-12-23)
  'ReglaFidelizacion',
  // Business-id rename, domain «personal y permisos» (D1 §4.4): since phase 3 the Prisma field
  // businessId is the database column "businessId"; "empresaId" was dropped in phase 6b.
  // RoleTemplate is in the same domain but stays in GLOBAL_MODELS.
  'RolNegocio', // OR-B4-060 stage C
  'RolNegocioPermiso',
  'MembershipPerfil', // OR-B4-088 D-PRO-03
  'Autorizacion',
  'Invitacion',
  // INIT-019 PR 4, module 4c: dossiers, their documents and user permissions.
  'Legajo',
  'DocumentoLegajo',
  'UsuarioPermiso',
  // Business-id rename, domain «compras e inventario» (D1 §4.4): since phase 3 the Prisma field
  // businessId is the database column "businessId"; "empresaId" was dropped in phase 6b.
  'Proveedor',
  'ProductoProveedor',
  'Compra',
  'RecepcionCompra',
  'PagoProveedor',
  'DevolucionProveedor',
  // D-PROC-05: supplier documents and the orders they apply to.
  'DocumentoProveedor',
  'DocumentoProveedorCompra',
  'DocumentoProveedorAdjunto',
  // Plan v2 stage E: the document's foot by IVA rate and its perceptions by kind.
  'DocumentoProveedorIva',
  'DocumentoProveedorPercepcion',
  // D-PROC-11: a supplier's price list loaded from a spreadsheet, in review until applied.
  'ImportacionListaProveedor',
  // SSD-CAT-ALTA-001 §18: the AI readings log (quota and cost).
  'LecturaIA',
  'ComboProveedor',
  'ComboProveedorComponente',
  'FormatoProveedor',
  // Plan v2 stage G: supplier documents waiting to be read and reviewed.
  'BandejaDocumento',
  // INIT-019 PR 4, module 2: purchase and supplier return lines.
  'CompraItem',
  'DevolucionProveedorItem',
  'Lote',
  'MovimientoStock',
  // OR-B4-015 (#166): stock locations, born with their business (ADR-DAT-020).
  'Ubicacion',
  // SSD-SUC-001: branches, their points of sale and who works in each.
  'Sucursal',
  'PuntoDeVenta',
  'MembershipSucursal',
  // SSD-INV-QR-001: product identifiers, label print jobs and inventory sessions by scanning.
  'IdentificadorProducto',
  'TrabajoImpresion',
  'TrabajoImpresionItem',
  'SesionInventario',
  'ConteoInventario',
  'LecturaInventario',
  // SSD-SUC-001 E3: goods that go from one branch to another.
  'TransferenciaStock',
  'TransferenciaStockItem',
  'TransferenciaStockLote',
  'TransferenciaStockEvento',
  // PLAN-PLT-USO-002 fase 2: the platform's daily usage snapshot, one row per business.
  'UsoFuncionDiario',
  'UsoPantallaDiario',
  // OR-B4-074: what the Business pays Wapsell for its plan, and each charge.
  'SuscripcionWapsell',
  'PagoSuscripcion',
  // OR-B4-076: Wapsell's share of the plan.
  'GratificacionPlan',
  // OR-B4-086: the invoices Wapsell made to the Business.
  'FacturaWapsell',
  // Business-id rename, domain «caja» (D1 §4.4): since phase 3 the Prisma field businessId is the
  // database column "businessId"; "empresaId" was dropped in phase 6b.
  'Caja',
  // INIT-019 PR 4, module 4a: cash openings, counts, closings and movements.
  'AperturaCaja',
  'ArqueoCaja',
  'CierreCaja',
  'MovimientoCaja',
  // Business-id rename, domain «clientes, pedidos, ventas y pagos» (D1 §4.4): since phase 3 the
  // Prisma field businessId is the database column "businessId"; "empresaId" was
  // dropped in phase 6b.
  'Cliente',
  // SSD-CRE-001: creators a business saved (owner type N).
  'CreatorBookmark',
  // SSD-ATR-001: creators' codes, where they were used and the sales they brought.
  'AttributionCode',
  'AttributionCapture',
  'AttributionRecord',
  'AttributionAdjustment',
  // SSD-COL-001: campaigns with creators and what each one agreed to.
  'Campaign',
  'CampaignAgreement',
  'AgreementTerms',
  'Deliverable',
  // SSD-STL-001: what the business owes each creator.
  'Settlement',
  'SettlementLine',
  'SettlementPayment',
  'Pedido',
  // ADR-DAT-020 (INIT-019 PR 4): lines that carry their business.
  'PedidoItem',
  'CheckoutPedido',
  'PosicionRepartidor',
  'PagoRepartidor',
  // P04-V05: the customer's rating of a delivered order.
  'ValoracionPedido',
  'Venta',
  'VentaItem',
  // D-SAL-13: daily totals of quotes and rejected payments.
  'VentaContadorDiario',
  'Pago',
  // OR-B4-081: what a customer owed before Wapsell, and its collections.
  'DeudaAnterior',
  'CobroDeudaAnterior',
  // OR-B4-082: what was decided by hand for a customer, and the agreements in installments.
  'CreditoCliente',
  'AcuerdoPago',
  // OR-B4-083: expenses written by hand, and the income of the days kept on paper.
  'Gasto',
  'IngresoAnotado',
  'Reembolso',
  'ReembolsoPedido',
  'DevolucionCliente',
  'DevolucionClienteItem',
  // Business-id rename, domain «identidad» (D1 §4.4): since phase 3 the Prisma field businessId is
  // the database column "businessId"; "empresaId" was dropped in phase 6b.
  'Usuario',
  'PedidoWapsell',
  'UserEmpresa',
  'AuditLog',
] as const;

type ModelWithBusinessId = (typeof MODELS_WITH_BUSINESS_ID)[number];
export type TenantField = 'businessId';

function isModelWithBusinessId(model: string | undefined): model is ModelWithBusinessId {
  return !!model && (MODELS_WITH_BUSINESS_ID as readonly string[]).includes(model);
}

function tenantFieldForModel(model: string | undefined): TenantField | undefined {
  if (isModelWithBusinessId(model)) return 'businessId';
  return undefined;
}

const OPERATIONS_WITH_WHERE = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
]);

const OPERATIONS_FIND_UNIQUE = new Set(['findUnique', 'findUniqueOrThrow']);

type DelegateWithTenantId = {
  findUnique(args: {
    where: Record<string, unknown>;
    select: Record<string, true>;
  }): Promise<Record<string, string | null> | null>;
};

/** Forces update payloads to retain the authenticated tenant ownership. */
export function enforceTenantOnUpdateData(
  data: Record<string, unknown> | Array<Record<string, unknown>> | undefined,
  tenantField: TenantField,
  tenantId: string,
): Record<string, unknown> | Array<Record<string, unknown>> | undefined {
  if (Array.isArray(data)) {
    return data.map((row) => ({ ...row, [tenantField]: tenantId }));
  }
  if (data) {
    return { ...data, [tenantField]: tenantId };
  }
  return data;
}

/**
 * Checks ownership independently of the caller's Prisma select projection.
 * Missing rows are left to the original query so findUniqueOrThrow keeps its
 * native not-found behavior.
 */
export async function isUniqueReadOwnedByTenant(
  client: unknown,
  model: string,
  where: Record<string, unknown>,
  tenantId: string,
): Promise<boolean> {
  const tenantField = tenantFieldForModel(model);
  if (!tenantField) {
    throw new Error(`companyScopeExtension: modelo '${model}' no tiene tenant verificable.`);
  }
  const delegate = (client as Record<string, DelegateWithTenantId>)[
    model.charAt(0).toLowerCase() + model.slice(1)
  ];
  const owner = await delegate.findUnique({ where, select: { [tenantField]: true } });
  return !owner || owner[tenantField] === tenantId;
}

/**
 * Creates a Prisma extension bound to a concrete company. It is instantiated
 * per request, never as a global singleton.
 */
export function companyScopeExtension(companyId: string) {
  if (!companyId) {
    throw new Error('companyScopeExtension requiere un identificador de tenant autenticado.');
  }

  return Prisma.defineExtension((client) =>
    client.$extends({
      name: 'company-scope',
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const tenantField = tenantFieldForModel(model);
            if (!tenantField) {
              return query(args);
            }

            const a = args as {
              where?: Record<string, unknown>;
              data?: Record<string, unknown> | Array<Record<string, unknown>>;
            };

            if (operation === 'create') {
              a.data = withBranchStamp(model, companyId, {
                ...(a.data as Record<string, unknown>),
                [tenantField]: companyId,
              });
              return query(a);
            }

            if (operation === 'createMany') {
              const rows = Array.isArray(a.data) ? a.data : a.data ? [a.data] : [];
              a.data = rows.map((row) =>
                withBranchStamp(model, companyId, { ...row, [tenantField]: companyId }),
              );
              return query(a);
            }

            if (OPERATIONS_WITH_WHERE.has(operation)) {
              // SSD-SUC-001 (D-SUC-05 A): and the branches this request reaches, if it has a limit.
              a.where = {
                ...withBranchFilter(model, companyId, a.where),
                [tenantField]: companyId,
              };

              // A scoped update must not be able to move a record to another
              // tenant by supplying a different tenant ID in its data payload.
              if (operation === 'update' || operation === 'updateMany') {
                a.data = enforceTenantOnUpdateData(a.data, tenantField, companyId);
              }

              return query(a);
            }

            if (OPERATIONS_FIND_UNIQUE.has(operation)) {
              // Prisma 5.22 supports non-unique scalar filters alongside a
              // unique selector in WhereUniqueInput (ExtendedWhereUnique).
              // Enforce tenant scope in SQL, before projection, so callers
              // cannot bypass isolation by omitting the tenant field from
              // select (#125). Works for every businessId model.
              a.where = {
                ...withBranchFilter(model, companyId, a.where),
                [tenantField]: companyId,
              };
              return query(a);
            }

            // Reject operations whose tenant semantics have not been defined.
            throw new Error(
              `companyScopeExtension: operación '${operation}' sobre '${model}' no tiene manejo de aislamiento por empresa definido. Agregala explícitamente antes de usarla.`,
            );
          },
        },
      },
    }),
  );
}
