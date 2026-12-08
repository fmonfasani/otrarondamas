import { platformRequest } from '~/services/platform.server';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { DevNav, EstadoPill, field, primaryButton } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import { PROCESO_MADUREZ, procesoMadurezOf, type DevProcesoRow } from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Procesos · Gestión de Desarrollo · Wapsell' }];

/** GESTION-DESARROLLO-SPEC v0.1 §7 — the inventory of business processes. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data({ procesos: await platformRequest<DevProcesoRow[]>(token, '/desarrollo/procesos') });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  try {
    const proceso = await apiRequest<{ id: string }>(token, '/platform-admin/desarrollo/procesos', {
      method: 'POST',
      body: JSON.stringify({
        codigo: text('codigo').toUpperCase(),
        nombre: text('nombre'),
        dominio: text('dominio') || undefined,
        objetivo: text('objetivo') || undefined,
      }),
    });
    return redirect(`/${params.lang ?? 'es'}/platform-admin/desarrollo/procesos/${proceso.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

function versionLabel(v: DevProcesoRow['ultimaVersion']) {
  if (!v) return 'Sin modelo';
  const tipo = v.tipo === 'ASIS' ? 'AS-IS' : 'TO-BE';
  return `v${v.version} ${tipo} · ${formatDateTime(v.createdAt)}`;
}

export default function Procesos() {
  const { procesos } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const byMadurez = PROCESO_MADUREZ.map((m) => ({ ...m, n: procesos.filter((p) => p.madurez === m.value).length }));

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Procesos: el inventario de procesos de negocio y sus modelos BPMN 2.0">
      <DevNav />
      <p className="flex flex-wrap gap-2 text-sm">
        {byMadurez.map((m) => (
          <span key={m.value} className="flex items-center gap-1"><EstadoPill estado={m.value} of={procesoMadurezOf} /> {m.n}</span>
        ))}
      </p>
      <div className="overflow-x-auto rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-[color:var(--border-default)] text-xs uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">
            <tr>
              <th className="p-3">Proceso</th>
              <th className="p-3">Dominio</th>
              <th className="p-3">Madurez</th>
              <th className="p-3">Último BPMN</th>
              <th className="p-3">Componentes</th>
              <th className="p-3">Proyectos</th>
            </tr>
          </thead>
          <tbody>
            {procesos.map((p) => (
              <tr key={p.id} className="border-b border-[color:var(--border-default)] last:border-0">
                <td className="p-3">
                  <Link to={`/${lang}/platform-admin/desarrollo/procesos/${p.id}`} className="font-semibold hover:underline">{p.nombre}</Link>
                  <p className="text-xs text-[color:var(--text-secondary)]">{p.codigo}</p>
                </td>
                <td className="p-3">{p.dominio || '—'}</td>
                <td className="p-3"><EstadoPill estado={p.madurez} of={procesoMadurezOf} /></td>
                <td className="p-3">{versionLabel(p.ultimaVersion)}</td>
                <td className="p-3">{p.componentes}</td>
                <td className="p-3">{p.proyectos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <summary className="cursor-pointer font-semibold">Nuevo proceso</summary>
        <Form method="post" className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm">Código<input name="codigo" required pattern="[A-Za-z0-9-]{2,20}" placeholder="PR-11" className={field} /></label>
          <label className="grid gap-1 text-sm">Dominio<input name="dominio" maxLength={120} className={field} /></label>
          <label className="grid gap-1 text-sm md:col-span-2">Nombre<input name="nombre" required minLength={3} maxLength={160} className={field} /></label>
          <label className="grid gap-1 text-sm md:col-span-2">Objetivo<textarea name="objetivo" rows={2} maxLength={2000} className={field} /></label>
          {result?.message && <p role="alert" className="text-sm font-medium md:col-span-2">{result.message}</p>}
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear proceso</button></div>
        </Form>
      </details>
    </PlatformShell>
  );
}
