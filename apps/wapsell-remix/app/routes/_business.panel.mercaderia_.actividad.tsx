import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData, useSearchParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { loadAuditPage } from '~/services/audit.server';
import { auditQuery } from '~/utils/audit';
import { SectionTabs } from '~/components/panel/PageParts';
import { AuditEntries, AuditPager } from '~/components/panel/AuditEntries';

export const meta: MetaFunction = () => [{ title: 'Actividad · Mercadería · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * F2c (Mercadería ERP, Owner 2026-12-11) — what happened to the merchandise: products, prices,
 * categories and packs, read from the audit trail (topic «Productos y precios»). Same rules as
 * Auditoría: the Owner sees the whole team; everyone else, what they did.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadAuditPage(token, new URL(request.url).searchParams, { extra: { tema: 'precios' }, forbidden: 'Tu rol no tiene permiso para ver la actividad.' }));
}

export default function MercaderiaActividad() {
  const { list, error } = useLoaderData<typeof loader>();
  const [search] = useSearchParams();
  const pageHref = (page: number) => `?${auditQuery(search, { page: String(page) })}`;
  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">MERCADERÍA</p>
          <h1 className="ws-page__title">Actividad</h1>
          <p className="ws-page__lead">
            {list?.todo
              ? 'Qué cambió en la mercadería y quién lo hizo: productos, precios, categorías y packs.'
              : 'Lo que cambiaste vos en la mercadería. El Owner ve los cambios de todo el equipo.'}
          </p>
        </div>
      </div>
      <SectionTabs />

      {error && (
        <p className="ws-alert" role="alert">
          {error}
        </p>
      )}
      {list?.items.length === 0 && (
        <div className="ws-empty">
          <b>Todavía no hay cambios.</b> Acá aparecen los productos nuevos, los cambios de precio, las categorías y los packs.
        </div>
      )}
      {list && list.items.length > 0 && <AuditEntries list={list} noun={['cambio', 'cambios']} />}
      {list && <AuditPager list={list} href={pageHref} />}
    </div>
  );
}
