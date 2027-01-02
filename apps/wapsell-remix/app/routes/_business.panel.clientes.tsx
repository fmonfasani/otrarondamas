import { allows, type ViewerLike } from '~/utils/viewer';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { Crown, Eye, MessagesSquare, Plus, Repeat, Store, UserPlus, Users, X } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { initials } from '~/components/panel/AppShell';
import type { Page } from '~/utils/panel-list';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { DebtList } from '~/components/panel/DebtList';
import { formatDateTime, formatMoney, orderState } from '~/utils/format';
import type { Conversation } from '~/utils/messaging';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Clientes · Wapsell' }];
export const handle = { pageHeader: true };

export interface Customer {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  activo: boolean;
  /** OR-B4-046 D6: pays the wholesale price (stage C4). */
  esMayorista?: boolean;
  /** D-CUS-03 A: who receives the invoice. */
  tipoDocumento?: string | null;
  numeroDocumento?: string | null;
  condicionIvaReceptor?: string | null;
  razonSocial?: string | null;
  nivel?: 'NUEVO' | 'FRECUENTE' | 'VIP';
  createdAt: string;
}
/** GET /clientes/:id/deuda: the sum of the customer's sales with a balance (D-ACC-04 A). */
interface CustomerDebt {
  deuda: string;
  ventas: Array<{ id: string; numero: number | null; fecha: string; total: string; saldo: string }>;
  /** OR-B4-081: what they owed before Wapsell. */
  anteriores?: Array<{ id: string; fecha: string; saldo: string }>;
}
interface Order {
  id: string;
  clienteId: string;
  estado: string;
  total: string;
  createdAt: string;
}

const INPUT_TYPES: Record<string, string> = { email: 'email', telefono: 'tel' };

/** D-CUS-03 A: the document types ARCA accepts for the receiver (80, 86, 87, 96). */
export const DOCUMENT_TYPES = [
  { value: 'CUIT', label: 'CUIT' },
  { value: 'CUIL', label: 'CUIL' },
  { value: 'CDI', label: 'CDI' },
  { value: 'DNI', label: 'DNI' },
];

/** D-CUS-03 A: ARCA's closed list of the receiver's IVA condition. */
export const IVA_CONDITIONS = [
  { value: 'CONSUMIDOR_FINAL', label: 'Consumidor final' },
  { value: 'RESPONSABLE_INSCRIPTO', label: 'Responsable inscripto' },
  { value: 'MONOTRIBUTO', label: 'Monotributo' },
  { value: 'EXENTO', label: 'Exento' },
  { value: 'NO_ALCANZADO', label: 'No alcanzado' },
  { value: 'NO_CATEGORIZADO', label: 'Sujeto no categorizado' },
  { value: 'MONOTRIBUTO_SOCIAL', label: 'Monotributista social' },
  { value: 'MONOTRIBUTO_PROMOVIDO', label: 'Monotributo trabajador independiente promovido' },
  { value: 'IVA_LIBERADO', label: 'IVA liberado (Ley 19.640)' },
  { value: 'PROVEEDOR_EXTERIOR', label: 'Proveedor del exterior' },
  { value: 'CLIENTE_EXTERIOR', label: 'Cliente del exterior' },
];

/** Result of the last action, or the "saved" flag left by a redirect. */
function Notice({ result, saved }: { result?: { ok: boolean; message: string }; saved: boolean }) {
  if (result && !result.ok) return <p className="ws-alert" role="alert">{result.message}</p>;
  if (result) return <output className="ws-success-note">{result.message}</output>;
  if (saved) return <output className="ws-success-note">Cliente guardado.</output>;
  return null;
}

const LEVEL_FILTERS = [
  { value: '', label: 'Todos los niveles' },
  { value: 'NUEVO', label: 'Nuevos' },
  { value: 'FRECUENTE', label: 'Frecuentes' },
  { value: 'VIP', label: 'VIP' },
  { value: 'MAYORISTA', label: 'Mayoristas' },
];

export const LEVELS: Record<string, { label: string; tone: string }> = {
  NUEVO: { label: 'Nuevo', tone: 'muted' },
  FRECUENTE: { label: 'Frecuente', tone: 'secondary' },
  VIP: { label: 'VIP', tone: 'success' },
};

