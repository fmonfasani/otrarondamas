import { useState, type ReactNode } from 'react';
import { type Campaign, FEES, feeNeeds, feeText, formatDays, REASONS, type Terms } from '~/utils/colaboraciones';
import { formatDateTime } from '~/utils/format';

/** SSD-COL-001 — what the panel and the creator's screens share about an agreement. */

const typed = (value: string | null | undefined) => (value ? String(Number(value)).replace('.', ',') : '');

export function Field({ label, hint, children }: Readonly<{ label: string; hint?: ReactNode; children: ReactNode }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">{children}</span>
      {hint && <span className="ws-field__hint">{hint}</span>}
    </label>
  );
}

/** Dates, fee and notes: a first proposal, or an answer that starts from the terms on the table. */
export function TermsFields({ campaign, terms }: Readonly<{ campaign: Pick<Campaign, 'desde' | 'hasta'>; terms?: Terms }>) {
  const [fee, setFee] = useState(terms?.honorarioTipo ?? 'FIJO');
  const needs = feeNeeds(fee);
  const range = { min: campaign.desde, max: campaign.hasta };
  return (
    <>
      <Field label="Desde">
        <input type="date" name="desde" defaultValue={terms?.desde ?? campaign.desde} {...range} required />
      </Field>
      <Field label="Hasta" hint={`Dentro de la campaña: ${formatDays(campaign)}.`}>
        <input type="date" name="hasta" defaultValue={terms?.hasta ?? campaign.hasta} {...range} required />
      </Field>
      <Field label="Honorario" hint="Wapsell no cobra ni paga este honorario: lo arreglan entre ustedes.">
        <select name="honorarioTipo" value={fee} onChange={(e) => setFee(e.target.value)}>
          {FEES.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </Field>
      {needs.monto && (
        <Field label="Monto en pesos">
          <input name="honorarioMonto" inputMode="decimal" defaultValue={typed(terms?.honorarioMonto)} placeholder="50.000" required autoComplete="off" />
        </Field>
      )}
      {needs.porcentaje && (
        <Field label="Porcentaje por venta">
          <input name="honorarioPorcentaje" inputMode="decimal" defaultValue={typed(terms?.honorarioPorcentaje)} placeholder="10" required autoComplete="off" />
        </Field>
      )}
      <Field label="Notas (opcional)">
        <textarea name="notas" rows={3} maxLength={1000} defaultValue={terms?.notas ?? ''} />
      </Field>
    </>
  );
}

/** BR-COL-011: ending an agreement always says why. */
export function ReasonFields() {
  const [reason, setReason] = useState('');
  return (
    <>
      <Field label="Motivo">
        <select name="motivoCodigo" value={reason} onChange={(e) => setReason(e.target.value)} required>
          <option value="" disabled>Elegí un motivo</option>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </Field>
      <Field label={reason === 'OTRO' ? 'Contá el motivo' : 'Algo más (opcional)'}>
        <textarea name="motivoTexto" rows={2} minLength={3} maxLength={300} required={reason === 'OTRO'} />
      </Field>
    </>
  );
}

/** The terms agreed or on the table. */
export function TermsSummary({ terms }: Readonly<{ terms: Terms }>) {
  return (
    <>
      <p><b>Fechas:</b> {formatDays(terms)}</p>
      <p><b>Honorario:</b> {feeText(terms)}</p>
      {terms.notas && <p className="ws-agreement__notes"><b>Notas:</b> {terms.notas}</p>}
    </>
  );
}

/** Earlier versions of the terms, folded, with whose each one was. */
export function EarlierTerms({ versions, authors }: Readonly<{ versions: Terms[]; authors: Record<string, string> }>) {
  const earlier = versions.slice(1);
  if (earlier.length === 0) return null;
  return (
    <details className="ws-creator-report">
      <summary>Propuestas anteriores ({earlier.length})</summary>
      <ul className="ws-batches">
        {earlier.map((t) => (
          <li key={t.version}>
            <span>
              <s>{formatDays(t)} · {feeText(t)}</s>
              <small>{authors[t.autor] ?? t.autor} · {formatDateTime(t.createdAt)}</small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
