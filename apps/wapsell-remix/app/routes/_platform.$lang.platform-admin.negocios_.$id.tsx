import { platformRequest } from '~/services/platform.server';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { planLimits, planName, planPrice } from '~/utils/planes';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { GRATIFICACION_ESTADOS, ROLE_NAMES, activityLabel, numberText, type BusinessDetail } from '~/utils/platform';
import { formatMoney } from '~/utils/format';
import { readInvoiceForm, saveInvoice } from '~/services/facturas-wapsell.server';
import { WapsellInvoices } from '~/components/platform/WapsellInvoices';

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [{ title: `${loaderData?.business.nombre ?? 'Negocio'} · Plataforma · Wapsell` }];

/**
 * One Business seen from the platform: totals only, never its customers (OR-B4-038).
 * Opening it is written to that Business's audit log by the API.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const business = await platformRequest<BusinessDetail>(token, `/businesses/${encodeURIComponent(params.id ?? '')}`);
  return data({ business, origin: new URL(request.url).origin });
}

type ActionData = { ok: boolean; message: string; intent?: 'guia' | 'gratificacion' | 'factura' };

/** D-PLT-03 — Wapsell gives the Business a plan (audited in the Business's log by the API). */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await readInvoiceForm(request);
  if (!form) return data<ActionData>({ ok: false, message: 'La factura puede pesar hasta 10 MB.', intent: 'factura' }, { status: 413 });
  // OR-B4-086: the PDF of an invoice of the plan, or taking one back.
  if (form.get('intent') === 'factura' || form.get('intent') === 'factura-quitar') {
    const { status, ...saved } = await saveInvoice(token, params.id ?? '', form);
    return data<ActionData>({ ...saved, intent: 'factura' }, { status });
  }
  const plan = String(form.get('plan') ?? '');
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data<ActionData>({ ok, message }, { status });
  // PLAN-PLT-USO-002 fase 5: the fixed guide of a función it did not use, as a draft for its Owner.
  // Nothing is sent: the draft opens in Correo, where the administrator reads it and sends it.
  // OR-B4-076: give, renew, change or remove (0 %) the gratificación of the plan.
  if (form.get('intent') === 'gratificacion') {
    const porcentaje = Number(form.get('porcentaje'));
    try {
      await apiRequest(token, `/platform-admin/businesses/${encodeURIComponent(params.id ?? '')}/gratificacion`, {
        method: 'POST',
        body: JSON.stringify({
          porcentaje,
          meses: Number(form.get('meses')) || undefined,
          motivo: String(form.get('motivo') ?? '').trim() || undefined,
        }),
      });
      return data<ActionData>({
        ok: true,
        message: porcentaje > 0 ? `Listo: gratificación del ${porcentaje} %.` : 'Listo: le sacaste la gratificación. Tiene 7 días para cargar la tarjeta.',
        intent: 'gratificacion',
      });
    } catch (error) {
      if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message, intent: 'gratificacion' }, { status: error.status });
      throw error;
    }
  }
  if (form.get('intent') === 'guia') {
    try {
      const draft = await apiRequest<{ mensajeId: string }>(
        token,
        `/platform-admin/businesses/${encodeURIComponent(params.id ?? '')}/usage/guia`,
        { method: 'POST', body: JSON.stringify({ funcion: String(form.get('funcion') ?? '') }) },
      );
      return redirect(`/${params.lang ?? 'es'}/platform-admin/correo/nuevo?borrador=${encodeURIComponent(draft.mensajeId)}`);
    } catch (error) {
      if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message, intent: 'guia' }, { status: error.status });
      throw error;
    }
  }
  try {
    await apiRequest(token, `/platform-admin/businesses/${encodeURIComponent(params.id ?? '')}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ plan }),
    });
    return answer(true, `Listo: el negocio pasó al plan ${planName(plan)}.`);
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

export default function PlatformBusiness() {
  const { business: b, origin } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const store = `${origin}/tienda/${b.slug}`;
  const sold30 = b.ultimos30.mostrador.total + b.ultimos30.tienda.total;
  return (
    <PlatformShell title={b.nombre} subtitle={`Alta ${new Date(b.createdAt).toLocaleDateString('es-AR')} · ${activityLabel(b.ultimaActividad)}`}>
      <Link to={`/${lang}/platform-admin/negocios`} className="text-sm text-[color:var(--text-secondary)] underline">
        ← Negocios
      </Link>
      <Link
        to={`/${lang}/platform-admin/negocios/${b.id}/roles`}
        className="ml-4 text-sm font-medium text-[color:var(--action-primary-strong)] underline"
      >
        Roles del negocio
      </Link>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Vendido en 30 días"
          value={formatMoney(sold30)}
          detail={`Mostrador ${formatMoney(b.ultimos30.mostrador.total)} (${b.ultimos30.mostrador.operaciones}) · tienda ${formatMoney(b.ultimos30.tienda.total)} (${b.ultimos30.tienda.operaciones})`}
        />
        <MetricCard label="Equipo" value={numberText(b.equipo)} detail="Miembros activos" />
        <MetricCard label="Productos activos" value={numberText(b.productos)} />
        <MetricCard label="Clientes" value={numberText(b.clientes)} detail={`${numberText(b.pedidos)} pedidos desde el comienzo`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 shadow-sm">
          <h2 className="font-semibold">Negocio</h2>
          <dl className="mt-4 grid grid-cols-[140px_1fr] gap-y-3 text-sm">
            <dt className="text-[color:var(--text-secondary)]">Owner</dt>
            <dd>{b.owner ? `${b.owner.nombre} · ${b.owner.email}` : 'Sin Owner activo'}</dd>
            <dt className="text-[color:var(--text-secondary)]">Tienda</dt>
            <dd>
              <a href={store} target="_blank" rel="noreferrer" className="underline">{store.replace(/^https?:\/\//, '')}</a>
            </dd>
            <dt className="text-[color:var(--text-secondary)]">Teléfono</dt>
            <dd>{b.telefono || '—'}</dd>
            <dt className="text-[color:var(--text-secondary)]">Dirección</dt>
            <dd>{b.direccion || '—'}</dd>
            <dt className="text-[color:var(--text-secondary)]">Cobros online</dt>
            <dd>{b.cobraOnline ? 'Mercado Pago conectado' : 'No conectado'}</dd>
          </dl>
        </section>
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 shadow-sm">
          <h2 className="font-semibold">Uso</h2>
          <dl className="mt-4 grid grid-cols-[180px_1fr] gap-y-3 text-sm">
            {Object.entries(b.equipoPorRol).map(([role, count]) => (
              <div key={role} className="contents">
                <dt className="text-[color:var(--text-secondary)]">{ROLE_NAMES[role] ?? role}</dt>
                <dd className="tabular-nums">{count}</dd>
              </div>
            ))}
            <dt className="text-[color:var(--text-secondary)]">Conversaciones</dt>
            <dd className="tabular-nums">{numberText(b.conversaciones)}</dd>
            <dt className="text-[color:var(--text-secondary)]">Devoluciones</dt>
            <dd className="tabular-nums">{numberText(b.devoluciones)}</dd>
          </dl>
        </section>
      </div>
      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 shadow-sm" aria-labelledby="plan-title">
        <h2 id="plan-title" className="font-semibold">
          Plan {b.plan.nombre}
        </h2>
        <p className="mt-1 text-sm text-[color:var(--text-secondary)]">
          {planPrice(b.plan)} · desde el {new Date(b.plan.desde).toLocaleDateString('es-AR')} · {planLimits(b.plan).join(' · ')}
        </p>
        {result && !result.intent && (
          <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'mt-3 text-sm text-[color:var(--status-success-strong)]' : 'mt-3 text-sm text-[color:var(--status-danger-strong)]'}>
            {result.message}
          </p>
        )}
        <Form method="post" className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            <span className="text-[color:var(--text-secondary)]">Cambiar a</span>
            <select name="plan" defaultValue={b.plan.id} className="rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm">
              {b.planes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} · {planPrice(p)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy} className="rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold">
            Guardar plan
          </button>
        </Form>
        <p className="mt-2 text-xs text-[color:var(--text-secondary)]">
          El cambio rige ya y queda en la auditoría del negocio. Si tiene débito automático, el próximo débito cobra el plan nuevo.
        </p>
      </section>
      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 shadow-sm" aria-labelledby="grat-title">
        <h2 id="grat-title" className="font-semibold">Gratificación del plan</h2>
        <p className="mt-1 text-sm text-[color:var(--text-secondary)]">
          {b.gratificacion
            ? `${b.gratificacion.porcentaje} % hasta el ${new Date(b.gratificacion.hasta).toLocaleDateString('es-AR')} · ${GRATIFICACION_ESTADOS[b.gratificacion.estado]}`
            : 'Sin gratificación: paga el plan completo.'}
          {b.montoAPagar != null ? ` · paga ${formatMoney(b.montoAPagar)} por mes` : ''}
        </p>
        {result?.intent === 'gratificacion' && (
          <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'mt-3 text-sm text-[color:var(--status-success-strong)]' : 'mt-3 text-sm text-[color:var(--status-danger-strong)]'}>
            {result.message}
          </p>
        )}
        <Form method="post" className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="intent" value="gratificacion" />
          <label className="grid gap-1 text-sm">
            <span className="text-[color:var(--text-secondary)]">Porcentaje (0 la saca)</span>
            <input name="porcentaje" type="number" min={0} max={100} step={1} required defaultValue={b.gratificacion?.porcentaje ?? 100} className="w-28 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-[color:var(--text-secondary)]">Meses</span>
            <input name="meses" type="number" min={1} max={24} step={1} defaultValue={6} className="w-24 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm" />
          </label>
          <label className="grid flex-1 gap-1 text-sm">
            <span className="text-[color:var(--text-secondary)]">Motivo (opcional)</span>
            <input name="motivo" maxLength={200} className="min-w-0 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm" />
          </label>
          <button type="submit" disabled={busy} className="rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold">
            {b.gratificacion ? 'Renovar o cambiar' : 'Dar gratificación'}
          </button>
        </Form>
        <p className="mt-2 text-xs text-[color:var(--text-secondary)]">
          Con el mismo porcentaje, los meses se suman al final de la actual. Si baja o se saca y el negocio no tiene tarjeta, tiene 7 días para cargarla.
        </p>
      </section>
      <WapsellInvoices
        invoices={b.facturas ?? []}
        base={`/${lang}/platform-admin/negocios/${b.id}`}
        busy={busy}
        result={result?.intent === 'factura' ? result : null}
      />
      {b.uso ? (
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-semibold">Uso de Wapsell en los últimos 30 días</h2>
            <Link to={`/${lang}/platform-admin/uso/negocios`} className="text-sm font-medium text-[color:var(--action-primary-strong)] underline">
              Comparar con otros negocios
            </Link>
          </div>
          <p className="mt-2 text-sm text-[color:var(--text-secondary)]">
            Usó <strong className="text-[color:var(--text-primary)]">{numberText(b.uso.funcionesUsadas)}</strong> de las{' '}
            {numberText(b.uso.funcionesDisponibles)} funciones que su plan incluye ({b.uso.amplitud} %).
          </p>
          {b.uso.sinUsar.length > 0 ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">Tiene y no usó</h3>
              <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                «Preparar guía» deja en tu Correo un borrador para el Owner con la guía fija de esa función. No se manda
                hasta que lo revises y lo envíes desde ahí.
              </p>
              {result?.intent === 'guia' ? (
                <p role="alert" className="mt-2 text-sm text-[color:var(--status-danger-strong)]">
                  {result.message}
                </p>
              ) : null}
              <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                {b.uso.sinUsar.map((f) => (
                  <li key={f.clave}>
                    <Link
                      to={`/${lang}/platform-admin/uso/detalle?nivel=funcion&clave=${encodeURIComponent(f.clave)}`}
                      className="inline-block rounded-full border border-[color:var(--border-default)] px-3 py-1 text-[color:var(--text-secondary)] hover:underline"
                    >
                      {f.modulo} · {f.nombre}
                    </Link>
                    {f.guia ? (
                      <Form method="post" className="ml-1 inline">
                        <input type="hidden" name="intent" value="guia" />
                        <input type="hidden" name="funcion" value={f.clave} />
                        <button
                          type="submit"
                          disabled={busy}
                          className="font-medium text-[color:var(--action-primary-strong)] underline disabled:opacity-60"
                          aria-label={`Preparar la guía de ${f.nombre} para el Owner`}
                        >
                          Preparar guía
                        </button>
                      </Form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}
      <p className="text-xs text-[color:var(--text-secondary)]">
        Solo totales: los datos de los clientes de este negocio no se muestran en la plataforma. Esta consulta queda registrada en la
        auditoría del negocio.
      </p>
    </PlatformShell>
  );
}
