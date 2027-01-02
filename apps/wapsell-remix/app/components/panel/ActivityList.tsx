import { Link } from 'react-router';
import { CalendarClock, CalendarDays, CalendarRange, History } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AuditItem } from '~/utils/audit';
import { formatDateTime } from '~/utils/format';
import { cardLink, cleared, hrefOf, isFiltered, pageOf, type ListResults, type ListSearchDefinition } from '~/utils/list-search';
import { KpiCards, PageHeader, Pagination } from './PageParts';
import { ListSearch, useListParams } from './ListSearch';
import { NothingFound } from './ListPicks';

/** GET /auditoria/mercaderia and /auditoria/inventario. `todo`: the whole team's changes, or only one's own. */
export type ActivityResults = ListResults<AuditItem, 'todo' | 'hoy' | 'semana' | 'mes'> & { todo: boolean };

/**
 * The Actividad tab of a section (D-PINV-05 B: each one shows the topic of its domain), read from the
 * audit trail with the search of every list. Same rules as Auditoría: the Owner sees the whole team;
 * everyone else, what they did.
 */
export function ActivityList({
  list,
  section,
  definition,
  lead,
  ownLead,
  empty,
  topic,
}: Readonly<{
  list: ActivityResults | null;
  section: string;
  definition: ListSearchDefinition;
  /** For who sees the whole team, and for who sees only their own. */
  lead: string;
  ownLead: string;
  empty: ReactNode;
  /** The topic the link to the whole Auditoría opens with. */
  topic: 'precios' | 'stock';
}>) {
  const { params } = useListParams();
  const card = (period: string) => cardLink(params, definition, 'periodo', period);
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={section}
        title="Actividad"
        lead={list && !list.todo ? `${ownLead} El Owner ve los cambios de todo el equipo.` : lead}
        action={
          list && (
            <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/auditoria?tema=${topic}`}>
              <History size={16} aria-hidden="true" /> Ver en Auditoría
            </Link>
          )
        }
      />
      {!list && (
        <p className="ws-alert" role="alert">
          No pudimos cargar la actividad. Puede que tu rol no tenga permiso para verla.
        </p>
      )}
      {list && (
        <>
          <KpiCards
            label="Cambios"
            items={[
              { icon: History, tone: 'blue', value: list.tarjetas.todo, label: 'Todos los cambios', to: hrefOf(cleared(params, definition)) },
              { icon: CalendarDays, tone: 'neutral', value: list.tarjetas.hoy, label: 'Hoy', ...card('hoy') },
              { icon: CalendarClock, tone: 'neutral', value: list.tarjetas.semana, label: 'Últimos 7 días', ...card('7d') },
              { icon: CalendarRange, tone: 'neutral', value: list.tarjetas.mes, label: 'Últimos 30 días', ...card('30d') },
            ]}
          />
          <section className="ws-card" aria-label="Actividad">
            <ListSearch definition={definition} options={list.opciones} suggestions={list.sugerencias} total={list.total} />
            {list.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, definition) ? hrefOf(cleared(params, definition)) : null}>{empty}</NothingFound>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((entry) => (
                  <li key={entry.id} className="ws-hit__row">
                    <div className="ws-hit__what">
                      <Link className="ws-catalog__name" to={`/panel/auditoria/${entry.id}`}>
                        {entry.nombre}
                      </Link>
                      <p className="ws-hit__meta">{[entry.sobre, entry.motivo].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="ws-hit__figure">
                      <span>{entry.persona?.nombre ?? 'Sistema'}</span>
                      <small>{formatDateTime(entry.fecha)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Pagination page={pageOf(list)} noun={list.total === 1 ? 'cambio' : 'cambios'} />
          </section>
        </>
      )}
    </div>
  );
}
