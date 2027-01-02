import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import { searchQuery } from '~/utils/list-search';
import { STOCK_ACTIVITY_SEARCH } from '~/utils/list-views';
import { ActivityList, type ActivityResults } from '~/components/panel/ActivityList';

export const meta: MetaFunction = () => [{ title: 'Actividad · Inventario · Wapsell' }];
export const handle = { pageHeader: true };

/** SSD-PINV-001 INV-V06 (D-PINV-05 B) — what happened to the stock and who did it. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const query = searchQuery(new URL(request.url).searchParams, STOCK_ACTIVITY_SEARCH);
  const list = await settle(
    apiRequest<ActivityResults>(token, `/auditoria/inventario?${query}`, { headers: screenVisit('/inventario/actividad') }),
  );
  return data({ list });
}

export default function InventarioActividad() {
  const { list } = useLoaderData<typeof loader>();
  return (
    <ActivityList
      list={list}
      section="Inventario"
      topic="stock"
      definition={STOCK_ACTIVITY_SEARCH}
      lead="Qué pasó con el stock y quién lo hizo: ajustes, carga inicial, conteos, inventarios, QR y etiquetas."
      ownLead="Lo que hiciste vos con el stock."
      empty={
        <>
          <b>Todavía no hay movimientos de stock.</b> Acá aparecen los ajustes, la carga inicial, los conteos, los inventarios por escaneo, los QR y las etiquetas.
        </>
      }
    />
  );
}
