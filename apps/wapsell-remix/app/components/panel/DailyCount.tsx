import { Link } from 'react-router';
import { ClipboardCheck } from 'lucide-react';
import { dailyCountLink, type DailyCountItem } from '~/utils/inventory';

/**
 * Plan v2 stage H «Conteo diario sugerido»: five products to count today, first what came in
 * through purchases, then what had differences, then what was never counted. Each one opens the
 * sheet on that product; once counted it leaves the list until another day.
 */
export function DailyCount({ items }: Readonly<{ items: DailyCountItem[] }>) {
  if (items.length === 0) return null;
  return (
    <section className="ws-card ws-daily-count" aria-label="Para contar hoy">
      <h2 className="ws-daily-count__title">
        <ClipboardCheck size={18} aria-hidden="true" /> Para contar hoy
      </h2>
      <p className="ws-daily-count__lead">Cinco productos por día alcanzan para tener el stock al día sin cerrar el negocio.</p>
      <ul className="ws-daily-count__list">
        {items.map((item) => (
          <li key={item.productoId}>
            <Link to={dailyCountLink(item)} className="ws-daily-count__name">
              {item.nombre}
            </Link>
            <span className="ws-daily-count__why">{item.motivo}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
