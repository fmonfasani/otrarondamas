import { platformRequest } from '~/services/platform.server';
import { type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import {
  PLAN_LABELS,
  USAGE_WINDOWS,
  numberText,
  parseUsageWindow,
  shareLevel,
  usageQuery,
  type UsageMatrix,
} from '~/utils/platform';

export const meta: MetaFunction = () => [{ title: 'Uso por negocio · Plataforma · Wapsell' }];

/** PLAN-PLT-USO-002 §7 — Businesses × módulos: what each one uses of what its plan includes. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const dias = parseUsageWindow(new URL(request.url).searchParams.get('dias'));
  const report = await platformRequest<UsageMatrix>(token, `/usage/negocios?${usageQuery({ dias })}`);
  return { report, dias };
}

const HEAT = [
  'bg-[color:var(--background-default)] text-[color:var(--text-secondary)]',
  'bg-[color:var(--status-warning-bg)] text-[color:var(--text-primary)]',
  'bg-[color:var(--status-success-bg)] text-[color:var(--text-primary)]',
  'bg-[color:var(--status-success-bg)] font-semibold text-[color:var(--text-primary)]',
  'bg-[color:var(--status-success-fg)] font-semibold text-[color:var(--background-default)]',
];

export default function PlatformUsageMatrix() {
  const { report, dias } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin`;
  return (
    <PlatformShell
      title="Uso por negocio"
      subtitle={`Funciones usadas de las que su plan incluye, por módulo, en los últimos ${dias} días`}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link to={`${base}/uso?${usageQuery({ dias })}`} className="font-semibold text-[color:var(--action-primary-strong)]">
          ← Uso de funciones
        </Link>
        <nav className="ml-auto flex flex-wrap gap-2" aria-label="Período">
          {USAGE_WINDOWS.map((d) => (
            <Link
              key={d}
              to={`?${usageQuery({ dias: d })}`}
              aria-current={d === dias ? 'page' : undefined}
              className={`rounded-full border px-4 py-2 ${
                d === dias
                  ? 'border-[color:var(--text-primary)] bg-[color:var(--text-primary)] text-[color:var(--background-default)]'
                  : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'
              }`}
            >
              {d} días
            </Link>
          ))}
        </nav>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] shadow-sm">
        <table className="min-w-full text-sm">
          <caption className="sr-only">
            Cada celda dice cuántas funciones del módulo usó el negocio, de las que su plan incluye
          </caption>
          <thead>
            <tr className="border-b border-[color:var(--border-default)] text-left text-xs text-[color:var(--text-secondary)]">
              <th scope="col" className="sticky left-0 bg-[color:var(--surface-card)] px-4 py-3">
                Negocio
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Amplitud
              </th>
              {report.modulos.map((m) => (
                <th key={m.clave} scope="col" className="px-3 py-3 text-center">
                  {m.nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.negocios.map((n) => (
              <tr key={n.id} className="border-b border-[color:var(--border-default)] last:border-0">
                <th scope="row" className="sticky left-0 bg-[color:var(--surface-card)] px-4 py-3 text-left font-medium">
                  <Link to={`${base}/negocios/${n.id}`} className="hover:underline">
                    {n.nombre}
                  </Link>
                  <span className="block text-xs font-normal text-[color:var(--text-secondary)]">
                    Plan {PLAN_LABELS[n.plan]}
                  </span>
                </th>
                <td className="px-3 py-3 text-right tabular-nums">
                  <strong>{n.amplitud} %</strong>
                  <span className="block text-xs text-[color:var(--text-secondary)]">
                    {numberText(n.funcionesUsadas)} de {numberText(n.funcionesDisponibles)}
                  </span>
                </td>
                {report.modulos.map((m) => {
                  const cell = n.modulos[m.clave];
                  if (!cell?.funcionesDisponibles)
                    return (
                      <td key={m.clave} className="px-3 py-3 text-center text-xs text-[color:var(--text-secondary)]">
                        —
                      </td>
                    );
                  return (
                    <td key={m.clave} className="px-1 py-1">
                      <span
                        className={`block rounded-lg px-2 py-2 text-center tabular-nums ${
                          HEAT[shareLevel(cell.funcionesUsadas, cell.funcionesDisponibles)]
                        }`}
                        title={`${numberText(cell.eventos)} acciones`}
                      >
                        {cell.funcionesUsadas}/{cell.funcionesDisponibles}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[color:var(--text-secondary)]">
        Amplitud: qué parte de las funciones que su plan incluye usó en el período. Un guion es un
        módulo que no se puede medir todavía o que su plan no incluye.
      </p>
    </PlatformShell>
  );
}
