import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { SectionTabs } from '~/components/panel/PageParts';
import { catalogAbilities } from '~/utils/catalog';
import { proposalPayload, proposalStatus, proposalSummary, type BaseProposal } from '~/utils/base-proposals';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Propuestas al catálogo base · Mercadería · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * F1e E5 (Owner 2026-12-11) — a business proposes one of its products for Wapsell's base catalogs
 * (name, brand, barcode and packs; never its price or cost) and follows what Wapsell decided.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const proposals = await settle(apiRequest<BaseProposal[]>(token, '/catalogo/base-propuestas'));
  return data({
    proposals,
    productId: url.searchParams.get('p') ?? '',
    productName: url.searchParams.get('n')?.slice(0, 120) ?? '',
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const parsed = proposalPayload(await request.formData());
  if (!parsed.ok) return data<ActionData>({ ok: false, message: parsed.message }, { status: 400 });
  try {
    await apiRequest(token, '/catalogo/base-propuestas', { method: 'POST', body: JSON.stringify(parsed.body) });
    return data<ActionData>({ ok: true, message: 'Listo: Wapsell va a revisar tu propuesta.' });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function BaseProposalsPage() {
  const { proposals, productId, productName } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = catalogAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';

  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Propuestas al catálogo base</h1>
          <p className="ws-page__subtitle">
            Si vendés un producto que no está en los catálogos de Wapsell, proponelo. Viaja solo el producto (nombre, marca, código y packs), nunca tu precio ni tu costo.
          </p>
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

      {productId && can.editProducts && !result?.ok && (
        <section className="ws-card" aria-labelledby="new-proposal">
          <h2 id="new-proposal" className="ws-card__title">Proponer {productName ? `«${productName}»` : 'este producto'}</h2>
          <Form method="post" className="ws-form">
            <input type="hidden" name="productoId" value={productId} />
            <label className="ws-field">
              <span>Comentario para Wapsell (opcional)</span>
              <textarea name="comentario" maxLength={500} rows={3} placeholder="Ej.: lo piden mucho en kioscos de la zona" />
            </label>
            <button className="ws-button ws-button--auto" type="submit" disabled={busy}>Enviar propuesta</button>
          </Form>
        </section>
      )}

      <section className="ws-card" aria-labelledby="my-proposals">
        <h2 id="my-proposals" className="ws-card__title">Tus propuestas</h2>
        {proposals === null ? (
          <p className="ws-alert" role="alert">No pudimos cargar tus propuestas.</p>
        ) : proposals.length === 0 ? (
          <p className="ws-empty">Todavía no propusiste productos. Abrí uno en Mercadería y tocá «Proponer al catálogo base».</p>
        ) : (
          <ul className="ws-list">
            {proposals.map((p) => {
              const status = proposalStatus(p.estado);
              return (
                <li key={p.id} className="ws-list__row">
                  <div className="ws-list__main">
                    <b>{proposalSummary(p.datos)}</b>
                    {p.motivo && <span>Motivo: {p.motivo}</span>}
                  </div>
                  <span className={`ws-pill ws-pill--${status.tone}`}>{status.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
