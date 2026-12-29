import { platformRequest } from '~/services/platform.server';
import { type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import {
  PLAN_LABELS,
  dayText,
  monthLabel,
  numberText,
  parseUsageNode,
  parseUsageWindow,
  reachText,
  usageQuery,
  type UsageDetail,
} from '~/utils/platform';

export const meta: MetaFunction = () => [{ title: 'Detalle de uso · Plataforma · Wapsell' }];

const LEVEL_NAMES = { modulo: 'Módulo', funcion: 'Función', subfuncion: 'Subfunción' } as const;

/** PLAN-PLT-USO-002 §7 — one node: who uses it, who has it and does not, its parts and trend. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const search = new URL(request.url).searchParams;
  const node = parseUsageNode(search);
  if (!node) throw new Response('No existe esa función', { status: 404 });
  const dias = parseUsageWindow(search.get('dias'));
  const report = await platformRequest<UsageDetail>(
    token,
    `/usage/detalle?${usageQuery({ nivel: node.nivel, clave: node.clave, dias })}`,
  );
  return { report, dias };
}

export default function PlatformUsageDetail() {
  const { report, dias } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin`;
  const users = report.negocios.filter((n) => n.usa);
  const idle = report.negocios.filter((n) => !n.usa && n.disponible);
  const peak = Math.max(1, ...report.tendencia.map((t) => t.negocios));
  return (
    <PlatformShell title={report.nombre} subtitle={`${LEVEL_NAMES[report.nivel]} · últimos ${dias} días`}>
      <Link to={`${base}/uso?${usageQuery({ dias })}`} className="text-sm font-semibold text-[color:var(--action-primary-strong)]">
        ← Uso de funciones
      </Link>
      <div className="grid gap-4 sm:grid-cols-4">
        <MetricCard label="La usan" value={`${report.uso.porcentaje} %`} detail={reachText(report.uso)} />
        <MetricCard label="Acciones" value={numberText(report.uso.eventos)} detail={`Última vez ${dayText(report.uso.ultima)}`} />
        <MetricCard label="Días de uso en promedio" value={String(report.uso.diasPromedio)} detail={`De ${dias} días`} />
        <MetricCard label="Personas" value={numberText(report.uso.personas)} detail="Del equipo de los negocios" />
      </div>

      {report.hijos.length > 0 ? (
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6">
          <h2 className="font-semibold">Partes</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {report.hijos.map((h) => (
              <li key={h.clave} className="flex flex-wrap items-baseline justify-between gap-3">
                <Link
                  to={`?${usageQuery({ nivel: h.nivel, clave: h.clave, dias })}`}
                  className="text-[color:var(--text-primary)] hover:underline"
                >
                  {h.nombre}
                </Link>
                <span className="tabular-nums text-[color:var(--text-secondary)]">
                  <strong className="text-[color:var(--text-primary)]">{h.uso.porcentaje} %</strong> · {reachText(h.uso)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold">Negocios que la usaron, mes a mes</h2>
        <ol className="mt-4 space-y-2 text-sm">
          {report.tendencia.map((t) => (
            <li key={t.mes} className="grid grid-cols-[7rem_1fr_6rem] items-center gap-3">
              <span className="text-[color:var(--text-secondary)]">{monthLabel(t.mes)}</span>
              <div className="h-2 rounded-full bg-[color:var(--background-subtle)]" aria-hidden="true">
                <div
                  className="h-2 rounded-full bg-[color:var(--action-primary)]"
                  style={{ width: `${(t.negocios / peak) * 100}%` }}
                />
              </div>
              <span className="text-right tabular-nums">
                {numberText(t.negocios)} {t.negocios === 1 ? 'negocio' : 'negocios'}
              </span>
            </li>
          ))}
        </ol>
        {report.tendenciaParcial ? (
          <p className="mt-3 text-xs text-[color:var(--text-secondary)]">
            Lo configurado (Mercado Pago, CUIT, respuestas rápidas) cuenta desde que se guarda la
            foto diaria de uso; antes, la tendencia muestra solo lo que tiene fecha.
          </p>
        ) : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6">
          <h2 className="font-semibold">La usan ({numberText(users.length)})</h2>
          <ul className="mt-4 divide-y divide-[color:var(--border-default)] text-sm">
            {users.map((n) => (
              <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <Link to={`${base}/negocios/${n.id}`} className="font-medium hover:underline">
                  {n.nombre}
                </Link>
                <span className="text-xs tabular-nums text-[color:var(--text-secondary)]">
                  {numberText(n.eventos)} acciones · {n.dias} días · {numberText(n.personas)} personas ·{' '}
                  {dayText(n.ultima)}
                </span>
              </li>
            ))}
            {users.length === 0 ? <li className="py-3 text-[color:var(--text-secondary)]">Nadie en este período.</li> : null}
          </ul>
        </section>
        <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm sm:p-6">
          <h2 className="font-semibold">La tienen y no la usan ({numberText(idle.length)})</h2>
          <ul className="mt-4 divide-y divide-[color:var(--border-default)] text-sm">
            {idle.map((n) => (
              <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <Link to={`${base}/negocios/${n.id}`} className="font-medium hover:underline">
                  {n.nombre}
                </Link>
                <span className="text-xs text-[color:var(--text-secondary)]">Plan {PLAN_LABELS[n.plan]}</span>
              </li>
            ))}
            {idle.length === 0 ? <li className="py-3 text-[color:var(--text-secondary)]">Todos los que la tienen la usan.</li> : null}
          </ul>
        </section>
      </div>
    </PlatformShell>
  );
}