/** Mirrors the matrix: Owner, Admin and Vendedor manage customers; the API decides. */
export function customerAbilities(viewer: ViewerLike) {
  return {
    manage: allows(viewer, 'CUSTOMERS_MANAGE', ['OWNER', 'ADMIN', 'VENDEDOR', 'ASISTENTE_LOCAL']),
    // OR-B4-051: marking a wholesale customer is a price decision (PRICING_CHANGE).
    wholesale: allows(viewer, 'PRICING_CHANGE', ['OWNER', 'ADMIN']),
  };
}

/** Light shape check (one "@", a dot after it, no spaces); the API validates for real. */
export function looksLikeEmail(value: string): boolean {
  const at = value.indexOf('@');
  return at > 0 && value.indexOf('@', at + 1) === -1 && value.lastIndexOf('.') > at + 1 && !value.endsWith('.') && !/\s/.test(value);
}

/** Body for POST/PATCH /clientes: trimmed, empty optional fields left out (or cleared on edit). */
export function customerBody(
  form: FormData,
  editing: boolean,
): { ok: true; body: Record<string, string | boolean | null> } | { ok: false; message: string } {
  const text = (key: string) => {
    const raw = form.get(key);
    return typeof raw === 'string' ? raw.trim() : '';
  };
  if (!text('nombre')) return { ok: false, message: 'El nombre es obligatorio.' };
  const email = text('email');
  if (email && !looksLikeEmail(email)) return { ok: false, message: 'El email no es válido.' };
  const body: Record<string, string | boolean | null> = { nombre: text('nombre') };
  for (const key of ['email', 'telefono', 'direccion']) {
    // The API validates `email` as an email, so an empty one is never sent.
    if (text(key)) body[key] = text(key);
    else if (editing && key !== 'email') body[key] = '';
  }
  // Only sent when the form shows it (who may change prices): a hidden "false" and the checkbox.
  if (form.has('esMayorista')) body.esMayorista = form.getAll('esMayorista').includes('true');
  // D-CUS-03: the data to invoice. Only sent when the form shows it; empty clears it on edit.
  if (form.has('numeroDocumento')) {
    const number = text('numeroDocumento').replace(/[\s.-]/g, '');
    const type = text('tipoDocumento');
    if (number && !type) return { ok: false, message: 'Elegí el tipo de documento.' };
    if (number && !/^\d+$/.test(number)) return { ok: false, message: 'El documento lleva solo números.' };
    for (const [key, value] of [
      ['tipoDocumento', number ? type : ''],
      ['numeroDocumento', number],
      ['condicionIvaReceptor', text('condicionIvaReceptor')],
      ['razonSocial', text('razonSocial')],
    ] as const) {
      if (value) body[key] = value;
      else if (editing) body[key] = null;
    }
  }
  return { ok: true, body };
}

/** SSD-CUS-001 D-CUS-09 A: the API pages the list; the screen shows 10 customers a page. */
export const PAGE_SIZE = 10;

interface CustomerPage {
  clientes: Customer[];
  total: number;
  pagina: number;
  porPagina: number;
}

interface CustomerSummary {
  total: number;
  recientes: number;
  frecuentes: number;
  vip: number;
  mayoristas: number;
}

/** The API query for one page of the list, from the page URL. */
export function customersQuery(query: string, nivel: string, page: number): string {
  const params = new URLSearchParams({ pagina: String(page), porPagina: String(PAGE_SIZE) });
  if (query) params.set('search', query);
  if (nivel) params.set('nivel', nivel);
  return `/clientes?${params}`;
}

/** The panel's page shape, from the API's page and total. */
export function pageOf<T>(rows: T[], total: number, page: number): Page<T> {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  return { rows, page, pages, total, from, to: total === 0 ? 0 : Math.min(total, from + rows.length - 1) };
}

