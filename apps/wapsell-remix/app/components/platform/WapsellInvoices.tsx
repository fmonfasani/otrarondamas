import { Form } from 'react-router';
import type { WapsellInvoice } from '~/utils/facturas-wapsell';
import { formatDay } from '~/utils/cuenta-corriente';
import { formatMoney } from '~/utils/format';

const FIELD = 'rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm';

/** OR-B4-086 — the invoices Wapsell made to a Business: upload one, open it, take it back. */
export function WapsellInvoices({
  invoices,
  base,
  busy,
  result,
}: Readonly<{ invoices: WapsellInvoice[]; base: string; busy: boolean; result: { ok: boolean; message: string } | null }>) {
  return (
    <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-6 shadow-sm" aria-labelledby="facturas-title">
      <h2 id="facturas-title" className="font-semibold">Facturas de Wapsell</h2>
      <p className="mt-1 text-sm text-[color:var(--text-secondary)]">
        Hacé la factura en ARCA y subí el PDF. El Owner la ve y la descarga en «Tu plan».
      </p>
      {result ? (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'mt-3 text-sm text-[color:var(--status-success-strong)]' : 'mt-3 text-sm text-[color:var(--status-danger-strong)]'}>
          {result.message}
        </p>
      ) : null}
      {invoices.length > 0 ? (
        <ul className="mt-4 grid gap-2 text-sm">
          {invoices.map((f) => (
            <li key={f.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <a href={`${base}/facturas/${f.id}`} className="font-medium underline">{f.numero}</a>
              <span>{formatDay(f.fecha)}</span>
              <span className="tabular-nums">{formatMoney(f.monto)}</span>
              <Form method="post" onSubmit={(event) => {
                if (!window.confirm(`¿Quitar la factura ${f.numero}? El negocio deja de verla.`)) event.preventDefault();
              }}>
                <input type="hidden" name="intent" value="factura-quitar" />
                <input type="hidden" name="factura" value={f.id} />
                <button type="submit" disabled={busy} className="underline" aria-label={`Quitar la factura ${f.numero}`}>Quitar</button>
              </Form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm">Todavía no subiste ninguna.</p>
      )}
      <Form method="post" encType="multipart/form-data" className="mt-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="intent" value="factura" />
        <label className="grid gap-1 text-sm">
          <span className="text-[color:var(--text-secondary)]">Número</span>
          <input name="numero" required maxLength={30} placeholder="C 00001-00000012" className={FIELD} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-[color:var(--text-secondary)]">Fecha</span>
          <input name="fecha" type="date" required className={FIELD} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-[color:var(--text-secondary)]">Importe total</span>
          <input name="monto" inputMode="decimal" required className={`w-32 ${FIELD}`} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          <span className="text-[color:var(--text-secondary)]">PDF (hasta 10 MB)</span>
          <input name="archivo" type="file" accept="application/pdf" required className={`max-w-full ${FIELD}`} />
        </label>
        <button type="submit" disabled={busy} className="rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold">
          Subir factura
        </button>
      </Form>
    </section>
  );
}
