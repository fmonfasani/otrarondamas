import { formatDateTime } from '~/utils/format';
import { priceChangeAuthor, priceChangeText, type PriceHistoryLine } from '~/utils/price-history';

/**
 * SSD-CAT-001 D-CAT-04 A: the price history of the product in the editor, read from the audit
 * trail. Newest first; who made each change shows as the audit rule allows (OR-B4-041).
 */
export function PriceHistory({ lines }: Readonly<{ lines: PriceHistoryLine[] | null }>) {
  return (
    <section className="ws-price-history" aria-labelledby="ws-price-history-title">
      <h3 id="ws-price-history-title">Historial de precios</h3>
      <PriceHistoryBody lines={lines} />
    </section>
  );
}

function PriceHistoryBody({ lines }: Readonly<{ lines: PriceHistoryLine[] | null }>) {
  if (lines === null) {
    return <p className="ws-price-history__hint" role="status">No pudimos traer el historial de precios. Probá de nuevo en un rato.</p>;
  }
  if (lines.length === 0) {
    return <p className="ws-price-history__hint">Este producto todavía no tiene cambios de precio registrados.</p>;
  }
  return (
    <ol className="ws-price-history__list">
      {lines.map((line) => (
        <li key={line.id}>
          <span className="ws-price-history__meta">
            {formatDateTime(line.fecha)} · {priceChangeAuthor(line)}
            {line.motivo ? ` · ${line.motivo}` : ''}
          </span>
          {line.cambios.map((cambio) => (
            <span key={cambio.campo}>{priceChangeText(cambio)}</span>
          ))}
        </li>
      ))}
    </ol>
  );
}
