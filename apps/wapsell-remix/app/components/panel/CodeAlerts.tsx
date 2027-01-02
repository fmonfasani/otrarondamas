import { Link } from 'react-router';
import { alertText, type CodeAlert } from '~/utils/atribucion';

/** SSD-ATR-001 §28.D — the creators' codes worth a look: many of their sales were taken back. */
export function CodeAlerts({ alerts }: Readonly<{ alerts: readonly CodeAlert[] }>) {
  return alerts.map((a) => (
    <p key={a.id} className="ws-warning-note" role="status">
      <b>Revisá el código {a.codigo}.</b> {alertText(a)}{' '}
      <Link className="ws-link" to={`/panel/atribucion?c=${encodeURIComponent(a.id)}`}>Ver el código</Link>
    </p>
  ));
}
