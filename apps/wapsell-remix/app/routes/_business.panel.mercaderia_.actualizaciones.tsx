import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { SectionTabs } from '~/components/panel/PageParts';
import { catalogAbilities } from '~/utils/catalog';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Actualizaciones del catálogo base · Wapsell' }];
export const handle = { pageHeader: true };

type BaseUpdate = {
  productoId: string;
  catalogo: string;
  actual: { nombre: string; marca: string | null; codigoBarras: string | null };
  nuevo: { nombre: string; marca: string | null; codigoBarras: string | null };
  packsNuevos: string[];
};

/**
 * F1e E4 (Owner 2026-12-11, D-F1e-5) — «Hay una actualización»: what Wapsell changed in base
 * products the business copied. The business applies it (name, brand, barcode, new packs; never
 * the price) or keeps its own. Nothing changes on its own.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data({ updates: await settle(apiRequest<BaseUpdate[]>(token, '/catalogo/base/actualizaciones')) });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const aplicar = form.get('aplicar') === 'true';
  try {
    const done = await apiRequest<{ codigoBarrasConservado?: boolean }>(
      token,
      `/catalogo/base/actualizaciones/${encodeURIComponent(String(form.get('productoId') ?? ''))}`,
      { method: 'POST', body: JSON.stringify({ aplicar }) },
    );
    const kept = done.codigoBarrasConservado ? ' El código de barras quedó como estaba (otro producto tuyo ya lo usa).' : '';
    return data<ActionData>({ ok: true, message: aplicar ? `Actualización aplicada; el precio no cambió.${kept}` : 'Quedó como lo tenías.' });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

function Change({ label, before, after }: Readonly<{ label: string; before: string | null; after: string | null }>) {
  if (before === after) return null;
  return (
    <li>
      {label}: <del>{before || '—'}</del> → <b>{after || '—'}</b>
    </li>
  );
}

export default function BaseUpdatesPage() {
  const { updates } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = catalogAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">MERCADERÍA</p>
          <h1 className="ws-page__title">Actualizaciones del catálogo base</h1>
          <p className="ws-page__lead">Wapsell cambió productos que copiaste. Elegí si los actualizás; tu precio y tu costo no cambian.</p>
        </div>
        <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia">
          <ArrowLeft size={16} aria-hidden="true" /> Mercadería
        </Link>
      </div>
      <SectionTabs />
      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}
      {updates === null && <p className="ws-alert" role="alert">No pudimos cargar las actualizaciones.</p>}
      {updates?.length === 0 && <p className="ws-empty">No hay actualizaciones: tus productos copiados están al día.</p>}
      {updates && updates.length > 0 && (
        <section className="ws-card">
          <ul className="ws-base-updates">
            {updates.map((u) => (
              <li key={u.productoId}>
                <div>
                  <b>{u.actual.nombre}</b> <small className="ws-meta">· {u.catalogo}</small>
                  <ul className="ws-base-updates__diff">
                    <Change label="Nombre" before={u.actual.nombre} after={u.nuevo.nombre} />
                    <Change label="Marca" before={u.actual.marca} after={u.nuevo.marca} />
                    <Change label="Código de barras" before={u.actual.codigoBarras} after={u.nuevo.codigoBarras} />
                    {u.packsNuevos.length > 0 && (
                      <li>
                        Packs nuevos: <b>{u.packsNuevos.join(', ')}</b>
                      </li>
                    )}
                  </ul>
                </div>
                {can.editProducts && (
                  <Form method="post" className="ws-form--inline">
                    <input type="hidden" name="productoId" value={u.productoId} />
                    <button className="ws-button ws-button--primary ws-button--auto" name="aplicar" value="true" disabled={busy}>
                      Actualizar
                    </button>
                    <button className="ws-button ws-button--outline ws-button--auto" name="aplicar" value="false" disabled={busy}>
                      Dejar como está
                    </button>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
