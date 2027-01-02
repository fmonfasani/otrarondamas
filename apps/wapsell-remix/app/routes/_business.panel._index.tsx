import { allows, byPermission } from '~/utils/viewer';
import { data, type LoaderFunctionArgs, type MetaFunction, redirect } from 'react-router';
import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
import { AlertTriangle, ImagePlus, ShoppingBag, Users, Wallet } from 'lucide-react';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import { formatDateTime, formatMoney, orderState } from '~/utils/format';
import { onboardingProgress, onboardingSteps, type OnboardingStep } from '~/utils/onboarding';
import { missingPhoto, type Product } from '~/utils/catalog';
import { CodeAlerts } from '~/components/panel/CodeAlerts';
import { MissingPhotosNotice } from '~/components/panel/MissingPhotosNotice';
import type { CodeAlert } from '~/utils/atribucion';
import type { DeliveryPanel } from '~/utils/envios';
import { KpiCards, PageHeader, StatusPill, type Kpi } from '~/components/panel/PageParts';
import { panelCoverUrl, type BrandPanel } from '~/utils/marca';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };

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
  if (user?.rol === 'REPARTIDOR' && !byPermission(user)) throw redirect('/panel/entregas');
  const owner = user?.rol === 'OWNER';
  const [orders, cash, alerts, customers, products, business, sales, mercadoPago, delivery, cuit, brand, codeAlerts] = await Promise.all([
    settle(apiRequest<Order[]>(token, '/pedidos')),
    settle(apiRequest<CashStatus>(token, '/caja/estado')),
    settle(apiRequest<Alerts>(token, '/inventario/alertas')),
    settle(apiRequest<unknown[]>(token, '/clientes')),
    owner ? settle(apiRequest<Product[]>(token, '/catalogo/productos')) : null,
    owner ? settle(apiRequest<{ slug: string; telefono: string; direccion: string }>(token, '/negocio')) : null,
    owner ? settle(apiRequest<{ data: unknown[] }>(token, '/ventas?pageSize=1')) : null,
    owner ? settle(apiRequest<{ available: boolean; connected: boolean }>(token, '/cobros/mercadopago')) : null,
    owner ? settle(apiRequest<DeliveryPanel>(token, '/negocio/envios')) : null,
    owner ? settle(apiRequest<CuitStatus>(token, '/negocio/cuit')) : null,
    settle(apiRequest<BrandPanel>(token, '/negocio/marca', { headers: screenVisit('/') })),
    // SSD-ATR-001 §28.D: who can act on a creator's code (ATTRIBUTION_VIEW).
    allows(user, 'ATTRIBUTION_VIEW', ['OWNER', 'ADMIN']) ? settle(apiRequest<CodeAlert[]>(token, '/red/atribucion/alertas')) : null,
  ]);
  // Onboarding: the Owner sees the guide until every step is done; each one ticks from real data.
  const welcome = new URL(request.url).searchParams.get('bienvenida') === '1';
  let firstSteps: { steps: OnboardingStep[]; welcome: boolean } | null = null;
  if (owner) {
    const steps = onboardingSteps({
      business,
      products,
      hasSale: sales ? sales.data.length > 0 : null,
      mercadoPago,
      delivery,
      hasOrder: orders ? orders.length > 0 : null,
    });
    if (welcome || !onboardingProgress(steps).complete) firstSteps = { steps, welcome };
  }
  return data({
    pendingOrders: orders?.filter((order) => order.estado === 'RECIBIDO').length ?? null,
    recentOrders: orders?.slice(0, 5) ?? null,
    cash,
    alertCount: alerts ? alerts.stockBajo.length + alerts.lotesPorVencer.length : null,
    customerCount: customers?.length ?? null,
    firstSteps,
    // The cover everyone in the team sees; only the Owner is offered to add one.
    portada: brand?.portada?.version ?? null,
    offerCover: brand !== null && !brand.portada && brand.puedeEditar,
    // OR-B4-058: from day 60 without a validated CUIT the Owner is warned; after 90 days the
    // store takes no online orders.
    cuitNotice: cuit && (cuit.avisar || cuit.limitado) ? { limitado: cuit.limitado, dias: cuit.diasRestantes } : null,
    // Owner 2026-12-28: warn about published products that the store hides for lack of a photo.
    missingPhotos: products ? products.filter(missingPhoto).length : 0,
    codeAlerts: codeAlerts ?? [],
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
  const kpis: Kpi[] = [
    { icon: ShoppingBag, tone: 'orange', value: value(data.pendingOrders), label: 'Pedidos por confirmar', to: `${base}/pedidos?estado=RECIBIDO` },
    {
      icon: Wallet,
      tone: open ? 'green' : 'neutral',
      value: data.cash ? (open ? formatMoney(data.cash.aperturaVigente?.montoInicial) : 'Cerrada') : '—',
      label: data.cash?.caja.nombre ?? 'Caja',
      note: open && data.cash?.aperturaVigente ? `Abierta desde ${formatDateTime(data.cash.aperturaVigente.fechaApertura)}` : undefined,
    },
    { icon: AlertTriangle, tone: 'red', value: value(data.alertCount), label: 'Alertas de stock', note: 'Stock bajo y lotes por vencer' },
    { icon: Users, tone: 'blue', value: value(data.customerCount), label: 'Clientes' },
  ];

  return (
    <div className="ws-page">
      <Cover version={data.portada} offer={data.offerCover} nombre={layout?.user.empresaNombre ?? 'tu negocio'} />
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title={`Hola, ${firstName(layout?.user.nombre ?? '')}.`}
        lead="Esto es lo que necesita tu atención hoy."
      />

      {data.cuitNotice ? (
        <p className="ws-alert" role="status">
          {data.cuitNotice.limitado
            ? 'Tu tienda no está tomando pedidos online porque el CUIT del negocio no está validado. '
            : `Te quedan ${data.cuitNotice.dias} ${data.cuitNotice.dias === 1 ? 'día' : 'días'} para validar el CUIT del negocio. Después, la tienda deja de tomar pedidos online. `}
          <Link to={`${base}/cobros`}>Validar el CUIT</Link>
        </p>
      ) : null}

      <MissingPhotosNotice count={data.missingPhotos} to={`${base}/mercaderia?tienda=falta-foto`} action="Agregar las fotos" />

      <CodeAlerts alerts={data.codeAlerts} />

      {data.firstSteps && <FirstSteps steps={data.firstSteps.steps} welcome={data.firstSteps.welcome} />}

      <KpiCards items={kpis} label="Resumen de hoy" />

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
            <p>Cuando entre uno desde la tienda o un canal, lo vas a ver acá.</p>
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
                    <StatusPill tone={state.tone}>{state.label}</StatusPill>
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

/** The business's cover (Owner, 2026-12-29); without one, the Owner is offered to add it. */
function Cover({ version, offer, nombre }: Readonly<{ version: string | null; offer: boolean; nombre: string }>) {
  if (version) return <img className="ws-cover" src={panelCoverUrl(version)} alt={`Portada de ${nombre}`} />;
  if (!offer) return null;
  return (
    <Link className="ws-cover ws-cover--empty" to="/panel/marca#brand-cover">
      <ImagePlus size={18} aria-hidden="true" /> Agregá la portada de tu negocio
    </Link>
  );
}

/** ADR-IDN-008 · Onboarding: the guide to the first online order, ticked from the business's data. */
function FirstSteps({ steps, welcome }: Readonly<{ steps: OnboardingStep[]; welcome: boolean }>) {
  const progress = onboardingProgress(steps);
  return (
    <section className="ws-card ws-first-steps" aria-labelledby="first-steps">
      <div className="ws-card__head">
        <h2 id="first-steps" className="ws-card__title">{welcome ? '¡Tu negocio ya está creado! Empezá a vender en 15 minutos' : 'Empezá a vender en 15 minutos'}</h2>
        <span className="ws-chip ws-chip--danger">{progress.done} de {progress.total}</span>
      </div>
      <div
        className="ws-first-steps__bar"
        role="progressbar"
        aria-label="Avance de los primeros pasos"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
      >
        <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
      </div>
      <ol className="ws-first-steps__list">
        {steps.map((step) => (
          <li key={step.key} className={step.done ? 'is-done' : step === progress.next ? 'is-next' : undefined}>
            {step.to && !step.done ? <Link to={step.to}><b>{step.title}</b></Link> : <b>{step.title}</b>}
            <span>{step.done ? 'Hecho.' : step.text}</span>
          </li>
        ))}
      </ol>
      <p className="ws-first-steps__hint">Tip: instalá Wapsell en este dispositivo desde el menú del navegador («Instalar app» o «Agregar a pantalla de inicio»).</p>
    </section>
  );
}
