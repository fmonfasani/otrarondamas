import { platformRequest } from '~/services/platform.server';
import { type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import {
  PLAN_LABELS,
  SOURCE_LABELS,
  USAGE_PLANS,
  USAGE_WINDOWS,
  dayText,
  numberText,
  parseUsagePlan,
  parseUsageWindow,
  reachText,
  usageQuery,
  type UsageMetrics,
  type UsageTree,
} from '~/utils/platform';

export const meta: MetaFunction = () => [{ title: 'Uso de funciones · Plataforma · Wapsell' }];

/** OR-B4-040, PLAN-PLT-USO-002 — how Businesses use each módulo, función and subfunción. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const search = new URL(request.url).searchParams;
  const dias = parseUsageWindow(search.get('dias'));
  const plan = parseUsagePlan(search.get('plan'));
  const report = await platformRequest<UsageTree>(token, `/usage?${usageQuery({ dias, plan })}`);
  return { report, dias, plan };
}

const chip = (active: boolean) =>
  `rounded-full border px-4 py-2 ${
    active
      ? 'border-[color:var(--text-primary)] bg-[color:var(--text-primary)] text-[color:var(--background-default)]'
      : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'
  }`;

function Bar({ value }: Readonly<{ value: number }>) {
  // The % is already in the text; the bar is only visual.
  return (
    <div className="h-2 w-full rounded-full bg-[color:var(--background-subtle)]" aria-hidden="true" data-uso-bar>
      <div
        className="h-2 rounded-full bg-[color:var(--action-primary)]"
        style={{ width: `${value > 0 ? Math.max(2, value) : 0}%` }}
      />
    </div>
  );
}

function Numbers({ uso }: Readonly<{ uso: UsageMetrics }>) {
  return (
    <span className="whitespace-nowrap tabular-nums text-[color:var(--text-secondary)]">
      <strong className="text-[color:var(--text-primary)]">{uso.porcentaje} %</strong> · {reachText(uso)}
    </span>
  );
}

export default function PlatformUsage() {
  const { report, dias, plan } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/uso`;
  const detail = (nivel: string, clave: string) => `${base}/detalle?${usageQuery({ nivel, clave, dias })}`;
  return (
    <PlatformShell
      title="Uso de funciones"
      subtitle={`Qué parte de Wapsell usa cada negocio, por módulo, función y subfunción, sobre ${numberText(report.negocios)} negocios`}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <nav className="flex flex-wrap gap-2" aria-label="Período">
          {USAGE_WINDOWS.map((d) => (
            <Link
              key={d}
              to={`?${usageQuery({ dias: d, plan })}`}
              aria-current={d === dias ? 'page' : undefined}
              className={chip(d === dias)}
            >
              {d} días
            </Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-2" aria-label="Plan">
          <Link to={`?${usageQuery({ dias })}`} aria-current={plan ? undefined : 'page'} className={chip(!plan)}>
            Todos los planes
          </Link>
          {USAGE_PLANS.map((p) => (
            <Link
              key={p}
              to={`?${usageQuery({ dias, plan: p })}`}
              aria-current={p === plan ? 'page' : undefined}
              className={chip(p === plan)}
            >
              {PLAN_LABELS[p]}
            </Link>
          ))}
        </nav>
        <Link
          to={`${base}/negocios?${usageQuery({ dias })}`}
          className="ml-auto font-semibold text-[color:var(--action-primary-strong)]"
        >
          Ver por negocio →
        </Link>
        <Link
          to={`${base}/flujos?${usageQuery({ dias })}`}
          className="font-semibold text-[color:var(--action-primary-strong)]"
        >
          Ver flujos →
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard
          label="Negocios"
          value={numberText(report.negocios)}
          detail={plan ? `Con plan ${PLAN_LABELS[plan]}` : 'Todos los planes'}
        />
        <MetricCard
          label="Funciones medidas"
          value={`${numberText(report.resumen.funcionesMedibles)} de ${numberText(report.resumen.funciones)}`}
          detail={`${numberText(report.resumen.subfunciones)} subfunciones. Las pantallas de solo consulta se cuentan desde que se activó el registro de visitas.`}
        />
        <MetricCard
          label={`Sin uso en ${dias} días`}
          value={numberText(report.resumen.sinUso.length)}
          detail={
            report.resumen.sinUso
              .slice(0, 4)
              .map((f) => f.nombre)
              .join(', ') || 'Todas tuvieron uso'
          }
        />
      </div>

      <section className="space-y-3" aria-label="Módulos">
        {report.modulos.map((m) => (
          <details
            key={m.clave}
            className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] shadow-sm"
          >
            <summary className="flex cursor-pointer list-none flex-col gap-2 p-5 sm:p-6">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{m.nombre}</span>
                <Numbers uso={m.uso} />
              </span>
              <Bar value={m.uso.porcentaje} />
            </summary>
            <ul className="divide-y divide-[color:var(--border-default)] border-t border-[color:var(--border-default)]">
              {m.funciones.map((f) => (
                <li key={f.clave} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm">
                    <Link
                      to={detail('funcion', f.clave)}
                      className="font-medium text-[color:var(--text-primary)] hover:underline"
                    >
                      {f.nombre}
                    </Link>
                    <Numbers uso={f.uso} />
                  </div>
                  <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                    {numberText(f.uso.eventos)} acciones · {f.uso.diasPromedio} días de uso en promedio ·{' '}
                    {numberText(f.uso.personas)} personas · última vez {dayText(f.uso.ultima)}
                  </p>
                  <ul className="mt-3 space-y-2 border-l-2 border-[color:var(--border-default)] pl-4">
                    {f.subfunciones.map((s) => (
                      <li key={s.clave} className="flex flex-wrap items-baseline justify-between gap-3 text-xs">
                        <Link
                          to={detail('subfuncion', s.clave)}
                          className="text-[color:var(--text-primary)] hover:underline"
                        >
                          {s.nombre}
                          {s.desdePlan ? (
                            <span className="ml-2 text-[color:var(--text-secondary)]">
                              desde {PLAN_LABELS[s.desdePlan]}
                            </span>
                          ) : null}
                        </Link>
                        {s.medible ? (
                          <Numbers uso={s.uso} />
                        ) : (
                          <span className="text-[color:var(--text-secondary)]">
                            Se mide con el registro de visitas
                          </span>
                        )}
                        <span className="sr-only">
                          Fuentes: {s.fuentes.map((x) => SOURCE_LABELS[x]).join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>
      <p className="text-xs text-[color:var(--text-secondary)]">
        Una función baja te dice qué explicar mejor: por ejemplo, si pocos cobran online, conviene
        mostrarles cómo conectar Mercado Pago. El porcentaje es sobre los negocios cuyo plan la
        incluye. Lo configurado (Mercado Pago, CUIT, respuestas rápidas) cuenta aunque no se haya
        tocado en el período.
      </p>
    </PlatformShell>
  );
}
