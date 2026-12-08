import { platformRequest } from '~/services/platform.server';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, Tag } from '~/components/platform/DevParts';
import { cicloEstadoOf, proyectoCode, proyectoEstadoOf } from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Roadmap · Gestión de Desarrollo · Wapsell' }];

interface RoadmapProject {
  id: string;
  numero: number;
  nombre: string;
  tipo: string;
  estado: string;
  avance: number;
  inicio: string | null;
  fechaObjetivo: string | null;
  finReal: string | null;
  programa: string | null;
  alcanceEnCiclo?: string;
}
interface Roadmap {
  ciclos: Array<{
    id: string;
    numero: number;
    nombre: string;
    estado: string;
    inicio: string | null;
    cierrePrevisto: string | null;
    cierreReal: string | null;
    proyectos: RoadmapProject[];
  }>;
  sinCiclo: RoadmapProject[];
}

/** GESTION-DESARROLLO-SPEC v0.1 §10 — the roadmap by cycle, from the stored cycles and projects. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await platformRequest<Roadmap>(token, '/desarrollo/roadmap'));
}

const d = (value: string | null) => (value ? value.slice(0, 10) : '…');

function ProjectRow({ p }: Readonly<{ p: RoadmapProject }>) {
  const { lang = 'es' } = useParams();
  return (
    <li className="grid gap-2 rounded-xl bg-[color:var(--background-default)] p-3 text-sm md:grid-cols-[2fr_1fr_1fr] md:items-center">
      <div>
        <Link to={`/${lang}/platform-admin/desarrollo/proyectos/${p.id}`} className="font-semibold hover:underline">{p.nombre}</Link>
        <p className="text-xs text-[color:var(--text-secondary)]">
          {proyectoCode(p.numero)} · {p.programa ?? 'sin programa'} · {p.tipo === 'TRANSVERSAL' ? 'Transversal' : 'Horizontal'}
        </p>
        {p.alcanceEnCiclo && <p className="mt-1 text-xs">{p.alcanceEnCiclo}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <EstadoPill estado={p.estado} of={proyectoEstadoOf} />
        <Tag>{d(p.inicio)} → {d(p.finReal ?? p.fechaObjetivo)}</Tag>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[color:var(--background-subtle)]" role="progressbar" aria-valuenow={p.avance} aria-valuemin={0} aria-valuemax={100} aria-label={`Avance de ${p.nombre}`}>
        <div className="h-full bg-[color:var(--action-primary)]" style={{ width: `${p.avance}%` }} />
      </div>
    </li>
  );
}

export default function RoadmapPage() {
  const { ciclos, sinCiclo } = useLoaderData<typeof loader>();
  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Roadmap: ciclos y los proyectos que ejecuta cada uno">
      <DevNav />
      {ciclos.length === 0 && sinCiclo.length === 0 && (
        <p className="text-sm text-[color:var(--text-secondary)]">Todavía no hay ciclos ni proyectos. Empezá por Evolución → Nuevo ciclo.</p>
      )}
      {ciclos.map((c) => (
        <Card key={c.id} title={`Ciclo ${c.numero} · ${c.nombre}`}>
          <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-[color:var(--text-secondary)]">
            <EstadoPill estado={c.estado} of={cicloEstadoOf} />
            {d(c.inicio)} → {d(c.cierreReal ?? c.cierrePrevisto)} · {c.proyectos.length} proyectos
          </p>
          <ul className="grid gap-2">{c.proyectos.map((p) => <ProjectRow key={p.id} p={p} />)}</ul>
        </Card>
      ))}
      {sinCiclo.length > 0 && (
        <Card title="Sin ciclo asignado">
          <ul className="grid gap-2">{sinCiclo.map((p) => <ProjectRow key={p.id} p={p} />)}</ul>
        </Card>
      )}
    </PlatformShell>
  );
}
