import { Plus, Trash2 } from 'lucide-react';
import { IVA_RATES, PERCEPTION_KINDS, emptyFoot, perceptionsGap, rowKey, type FiscalFoot, type FootIva, type FootPerception } from '~/utils/fiscal-foot';

/**
 * Plan v2 stage E: the foot of the document for the purchase book (SPEC-ACC-001 §37.3): net and
 * IVA by rate, untaxed, exempt and the perceptions one by one. Filled from the photo when read;
 * everything stays editable and nothing here is required.
 */
export function FiscalFootEditor({
  value,
  onChange,
  perceptionsTotal,
}: Readonly<{
  value: FiscalFoot | undefined;
  onChange: (foot: FiscalFoot) => void;
  perceptionsTotal: number;
}>) {
  const foot = value ?? emptyFoot();
  const gap = perceptionsGap(foot, perceptionsTotal);
  const filled = foot.ivas.length + foot.percepcionesDetalle.length;
  const setIva = (i: number, patch: Partial<FootIva>) =>
    onChange({ ...foot, ivas: foot.ivas.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const setPerception = (i: number, patch: Partial<FootPerception>) =>
    onChange({ ...foot, percepcionesDetalle: foot.percepcionesDetalle.map((r, k) => (k === i ? { ...r, ...patch } : r)) });

  return (
    <details className="ws-doc-load__foot" open={filled > 0}>
      <summary>Pie fiscal para el libro de compras (opcional)</summary>
      <fieldset className="ws-doc-load__foot-group">
        <legend>IVA por alícuota</legend>
        {foot.ivas.map((row, i) => (
          <span key={row.key} className="ws-form--inline">
            <select aria-label={`Alícuota de la fila ${i + 1}`} value={row.alicuota} onChange={(e) => setIva(i, { alicuota: e.target.value })}>
              {IVA_RATES.map((r) => (
                <option key={r} value={r}>{r}%</option>
              ))}
            </select>
            <input aria-label={`Neto gravado al ${row.alicuota}%`} value={row.neto} onChange={(e) => setIva(i, { neto: e.target.value })} inputMode="decimal" placeholder="Neto" />
            <input aria-label={`IVA ${row.alicuota}%`} value={row.iva} onChange={(e) => setIva(i, { iva: e.target.value })} inputMode="decimal" placeholder="IVA" />
            <button type="button" className="ws-icon-button" aria-label={`Quitar el IVA ${row.alicuota}%`} onClick={() => onChange({ ...foot, ivas: foot.ivas.filter((_, k) => k !== i) })}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="ws-button ws-button--ghost ws-button--auto"
          onClick={() => onChange({ ...foot, ivas: [...foot.ivas, { key: rowKey(), alicuota: IVA_RATES.find((r) => !foot.ivas.some((x) => x.alicuota === r)) ?? '21', neto: '', iva: '' }] })}
        >
          <Plus size={14} aria-hidden="true" /> Alícuota de IVA
        </button>
      </fieldset>
      <span className="ws-form--inline">
        <label className="ws-field">
          <span className="ws-field__label">No gravado</span>
          <span className="ws-field__control">
            <input value={foot.netoNoGravado} onChange={(e) => onChange({ ...foot, netoNoGravado: e.target.value })} inputMode="decimal" placeholder="0,00" />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Exento</span>
          <span className="ws-field__control">
            <input value={foot.exento} onChange={(e) => onChange({ ...foot, exento: e.target.value })} inputMode="decimal" placeholder="0,00" />
          </span>
        </label>
      </span>
      <fieldset className="ws-doc-load__foot-group">
        <legend>Percepciones por tipo</legend>
        {foot.percepcionesDetalle.map((row, i) => (
          <span key={row.key} className="ws-form--inline">
            <select aria-label={`Tipo de la percepción ${i + 1}`} value={row.tipo} onChange={(e) => setPerception(i, { tipo: e.target.value as FootPerception['tipo'] })}>
              {PERCEPTION_KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
            <input aria-label={`Jurisdicción de la percepción ${i + 1}`} value={row.jurisdiccion} onChange={(e) => setPerception(i, { jurisdiccion: e.target.value })} placeholder="Jurisdicción (IIBB)" maxLength={40} />
            <input aria-label={`Importe de la percepción ${i + 1}`} value={row.importe} onChange={(e) => setPerception(i, { importe: e.target.value })} inputMode="decimal" placeholder="Importe" />
            <button
              type="button"
              className="ws-icon-button"
              aria-label={`Quitar la percepción ${i + 1}`}
              onClick={() => onChange({ ...foot, percepcionesDetalle: foot.percepcionesDetalle.filter((_, k) => k !== i) })}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="ws-button ws-button--ghost ws-button--auto"
          onClick={() => onChange({ ...foot, percepcionesDetalle: [...foot.percepcionesDetalle, { key: rowKey(), tipo: 'IIBB', jurisdiccion: '', importe: '' }] })}
        >
          <Plus size={14} aria-hidden="true" /> Percepción
        </button>
        {gap ? (
          <output className="ws-field__hint">{gap}</output>
        ) : (
          <p className="ws-field__hint">Si las cargás una por una, conviene que sumen lo mismo que «Percepciones».</p>
        )}
      </fieldset>
    </details>
  );
}
