import { Link } from 'react-router';
import { formatDateTime } from '~/utils/format';
import type { AuditList } from '~/utils/audit';

/**
 * The audit trail's rows (OR-B4-041), shared by Auditoría and Mercadería → Actividad (F2c).
 * `withTopic` adds the topic column (Auditoría mixes topics; Actividad is one topic).
 */
export function AuditEntries({ list, noun, withTopic = false }: Readonly<{ list: AuditList; noun: [string, string]; withTopic?: boolean }>) {
  return (
    <section className="ws-card">
      <p className="ws-meta ws-audit-count">
        {list.total} {list.total === 1 ? noun[0] : noun[1]}
      </p>
      <table className="ws-table ws-table--audit">
        <thead>
          <tr>
            <th>Cuándo</th>
            <th>Quién</th>
            <th>Qué hizo</th>
            {withTopic && <th>Tema</th>}
          </tr>
        </thead>
        <tbody>
          {list.items.map((it) => (
            <tr key={it.id}>
              <td data-label="Cuándo">{formatDateTime(it.fecha)}</td>
              <td data-label="Quién">{it.persona?.nombre ?? 'Sistema'}</td>
              <td data-label="Qué hizo">
                <Link className="ws-link" to={`/panel/auditoria/${it.id}`}>
                  {it.nombre}
                </Link>
                {(it.sobre || it.motivo) && <small className="ws-team__email">{[it.sobre, it.motivo].filter(Boolean).join(' · ')}</small>}
              </td>
              {withTopic && (
                <td data-label="Tema">
                  <span className="ws-chip">{it.temaNombre}</span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Previous / next pages of the trail. */
export function AuditPager({ list, href }: Readonly<{ list: AuditList; href: (page: number) => string }>) {
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="ws-audit-pager" aria-label="Páginas">
      {list.page > 1 && (
        <Link className="ws-link" to={href(list.page - 1)}>
          Anterior
        </Link>
      )}
      <span className="ws-meta">
        Página {list.page} de {pages}
      </span>
      {list.page < pages && (
        <Link className="ws-link" to={href(list.page + 1)}>
          Siguiente
        </Link>
      )}
    </nav>
  );
}
