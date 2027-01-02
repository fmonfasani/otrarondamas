import type { ReactNode } from 'react';
import { Form, NavLink, useParams } from 'react-router';

const SECTIONS: Array<[string, string]> = [
  ['', 'Resumen'],
  ['/salud', 'Salud'],
  ['/rendimiento', 'Rendimiento'],
  ['/actividad', 'Actividad'],
  ['/uso', 'Uso de funciones'],
  ['/negocios', 'Negocios'],
  ['/ingresos', 'Ingresos'],
  ['/gratificaciones', 'Gratificaciones'],
  ['/reportes', 'Reportes'],
  ['/correo', 'Correo'],
  ['/desarrollo', 'Gestión de Desarrollo'],
  ['/auditoria', 'Auditoría'],
  ['/diseno', 'Diseño'],
  ['/catalogos-base', 'Catálogos base'],
  ['/catalogos-base-propuestas', 'Propuestas'],
];

/** Frame of Wapsell platform administration (OR-B4-020, OR-B4-038). */
export function PlatformShell({
  title,
  subtitle,
  children,
}: Readonly<{ title: string; subtitle?: string; children: ReactNode }>) {
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin`;
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex whitespace-nowrap rounded-xl px-4 py-3 ${isActive ? 'bg-[color:var(--status-danger-bg)] font-semibold text-[color:var(--status-danger-strong)]' : 'text-[color:var(--text-secondary)] hover:bg-[color:var(--background-default)]'}`;
  return (
    <main className="min-h-screen bg-[color:var(--background-default)] text-[color:var(--text-primary)]">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 lg:flex lg:flex-col">
          <a href={base} className="text-2xl font-bold tracking-tight">
            wapsell<span className="text-[color:var(--action-primary-strong)]">.</span>
          </a>
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--text-secondary)]">
            Plataforma
          </p>
          <nav className="mt-10 space-y-2 text-sm" aria-label="Plataforma">
            {SECTIONS.map(([path, name]) => (
              <NavLink key={path} to={`${base}${path}`} end={path === ''} className={link}>
                {name}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto rounded-xl bg-[color:var(--background-default)] p-4">
            <p className="text-xs font-semibold text-[color:var(--text-secondary)]">Todo queda registrado</p>
            <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
              Totales por negocio, sin datos de sus clientes; de un chat, solo lo que alguien
              reportó. Abrir, crear o suspender un negocio queda en Auditoría; cada cambio de un
              ticket, en su historial.
            </p>
          </div>
        </aside>
        <section className="min-w-0 flex-1">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-5 py-4 sm:px-8">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--text-secondary)]">
                Wapsell · Plataforma
              </p>
              <h1 className="mt-1 text-lg font-semibold">{title}</h1>
              {subtitle ? <p className="text-sm text-[color:var(--text-secondary)]">{subtitle}</p> : null}
            </div>
            <nav
              className="order-last -mx-1 flex w-full gap-1 overflow-x-auto text-sm lg:hidden"
              aria-label="Plataforma"
            >
              {SECTIONS.map(([path, name]) => (
                <NavLink key={path} to={`${base}${path}`} end={path === ''} className={link}>
                  {name}
                </NavLink>
              ))}
            </nav>
            <Form method="post" action="/logout" className="hidden sm:block">
              <button
                type="submit"
                className="rounded-full border border-[color:var(--border-default)] px-4 py-2 text-xs font-medium text-[color:var(--text-secondary)]"
              >
                Cerrar sesión
              </button>
            </Form>
          </header>
          <div className="mx-auto max-w-7xl space-y-8 p-5 sm:p-8">{children}</div>
        </section>
      </div>
    </main>
  );
}

export function MetricCard({
  label,
  value,
  detail,
}: Readonly<{ label: string; value: string; detail?: string }>) {
  return (
    <article className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm">
      <p className="text-sm font-medium text-[color:var(--text-secondary)]">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-[color:var(--text-primary)]">{value}</p>
      {detail ? <p className="mt-2 text-xs text-[color:var(--text-secondary)]">{detail}</p> : null}
    </article>
  );
}
