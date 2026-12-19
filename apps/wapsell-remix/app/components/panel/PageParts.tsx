import { createContext, useContext, type ReactNode } from 'react';
import { Form, Link, useSearchParams, useSubmit } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { pageNumbers, type Page } from '~/utils/panel-list';

/**
 * Parts of the redesigned panel screens (Owner's mockups, 2026-12-01): a header with the
 * section tabs below it, pastel KPI cards, a filter bar, and a table with pages.
 */

/** The current section's tabs, given by AppShell so a page header can place them. */
export const SectionTabsContext = createContext<ReactNode>(null);

/**
 * Page header: eyebrow, title, lead, the page's contextual selectors (e.g. Local / Caja) and
 * the main action, then the section's tabs. A route that uses it exports
 * `handle = { pageHeader: true }`, so AppShell does not draw the tabs a second time above it.
 */
export function PageHeader({
  eyebrow,
  title,
  lead,
  selectors,
  selectorsLabel = 'Contexto de la vista',
  action,
}: Readonly<{
  eyebrow?: string;
  title: string;
  lead?: ReactNode;
  /** Marco estándar: the selectors that set what the page shows, placed before the main action. */
  selectors?: ReactNode;
  /** Accessible name of the selectors group. */
  selectorsLabel?: string;
  action?: ReactNode;
}>) {
  const tabs = useContext(SectionTabsContext);
  return (
    <>
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          {eyebrow ? <p className="ws-page__eyebrow">{eyebrow.toUpperCase()}</p> : null}
          <h1 className="ws-page__title">{title}</h1>
          {lead ? <p className="ws-page__lead">{lead}</p> : null}
        </div>
        {selectors || action ? (
          <div className="ws-page__actions">
            {selectors ? (
              <div className="ws-page__selectors" role="group" aria-label={selectorsLabel}>
                {selectors}
              </div>
            ) : null}
            {action}
          </div>
        ) : null}
      </div>
      {tabs}
    </>
  );
}

export type KpiTone = 'blue' | 'orange' | 'green' | 'red' | 'yellow' | 'neutral';

export interface Kpi {
  icon: LucideIcon;
  tone: KpiTone;
  value: ReactNode;
  label: string;
  /** Second line, e.g. «(últimos 30 días)». */
  note?: string;
  delta?: { text: string; trend: 'up' | 'down' | 'flat' } | null;
  /** Makes the card a link (e.g. to the list filtered by that state). */
  to?: string;
}

/**
 * IconContainer (DSM-WAPSELL-001 §11.2): the tinted square behind an icon. Decorative
 * (aria-hidden): never the only sign of a status. Background and icon color come from separate
 * tokens (--tone-<tone>-bg / -fg; neutral: --icon-container-neutral-bg / -fg).
 */
export function IconContainer({ icon: Icon, tone }: Readonly<{ icon: LucideIcon; tone: KpiTone }>) {
  return (
    <span className={`ws-kpi__icon ws-kpi__icon--${tone}`} aria-hidden="true">
      <Icon size={22} />
    </span>
  );
}

/**
 * MetricCard (DSM-WAPSELL-001 §11.1): one card, a link when it has `to`. Sizes come from the
 * --metric-card-* tokens; the tone tints only the icon container. Icon is decorative; value and
 * label carry the meaning, and the delta has text, not only color.
 */
export function MetricCard({ kpi }: Readonly<{ kpi: Kpi }>) {
  const body = (
    <>
      <IconContainer icon={kpi.icon} tone={kpi.tone} />
      <span className="ws-kpi__text">
        <b className="ws-kpi__value">{kpi.value}</b>
        <span className="ws-kpi__label">{kpi.label}</span>
        {kpi.note ? <span className="ws-kpi__note">{kpi.note}</span> : null}
        {kpi.delta ? (
          <span className={`ws-kpi__delta ws-kpi__delta--${kpi.delta.trend}`}>
            {kpi.delta.trend === 'up' ? <ArrowUp size={13} aria-hidden="true" /> : null}
            {kpi.delta.trend === 'down' ? <ArrowDown size={13} aria-hidden="true" /> : null}
            {kpi.delta.text}
          </span>
        ) : null}
      </span>
    </>
  );
  return kpi.to ? (
    <Link to={kpi.to} className={`ws-kpi ws-kpi--${kpi.tone}`}>
      {body}
    </Link>
  ) : (
    <div className={`ws-kpi ws-kpi--${kpi.tone}`}>{body}</div>
  );
}

