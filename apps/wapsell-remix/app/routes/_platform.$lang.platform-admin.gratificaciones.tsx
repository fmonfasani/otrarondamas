import { platformRequest } from '~/services/platform.server';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { GRATIFICACION_ESTADOS, numberText, type Gratificacion } from '~/utils/platform';
import { planName } from '~/utils/planes';
import { formatMoney } from '~/utils/format';

export const meta: MetaFunction = () => [{ title: 'Gratificaciones · Plataforma · Wapsell' }];

export type GratificacionesList = {
  meses: number;
  items: Array<
    Omit<Gratificacion, 'estado'> & {
      estado: Gratificacion['estado'];
      negocio: { id: string; nombre: string; slug: string; plan: string };
      montoAPagar: number | null;
    }
  >;
};

/**
 * OR-B4-076 — the gratificaciones Wapsell gives on the plan. The ended ones come first: nothing
 * changes for those Businesses until Wapsell renews or changes them from the Business's page.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const list = await platformRequest<GratificacionesList>(token, '/gratificaciones');
  return data({ list });
}

const CHIP: Record<Gratificacion['estado'], string> = {
  VIGENTE: 'text-[color:var(--status-success-strong)]',
  POR_VENCER: 'text-[color:var(--status-warning-strong)]',
  VENCIDA: 'text-[color:var(--status-danger-strong)]',
};

export default function PlatformGratificaciones() {
  const { list } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const ended = list.items.filter((g) => g.estado === 'VENCIDA').length;
  return (
    <PlatformShell
      title="Gratificaciones"
      subtitle={`${numberText(list.items.length)} en curso${ended ? ` · ${numberText(ended)} vencidas sin renovar` : ''} · se dan por ${list.meses} meses`}
    >
      <p className="text-sm text-[color:var(--text-secondary)]">
        Cuando una vence no se pausa nada: te avisamos por email y acá. Renovala o cambiala desde la página del negocio.
      </p>
      <section className="overflow-hidden rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] shadow-sm">
        {list.items.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-[color:var(--text-secondary)]">No hay gratificaciones.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-[color:var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3 font-medium">Negocio</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Gratificación</th>
                <th className="px-4 py-3 font-medium">Hasta</th>
                <th className="px-4 py-3 font-medium">Paga por mes</th>
                <th className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((g) => (
                <tr key={g.negocio.id} className="border-t border-[color:var(--border-default)]">
                  <td className="px-4 py-3">
                    <Link to={`/${lang}/platform-admin/negocios/${g.negocio.id}`} className="underline">
                      {g.negocio.nombre}
                    </Link>
                    {g.motivo ? <span className="block text-xs text-[color:var(--text-secondary)]">{g.motivo}</span> : null}
                  </td>
                  <td className="px-4 py-3">{planName(g.negocio.plan)}</td>
                  <td className="px-4 py-3 tabular-nums">{g.porcentaje} %</td>
                  <td className="px-4 py-3">{new Date(g.hasta).toLocaleDateString('es-AR')}</td>
                  <td className="px-4 py-3 tabular-nums">{g.montoAPagar == null ? 'A consultar' : formatMoney(g.montoAPagar)}</td>
                  <td className={`px-4 py-3 ${CHIP[g.estado]}`}>{GRATIFICACION_ESTADOS[g.estado]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </PlatformShell>
  );
}
