import { json, type LoaderFunctionArgs, type MetaFunction, redirect } from '@remix-run/node';
import { Link, useLoaderData, useRouteLoaderData } from '@remix-run/react';
import { AlertTriangle, ShoppingBag, Users, Wallet } from 'lucide-react';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney, orderState } from '~/utils/format';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Inicio · Wapsell' }];

interface Order {
  id: string;
  estado: string;
  total: string;
  createdAt: string;
  canalOrigen: string;
  Cliente?: { nombre: string } | null;
}
interface CashStatus {
  caja: { estado: 'ABIERTA' | 'CERRADA'; nombre: string };
  aperturaVigente: { montoInicial: string; fechaApertura: string } | null;
}
interface Alerts {
  stockBajo: unknown[];
  lotesPorVencer: unknown[];
}

interface CuitStatus {
  avisar: boolean;
  limitado: boolean;
  diasRestantes: number | null;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const user = await getCurrentUser(token);
  // Fase 5: a courier's panel is their deliveries.
  if (user?.rol === 'REPARTIDOR') throw redirect('/panel/entregas');
  const owner = user?.rol === 'OWNER';
  const [orders, cash, alerts, customers, products, business, cuit] = await Promise.all([
    settle(apiRequest<Order[]>(token, '/pedidos')),
    settle(apiRequest<CashStatus>(token, '/caja/estado')),
    settle(apiRequest<Alerts>(token, '/inventario/alertas')),
    settle(apiRequest<unknown[]>(token, '/clientes')),
    owner ? settle(apiRequest<unknown[]>(token, '/catalogo/productos')) : null,
    owner ? settle(apiRequest<{ slug: string }>(token, '/negocio')) : null,
    owner ? settle(apiRequest<CuitStatus>(token, '/negocio/cuit')) : null,
  ]);
  // ADR-IDN-008 — first steps for the Owner: right after creating the business, or while the
  // catalog is still empty.
  const welcome = new URL(request.url).searchParams.get('bienvenida') === '1';
  const firstSteps = owner && (welcome || products?.length === 0) ? { slug: business?.slug ?? null, welcome } : null;
  return json({
    pendingOrders: orders?.filter((order) => order.estado === 'RECIBIDO').length ?? null,
    recentOrders: orders?.slice(0, 5) ?? null,
    cash,
    alertCount: alerts ? alerts.stockBajo.length + alerts.lotesPorVencer.length : null,
    customerCount: customers?.length ?? null,
    firstSteps,
    // OR-B4-058: from day 60 without a validated CUIT the Owner is warned; after 90 days the
    // store takes no online orders.
    cuitNotice: cuit && (cuit.avisar || cuit.limitado) ? { limitado: cuit.limitado, dias: cuit.diasRestantes } : null,
  });
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Business panel home — real figures from the API; sections the role cannot read show "—". */
export default function DashboardHome() {
  const data = useLoaderData<typeof loader>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const base = `/panel`;
  const open = data.cash?.caja.estado === 'ABIERTA';
  const value = (n: number | null) => (n === null ? '—' : n);

  return (
    <div className="ws-page">
      <div className="ws-page__head">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Hola, {firstName(layout?.user.nombre ?? '')}.</h1>
          <p className="ws-page__lead">Esto es lo que necesita tu atención hoy.</p>
        </div>
      </div>

      {data.cuitNotice ? (
        <p className="ws-alert" role="status">
          {data.cuitNotice.limitado
            ? 'Tu tienda no está tomando pedidos online porque el CUIT del negocio no está validado. '
            : `Te quedan ${data.cuitNotice.dias} ${data.cuitNotice.dias === 1 ? 'día' : 'días'} para validar el CUIT del negocio. Después, la tienda deja de tomar pedidos online. `}
          <Link to={`${base}/cobros`}>Validar el CUIT</Link>
        </p>
      ) : null}

      {data.firstSteps && <FirstSteps base={base} slug={data.firstSteps.slug} welcome={data.firstSteps.welcome} />}

      <div className="ws-stats">
        <Link className="ws-stat" to={`${base}/pedidos?estado=RECIBIDO`}>
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--warning"><ShoppingBag size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">{value(data.pendingOrders)}</span>
          <span className="ws-stat__label">Pedidos por confirmar</span>
        </Link>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className={`ws-stat__symbol ${open ? 'ws-chip--success' : 'ws-chip--muted'}`}>
              <Wallet size={20} aria-hidden="true" />
            </span>
            {open && <span className="ws-chip ws-chip--success">Abierta</span>}
          </span>
          <span className="ws-stat__value">
            {data.cash ? (open ? formatMoney(data.cash.aperturaVigente?.montoInicial) : 'Cerrada') : '—'}
          </span>
          <span className="ws-stat__label">{data.cash?.caja.nombre ?? 'Caja'}</span>
          {open && data.cash?.aperturaVigente && (
            <span className="ws-stat__hint">
              Abierta desde {formatDateTime(data.cash.aperturaVigente.fechaApertura)}
            </span>
          )}
        </div>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--primary"><AlertTriangle size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">{value(data.alertCount)}</span>
          <span className="ws-stat__label">Alertas de stock</span>
          <span className="ws-stat__hint">Stock bajo y lotes por vencer</span>
        </div>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--secondary"><Users size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">{value(data.customerCount)}</span>
          <span className="ws-stat__label">Clientes</span>
        </div>
      </div>

      <section className="ws-card" aria-labelledby="recent-orders">
        <div className="ws-card__head">
          <h2 id="recent-orders" className="ws-card__title">Últimos pedidos</h2>
          <Link className="ws-link" to={`${base}/pedidos`}>Ver todos</Link>
        </div>
        {data.recentOrders === null ? (
          <p className="ws-alert">No pudimos cargar los pedidos.</p>
        ) : data.recentOrders.length === 0 ? (
          <div className="ws-empty">
            <b>Todavía no hay pedidos.</b>
            Cuando entre uno desde la tienda o un canal, lo vas a ver acá.
          </div>
        ) : (
          <div className="ws-list">
            {data.recentOrders.map((order) => {
              const state = orderState(order.estado);
              return (
                <Link key={order.id} className="ws-list__row" to={`${base}/pedidos/${order.id}`}>
                  <span className="ws-list__main">
                    <b>{order.Cliente?.nombre ?? 'Cliente'}</b>
                    <span>{formatDateTime(order.createdAt)} · {order.canalOrigen}</span>
                  </span>
                  <span className="ws-list__aside">
                    {formatMoney(order.total)}
                    <span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** ADR-IDN-008 (Figma Page 3 · 10): what to do first in a new business. */
function FirstSteps({ base, slug, welcome }: Readonly<{ base: string; slug: string | null; welcome: boolean }>) {
  const steps = [
    { title: 'Cargá tu catálogo', text: 'El panel tiene el 100 % de tus productos: todas las ventas pasan por acá.', to: `${base}/productos` },
    { title: 'Sumá a tu equipo', text: 'Invitá a vendedores y a quien maneja el stock.', to: `${base}/equipo` },
    { title: 'Mirá tu tienda', text: 'Es la vidriera online de tu negocio.', to: slug ? `/tienda/${slug}` : null },
    { title: 'Completá tus datos', text: 'Contacto, dirección y, cuando lo tengas, el CUIT.', to: `${base}/ajustes` },
  ];
  return (
    <section className="ws-card ws-first-steps" aria-labelledby="first-steps">
      <div className="ws-card__head">
        <h2 id="first-steps" className="ws-card__title">{welcome ? '¡Tu negocio ya está creado! Primeros pasos' : 'Primeros pasos'}</h2>
      </div>
      <ol className="ws-first-steps__list">
        {steps.map((step) => (
          <li key={step.title}>
            {step.to ? <Link to={step.to}><b>{step.title}</b></Link> : <b>{step.title}</b>}
            <span>{step.text}</span>
          </li>
        ))}
      </ol>
      <p className="ws-first-steps__hint">Tip: instalá Wapsell en este dispositivo desde el menú del navegador («Instalar app» o «Agregar a pantalla de inicio»).</p>
    </section>
  );
}
