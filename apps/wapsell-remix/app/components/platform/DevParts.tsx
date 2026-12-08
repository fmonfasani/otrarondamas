import type { ReactNode } from 'react';
import { NavLink, useParams } from 'react-router';
import { estadoOf } from '~/utils/desarrollo';

const TONES: Record<string, string> = {
  muted: 'bg-[color:var(--background-default)] text-[color:var(--text-secondary)]',
  info: 'bg-[color:var(--status-info-bg)] text-[color:var(--status-info-fg)]',
  warning: 'bg-[color:var(--status-warning-bg)] text-[color:var(--text-primary)]',
  success: 'bg-[color:var(--status-success-bg)] text-[color:var(--text-primary)]',
  danger: 'bg-[color:var(--status-danger-bg)] text-[color:var(--action-primary-strong)]',
};

/** A state as a pill (Design System 2.0 status tokens); tickets by default. */
export function EstadoPill({
  estado,
  of = estadoOf,
}: Readonly<{ estado: string; of?: (value: string) => { label: string; tone: string } }>) {
  const e = of(estado);
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${TONES[e.tone]}`}>
      {e.label}
    </span>
  );
}

export function Tag({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-full border border-[color:var(--border-default)] px-2 py-0.5 text-xs text-[color:var(--text-secondary)]">
      {children}
    </span>
  );
}

export function Card({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
      <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[color:var(--text-secondary)]">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A control without a width (filter bars size it). */
export const control =
  'rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-3 text-sm';
export const field = `w-full ${control}`;
export const primaryButton =
  'rounded-full bg-[color:var(--action-primary)] px-5 py-2 text-sm font-semibold text-[color:var(--on-action-primary)] disabled:opacity-60';
export const secondaryButton =
  'rounded-full border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold hover:bg-[color:var(--background-default)] disabled:opacity-60';

const SECTIONS: Array<[string, string]> = [
  ['/tablero', 'Dashboard'],
  ['', 'Tickets'],
  ['/proyectos', 'Proyectos'],
  ['/evolucion', 'Evolución'],
  ['/procesos', 'Procesos'],
  ['/arquitectura', 'Arquitectura'],
  ['/roadmap', 'Roadmap'],
  ['/planificacion', 'Planificación'],
  ['/releases', 'Releases'],
  ['/seguimiento', 'Seguimiento'],
];

/** The sections of Gestión de Desarrollo. */
export function DevNav() {
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/desarrollo`;
  return (
    <nav className="flex flex-wrap gap-1 border-b border-[color:var(--border-default)]" aria-label="Gestión de Desarrollo">
      {SECTIONS.map(([path, name]) => (
        <NavLink
          key={path}
          to={`${base}${path}`}
          end={path === ''}
          className={({ isActive }) =>
            `-mb-px border-b-2 px-4 py-2 text-sm ${isActive ? 'border-[color:var(--action-primary)] font-semibold' : 'border-transparent text-[color:var(--text-secondary)]'}`
          }
        >
          {name}
        </NavLink>
      ))}
    </nav>
  );
}

const PILL_TONES = TONES;
/** A small colored count or label (criticality, decision state). */
export function TonePill({ tone, children }: Readonly<{ tone: string; children: ReactNode }>) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${PILL_TONES[tone] ?? PILL_TONES.muted}`}>
      {children}
    </span>
  );
}