/** The cards, from GET /clientes/resumen. */
export function kpisOf(summary: CustomerSummary | null) {
  return {
    total: summary?.total ?? 0,
    recent: summary?.recientes ?? 0,
    frequent: summary?.frecuentes ?? 0,
    vip: summary?.vip ?? 0,
    wholesale: summary?.mayoristas ?? 0,
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  const selectedId = url.searchParams.get('c');
  const nivel = LEVEL_FILTERS.some((f) => f.value === url.searchParams.get('nivel')) ? url.searchParams.get('nivel') ?? '' : '';
  const asked = Math.trunc(Number(url.searchParams.get('pagina')));
  let page = Number.isFinite(asked) && asked >= 1 ? asked : 1;
  const [firstPage, summary, selected, orders, debt] = await Promise.all([
    settle(apiRequest<CustomerPage>(token, customersQuery(query, nivel, page))),
    settle(apiRequest<CustomerSummary>(token, '/clientes/resumen')),
    selectedId ? settle(apiRequest<Customer>(token, `/clientes/${encodeURIComponent(selectedId)}`)) : null,
    selectedId ? settle(apiRequest<Order[]>(token, '/pedidos')) : null,
    // SPEC-ACC-001 D-ACC-04 A: what the customer owes (null when the role does not see it).
    selectedId ? settle(apiRequest<CustomerDebt>(token, `/clientes/${encodeURIComponent(selectedId)}/deuda`)) : null,
  ]);
  let result = firstPage;
  // A page past the end (the list got shorter): show the last one.
  const last = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;
  if (result && page > last) {
    page = last;
    result = await settle(apiRequest<CustomerPage>(token, customersQuery(query, nivel, page)));
  }
  return data({
    available: result !== null,
    kpis: kpisOf(summary),
    page: pageOf(result?.clientes ?? [], result?.total ?? 0, page),
    nivel,
    selected,
    selectedId,
    orders: selectedId ? (orders ?? []).filter((o) => o.clienteId === selectedId).slice(0, 10) : [],
    debt,
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  try {
    if (intent === 'create' || intent === 'update') {
      const parsed = customerBody(form, intent === 'update');
      if (!parsed.ok) return fail(parsed.message);
      const id = String(form.get('customerId') ?? '');
      const saved =
        intent === 'create'
          ? await apiRequest<Customer>(token, '/clientes', { method: 'POST', body: JSON.stringify(parsed.body) })
          : await apiRequest<Customer>(token, `/clientes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(parsed.body) });
      return redirect(`/panel/clientes?c=${saved.id}&guardado=1`);
    }
    if (intent === 'active') {
      // SSD-CUS-001 D-CUS-01 A: a low takes the customer out of the sale searches; their history stays.
      const id = String(form.get('customerId') ?? '');
      const activo = form.get('activo') === 'true';
      await apiRequest(token, `/clientes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ activo }) });
      return data<ActionData>({ ok: true, message: activo ? 'El cliente volvió a estar activo.' : 'Diste de baja al cliente. Su historial queda guardado.' });
    }
    if (intent === 'message') {
      // Opens the existing direct conversation with this customer, or starts one.
      const customerId = String(form.get('customerId') ?? '');
      const conversations = (await settle(apiRequest<Conversation[]>(token, '/messaging/conversations'))) ?? [];
      const existing = conversations.find(
        (c) => c.viewerAccess.canSend && c.participants.some((p) => p.customerId === customerId) && c.participants.length === 2,
      );
      const id =
        existing?.id ??
        (
          await apiRequest<{ id: string }>(token, '/messaging/conversations', {
            method: 'POST',
            body: JSON.stringify({ type: 'DIRECT', participantUserIds: [], participantCustomerIds: [customerId] }),
          })
        ).id;
      return redirect(`/panel/mensajes?c=${id}`);
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/** Clientes: list with search, customer card with contact, level, orders and a chat shortcut. */
export default function CustomersPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = customerAbilities(layout?.user);
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [searchParams] = useSearchParams();
  const base = `/panel/clientes`;
  const creating = searchParams.get('nuevo') === '1';
  const saved = searchParams.get('guardado') === '1';
  const query = searchParams.get('q') ?? '';
  const withQuery = (extra: Record<string, string>) => {
    const next = new URLSearchParams(query ? { q: query, ...extra } : extra);
    return next.size ? `${base}?${next}` : base;
  };

  if (!data.available) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Clientes" title="Clientes" />
        <p className="ws-alert" role="alert">No pudimos cargar los clientes. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Clientes"
        title="Clientes"
        lead="Las personas que te compran: su contacto, su nivel, sus pedidos y un atajo para escribirles."
        action={
          can.manage ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={withQuery({ nuevo: '1' })}>
              <Plus size={18} aria-hidden="true" /> Nuevo cliente
            </Link>
          ) : undefined
        }
      />

      <KpiCards
        label="Clientes"
        items={[
          { icon: Users, tone: 'blue', value: data.kpis.total, label: 'Clientes' },
          { icon: UserPlus, tone: 'green', value: data.kpis.recent, label: 'Nuevos', note: 'últimos 30 días' },
          { icon: Repeat, tone: 'orange', value: data.kpis.frequent, label: 'Frecuentes', to: '?nivel=FRECUENTE' },
          { icon: Crown, tone: 'yellow', value: data.kpis.vip, label: 'VIP', to: '?nivel=VIP' },
          { icon: Store, tone: 'neutral', value: data.kpis.wholesale, label: 'Mayoristas', to: '?nivel=MAYORISTA' },
        ]}
      />

      <Notice result={result} saved={saved} />

      <div className={`ws-catalog ws-catalog--two${creating || data.selected ? ' has-editor' : ''}`}>
        <section className="ws-card ws-card--table" aria-label="Clientes">
          <FilterBar
            search={{ placeholder: 'Buscar por nombre o email…', value: query }}
            selects={[{ name: 'nivel', label: 'Nivel', icon: Crown, value: data.nivel, options: LEVEL_FILTERS }]}
          />
          {data.page.total === 0 ? (
            <div className="ws-empty">
              <b>{query || data.nivel ? 'Nadie coincide con la búsqueda.' : 'Todavía no hay clientes.'}</b>{' '}
              {!query && !data.nivel && 'Agregalos a mano o se registran solos al comprar en tu tienda.'}
            </div>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Teléfono</th>
                    <th>Nivel</th>
                    <th>Cliente desde</th>
                    <th className="is-actions">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.page.rows.map((customer) => {
                    const level = LEVELS[customer.nivel ?? 'NUEVO'];
                    return (
                      <tr key={customer.id} className={customer.id === data.selectedId ? 'is-selected' : undefined}>
                        <td>
                          <span className="ws-person">
                            <span className="ws-person__avatar" aria-hidden="true">
                              {initials(customer.nombre)}
                            </span>
                            <span className="ws-person__text">
                              <b>{customer.nombre}</b>
                              <small>{customer.email ?? 'Sin email'}</small>
                            </span>
                          </span>
                        </td>
                        <td>{customer.telefono ?? '—'}</td>
                        <td>
                          <span className="ws-pills">
                            <StatusPill tone={level.tone}>{level.label}</StatusPill>
                            {customer.esMayorista ? <StatusPill tone="secondary">Mayorista</StatusPill> : null}
                            {customer.activo === false ? <StatusPill tone="muted">De baja</StatusPill> : null}
                          </span>
                        </td>
                        <td>{new Date(customer.createdAt).toLocaleDateString('es-AR')}</td>
                        <td className="is-actions">
                          <Link className="ws-icon-link" to={withQuery({ c: customer.id })} aria-label={`Ver a ${customer.nombre}`} title="Ver cliente">
                            <Eye size={18} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={data.page} noun={data.page.total === 1 ? 'cliente' : 'clientes'} />
        </section>

        {(creating || data.selected) && (
          <aside className="ws-card ws-catalog__editor" aria-labelledby="customer-title">
            <div className="ws-card__head">
              <h2 id="customer-title" className="ws-card__title">{creating ? 'Nuevo cliente' : data.selected?.nombre}</h2>
              <Link className="ws-icon-button" to={withQuery({})} aria-label="Cerrar">
                <X size={18} aria-hidden="true" />
              </Link>
            </div>

            {!creating && data.selected && (
              <>
                <p className="ws-meta">
                  <span className={`ws-chip ws-chip--${LEVELS[data.selected.nivel ?? 'NUEVO'].tone}`}>Cliente {LEVELS[data.selected.nivel ?? 'NUEVO'].label.toLowerCase()}</span>
                  {data.selected.esMayorista && <span className="ws-chip ws-chip--secondary">Mayorista</span>}
                  {data.selected.activo === false && <span className="ws-chip ws-chip--muted">De baja</span>}
                  <span>Desde {formatDateTime(data.selected.createdAt)}</span>
                </p>
                <Form method="post">
                  <input type="hidden" name="intent" value="message" />
                  <input type="hidden" name="customerId" value={data.selected.id} />
                  <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                    <MessagesSquare size={16} aria-hidden="true" /> Escribirle
                  </button>
                </Form>
              </>
            )}

            <Form method="post" className="ws-form" key={creating ? 'new' : data.selected?.id}>
              <input type="hidden" name="intent" value={creating ? 'create' : 'update'} />
              {!creating && data.selected && <input type="hidden" name="customerId" value={data.selected.id} />}
              <fieldset disabled={!can.manage} className="ws-form ws-catalog__fields">
                {[
                  ['nombre', 'Nombre', true, data.selected?.nombre],
                  ['telefono', 'Teléfono (opcional)', false, data.selected?.telefono],
                  ['email', 'Email (opcional)', false, data.selected?.email],
                  ['direccion', 'Dirección (opcional)', false, data.selected?.direccion],
                ].map(([name, label, required, value]) => (
                  <label key={String(name)} className="ws-field">
                    <span className="ws-field__label">{label}</span>
                    <span className="ws-field__control">
                      <input
                        name={String(name)}
                        type={INPUT_TYPES[String(name)] ?? 'text'}
                        required={Boolean(required)}
                        defaultValue={creating ? '' : String(value ?? '')}
                      />
                    </span>
                  </label>
                ))}
                <fieldset className="ws-form">
                  <legend className="ws-field__label">Datos para facturar (opcional)</legend>
                  <label className="ws-field">
                    <span className="ws-field__label">Tipo de documento</span>
                    <span className="ws-field__control">
                      <select name="tipoDocumento" defaultValue={creating ? '' : (data.selected?.tipoDocumento ?? '')}>
                        <option value="">Sin documento</option>
                        {DOCUMENT_TYPES.map((type) => (
                          <option key={type.value} value={type.value}>{type.label}</option>
                        ))}
                      </select>
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Número</span>
                    <span className="ws-field__control">
                      <input name="numeroDocumento" inputMode="numeric" defaultValue={creating ? '' : (data.selected?.numeroDocumento ?? '')} />
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Condición frente al IVA</span>
                    <span className="ws-field__control">
                      <select name="condicionIvaReceptor" defaultValue={creating ? '' : (data.selected?.condicionIvaReceptor ?? '')}>
                        <option value="">Sin indicar</option>
                        {IVA_CONDITIONS.map((condition) => (
                          <option key={condition.value} value={condition.value}>{condition.label}</option>
                        ))}
                      </select>
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Razón social</span>
                    <span className="ws-field__control">
                      <input name="razonSocial" defaultValue={creating ? '' : (data.selected?.razonSocial ?? '')} />
                    </span>
                  </label>
                </fieldset>
                {can.wholesale && (
                  <>
                    <input type="hidden" name="esMayorista" value="false" />
                    <label className="ws-check">
                      <input type="checkbox" name="esMayorista" value="true" defaultChecked={!creating && Boolean(data.selected?.esMayorista)} />
                      <span>
                        <b>Mayorista</b>
                        <small>Paga el precio mayorista de cada producto que lo tenga, si es el más bajo.</small>
                      </span>
                    </label>
                  </>
                )}
                {can.manage && <button className="ws-button ws-button--primary" disabled={busy}>{creating ? 'Crear cliente' : 'Guardar cambios'}</button>}
              </fieldset>
            </Form>

            {!creating && data.selected && can.manage && (
              <Form method="post" className="ws-form">
                <input type="hidden" name="intent" value="active" />
                <input type="hidden" name="customerId" value={data.selected.id} />
                <input type="hidden" name="activo" value={data.selected.activo === false ? 'true' : 'false'} />
                <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                  {data.selected.activo === false ? 'Reactivar cliente' : 'Dar de baja'}
                </button>
                {data.selected.activo !== false && <small className="ws-field__hint">Deja de aparecer al vender. Sus ventas, pedidos y chats quedan guardados.</small>}
              </Form>
            )}

            {!creating && data.debt && (
              <div className="ws-context__group">
                <span>SALDO PENDIENTE</span>
                {Number(data.debt.deuda) <= 0 ? (
                  <p className="ws-page__lead">No debe nada.</p>
                ) : (
                  <>
                    <p className="ws-page__lead">
                      Debe <strong>{formatMoney(data.debt.deuda)}</strong>.
                    </p>
                    <DebtList ventas={data.debt.ventas} anteriores={data.debt.anteriores ?? []} />
                    <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/clientes/cuenta-corriente?c=${data.selected?.id ?? ''}`}>
                      Cobrarle
                    </Link>
                  </>
                )}
              </div>
            )}

            {!creating && (
              <div className="ws-context__group">
                <span>ÚLTIMOS PEDIDOS</span>
                {data.orders.length === 0 ? (
                  <p className="ws-page__lead">Todavía no hizo pedidos.</p>
                ) : (
                  <ul className="ws-batches">
                    {data.orders.map((order) => {
                      const state = orderState(order.estado);
                      return (
                        <li key={order.id}>
                          <span>
                            <Link className="ws-catalog__name" to={`/panel/pedidos/${order.id}`}>{formatMoney(order.total)}</Link>
                            <small>{formatDateTime(order.createdAt)}</small>
                          </span>
                          <span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