/**
 * Marco estándar ⑤ (D-UI-01): the list and its detail in 7/5 columns from 1280 px, the detail
 * stacked under the list below that. With no detail (nothing selected) the list takes the whole
 * width. Both parts are cards with an accessible name.
 */
export function Workspace({
  list,
  listLabel,
  detail,
  detailLabel,
}: Readonly<{ list: ReactNode; listLabel: string; detail?: ReactNode; detailLabel?: string }>) {
  return (
    <div className="ws-workspace">
      <section className="ws-card ws-workspace__list" aria-label={listLabel}>
        {list}
      </section>
      {detail ? (
        <aside className="ws-card ws-workspace__detail" aria-label={detailLabel ?? 'Detalle'}>
          {detail}
        </aside>
      ) : null}
    </div>
  );
}

/** A row of MetricCards with an accessible name. */
export function KpiCards({ items, label }: Readonly<{ items: Kpi[]; label: string }>) {
  return (
    <section className="ws-kpis" aria-label={label}>
      {items.map((kpi) => (
        <MetricCard key={kpi.label} kpi={kpi} />
      ))}
    </section>
  );
}

export interface FilterSelect {
  name: string;
  label: string;
  icon: LucideIcon;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
}

/** Search box plus selects; changing a select applies it at once and goes back to page 1. */
export function FilterBar({
  search,
  selects,
}: Readonly<{ search?: { placeholder: string; value: string }; selects: FilterSelect[] }>) {
  const submit = useSubmit();
  return (
    <Form method="get" className="ws-filters" role="search">
      {search ? (
        <label className="ws-filters__search">
          <Search size={18} aria-hidden="true" />
          <input type="search" name="q" defaultValue={search.value} placeholder={search.placeholder} aria-label={search.placeholder} />
        </label>
      ) : null}
      {selects.map((select) => (
        <label key={select.name} className="ws-filters__select">
          <select.icon size={18} aria-hidden="true" />
          <select
            name={select.name}
            defaultValue={select.value}
            aria-label={select.label}
            onChange={(event) => submit(event.currentTarget.form, { replace: true })}
          >
            {select.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" className="ws-filters__chevron" />
        </label>
      ))}
      <button type="submit" className="ws-filters__apply">Buscar</button>
    </Form>
  );
}

/** «Mostrando 1–5 de 28 pedidos» and the page links (keeping the filters). */
export function Pagination<T>({ page, noun }: Readonly<{ page: Page<T>; noun: string }>) {
  const [params] = useSearchParams();
  if (page.total === 0) return null;
  const href = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('pagina');
    else next.set('pagina', String(n));
    const query = next.toString();
    return query ? `?${query}` : '.';
  };
  return (
    <nav className="ws-pager" aria-label="Páginas">
      <span className="ws-pager__count">
        Mostrando {page.from}–{page.to} de {page.total} {noun}
      </span>
      {page.pages > 1 ? (
        <span className="ws-pager__pages">
          {page.page > 1 ? (
            <Link to={href(page.page - 1)} className="ws-pager__step" aria-label="Página anterior">
              <ChevronLeft size={18} aria-hidden="true" />
            </Link>
          ) : (
            <span className="ws-pager__step is-off" aria-hidden="true">
              <ChevronLeft size={18} />
            </span>
          )}
          {pageNumbers(page.page, page.pages).map((n, i, all) =>
            n === '…' ? (
              <span key={`gap-after-${all[i - 1]}`} className="ws-pager__gap">…</span>
            ) : (
              <Link key={n} to={href(n)} className={`ws-pager__num${n === page.page ? ' is-current' : ''}`} aria-current={n === page.page ? 'page' : undefined}>
                {n}
              </Link>
            ),
          )}
          {page.page < page.pages ? (
            <Link to={href(page.page + 1)} className="ws-pager__step" aria-label="Página siguiente">
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          ) : (
            <span className="ws-pager__step is-off" aria-hidden="true">
              <ChevronRight size={18} />
            </span>
          )}
        </span>
      ) : null}
    </nav>
  );
}

/** A state pill with its tone: success, warning, secondary (info), danger or muted (D-09: «primary» was the red one). */
export function StatusPill({ tone, children }: Readonly<{ tone: string; children: ReactNode }>) {
  return <span className={`ws-pill ws-pill--${tone}`}>{children}</span>;
}

/** The current section's tabs, for a page that keeps its own header markup (place it right under it). */
export function SectionTabs() {
  return <>{useContext(SectionTabsContext)}</>;
}
