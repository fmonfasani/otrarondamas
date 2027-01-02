import { platformRequest } from '~/services/platform.server';
import { type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { USAGE_WINDOWS, numberText, parseUsageWindow, usageQuery, type UsageFlows } from '~/utils/platform';

export const meta: MetaFunction = () => [{ title: 'Flujos · Uso de funciones · Plataforma · Wapsell' }];

/** PLAN-PLT-USO-002 §7 — how far the Businesses' sales, orders, cash, purchases and creators' codes go. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const dias = parseUsageWindow(new URL(request.url).searchParams.get('dias'));
  const report = await platformRequest<UsageFlows>(token, `/usage/flujos?${usageQuery({ dias })}`);
  return { report, dias };
}

export default function PlatformUsageFlows() {
  const { report, dias } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/uso`;
  return (
    <PlatformShell
      title="Flujos"
      subtitle={`Hasta dónde llegan las ventas, pedidos, cajas, compras y códigos de creadores que empezaron en los últimos ${dias} días`}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link to={`${base}?${usageQuery({ dias })}`} className="font-semibold text-[color:var(--action-primary-strong)]">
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
      <div className="grid gap-4 lg:grid-cols-2">
        {report.flujos.map((f) => (
          <section
            key={f.clave}
            className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-semibold">{f.nombre}</h2>
              <span className="text-sm tabular-nums text-[color:var(--text-secondary)]">
                {numberText(f.casos)} casos · {numberText(f.negocios)} {f.negocios === 1 ? 'negocio' : 'negocios'}
              </span>
            </div>
            <ol className="mt-4 space-y-3 text-sm">
              {f.pasos.map((p) => (
                <li key={p.nombre} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3">
                  <span className="text-[color:var(--text-secondary)]">{p.nombre}</span>
                  <div className="h-2 rounded-full bg-[color:var(--background-subtle)]" aria-hidden="true">
                    <div
                      className="h-2 rounded-full bg-[color:var(--action-primary)]"
                      style={{ width: `${p.porcentaje > 0 ? Math.max(2, p.porcentaje) : 0}%` }}
                    />
                  </div>
                  <span className="text-right tabular-nums">
                    <strong>{p.porcentaje} %</strong> · {numberText(p.casos)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <p className="text-xs text-[color:var(--text-secondary)]">
        Sale de los registros de procesos de cada negocio, solo en lectura: cantidades, sin montos ni
        nombres. Cada caso cuenta una vez por paso.
      </p>
    </PlatformShell>
  );
}
