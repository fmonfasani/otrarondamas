import { platformRequest } from '~/services/platform.server';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, TonePill } from '~/components/platform/DevParts';
import {
  PROYECTO_ESTADOS,
  criticidadTone,
  elementoPath,
  proyectoCode,
  riesgoCode,
  type DevRiesgoRow,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Dashboard · Gestión de Desarrollo · Wapsell' }];

interface Tablero {
  cicloActivo: { id: string; numero: number; nombre: string; inicio: string | null; cierrePrevisto: string | null; proyectos: number } | null;
  programasActivos: number;
  proyectosPorEstado: Record<string, number>;
  tickets: { abiertos: number; vencidos: number; porOrigen: Record<string, number>; porNaturaleza: Record<string, number> };
  riesgosTop: DevRiesgoRow[];
  bloqueosAbiertos: number;
  decisionesPropuestas: number;
  dependenciasBloqueantes: number;
  hitosProximos: Array<{ id: string; nombre: string; fechaPrevista: string | null; vencido: boolean; proyecto: { id: string; numero: number; nombre: string } }>;
}

/** GESTION-DESARROLLO-SPEC v0.1 §13 — the development dashboard; every number is counted from stored rows. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await platformRequest<Tablero>(token, '/desarrollo/tablero'));
}

const day = (value: string | null) => (value ? value.slice(0, 10) : '…');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ACTIVE = ['EN_EJECUCION', 'EN_VALIDACION', 'EN_LIBERACION'];

export default function TableroDesarrollo() {
  const t = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const count = (keys: string[]) => keys.reduce((n, k) => n + (t.proyectosPorEstado[k] ?? 0), 0);
  const total = Object.values(t.proyectosPorEstado).reduce((n, v) => n + v, 0);

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Dashboard: el estado de la evolución de Wapsell, con datos reales">
      <DevNav />
      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--text-secondary)]">Ciclo activo</p>
        {t.cicloActivo ? (
          <p className="mt-2 text-lg font-semibold">
            Ciclo {t.cicloActivo.numero} · {t.cicloActivo.nombre}
            <span className="ml-2 text-sm font-normal text-[color:var(--text-secondary)]">
              {day(t.cicloActivo.inicio)} → {day(t.cicloActivo.cierrePrevisto)} · {plural(t.cicloActivo.proyectos, 'proyecto', 'proyectos')} · {plural(t.programasActivos, 'programa activo', 'programas activos')}
            </span>
          </p>
        ) : (
          <p className="mt-2 text-sm">
            No hay un ciclo activo. <Link className="underline" to={`/${lang}/platform-admin/desarrollo/evolucion`}>Crealo en Evolución</Link>.
          </p>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Proyectos en curso" value={String(count(ACTIVE))} detail={`${plural(t.proyectosPorEstado.FINALIZADO ?? 0, 'finalizado', 'finalizados')} · ${total} en total`} />
        <MetricCard label="Tickets abiertos" value={String(t.tickets.abiertos)} detail={plural(t.tickets.vencidos, 'vencido', 'vencidos')} />
        <MetricCard label="Bloqueos abiertos" value={String(t.bloqueosAbiertos)} detail={plural(t.dependenciasBloqueantes, 'dependencia que bloquea', 'dependencias que bloquean')} />
        <MetricCard label="Decisiones pendientes" value={String(t.decisionesPropuestas)} detail="Propuestas sin decidir" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Proyectos por estado">
          {total === 0 ? (
            <p className="text-sm text-[color:var(--text-secondary)]">Sin proyectos todavía.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {PROYECTO_ESTADOS.filter((e) => t.proyectosPorEstado[e.value]).map((e) => (
                <li key={e.value} className="grid grid-cols-[10rem_1fr_2rem] items-center gap-3">
                  <span>{e.label}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-[color:var(--background-subtle)]">
                    <span className="block h-full bg-[color:var(--action-primary)]" style={{ width: `${((t.proyectosPorEstado[e.value] ?? 0) / total) * 100}%` }} />
                  </span>
                  <span className="text-right font-semibold">{t.proyectosPorEstado[e.value]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Tickets abiertos">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt className="text-[color:var(--text-secondary)]">Internos</dt><dd className="font-semibold">{t.tickets.porOrigen.INTERNO ?? 0}</dd>
            <dt className="text-[color:var(--text-secondary)]">De clientes</dt><dd className="font-semibold">{t.tickets.porOrigen.CLIENTE ?? 0}</dd>
            <dt className="text-[color:var(--text-secondary)]">Correctivos</dt><dd className="font-semibold">{t.tickets.porNaturaleza.CORRECTIVO ?? 0}</dd>
            <dt className="text-[color:var(--text-secondary)]">Evolutivos</dt><dd className="font-semibold">{t.tickets.porNaturaleza.EVOLUTIVO ?? 0}</dd>
          </dl>
        </Card>

        <Card title="Riesgos más críticos">
          {t.riesgosTop.length === 0 ? (
            <p className="text-sm text-[color:var(--text-secondary)]">Sin riesgos ni bloqueos abiertos.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {t.riesgosTop.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <TonePill tone={criticidadTone(r.criticidad)}>{r.criticidad}</TonePill>
                  <b>{riesgoCode(r.numero, r.tipo)}</b> {r.descripcion}
                  <Link className="text-[color:var(--text-secondary)] underline" to={elementoPath(lang, r.tipoEntidad, r.entidadId)}>{r.elemento}</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Hitos de las próximas 2 semanas">
          {t.hitosProximos.length === 0 ? (
            <p className="text-sm text-[color:var(--text-secondary)]">No hay hitos pendientes con fecha cercana.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {t.hitosProximos.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-2">
                  <TonePill tone={h.vencido ? 'danger' : 'info'}>{day(h.fechaPrevista)}</TonePill>
                  <b>{h.nombre}</b>
                  <Link className="text-[color:var(--text-secondary)] underline" to={`/${lang}/platform-admin/desarrollo/proyectos/${h.proyecto.id}`}>
                    {proyectoCode(h.proyecto.numero)} · {h.proyecto.nombre}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </PlatformShell>
  );
}
