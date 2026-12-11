import { useFetcher } from 'react-router';
import { useState } from 'react';
import { formatMoney } from '~/utils/format';
import type { Presentation } from '~/utils/catalog';

const ACTION = '/panel/mercaderia/presentaciones';
type Answer = { ok: boolean; message: string };

function PresentationFields({ canPrice, value }: Readonly<{ canPrice: boolean; value?: Presentation }>) {
  return (
    <>
      <label>
        Nombre
        <input name="nombre" required maxLength={60} defaultValue={value?.nombre ?? ''} placeholder="Pack x6" />
      </label>
      <label>
        Unidades que trae
        <input name="factorConversion" required inputMode="decimal" defaultValue={value ? Number(value.factorConversion).toString() : ''} placeholder="6" />
      </label>
      <label>
        Código de barras (opcional)
        <input name="codigoBarras" inputMode="numeric" maxLength={14} defaultValue={value?.codigoBarras ?? ''} />
      </label>
      {canPrice && (
        <label>
          Precio propio (vacío = se calcula solo)
          <input name="precioManual" inputMode="decimal" defaultValue={value?.precioManual ?? ''} />
        </label>
      )}
    </>
  );
}

/**
 * Mercadería F1d — the presentations of the product in the editor: how it is also sold (a pack
 * of 6, a box of 12…). Each one says how many units it holds, its own barcode and, if the Owner
 * wants, its own price; otherwise its price is the unit price times the units.
 */
export function ProductPresentations({
  productId,
  presentations,
  canEdit,
  canPrice,
}: Readonly<{ productId: string; presentations: Presentation[]; canEdit: boolean; canPrice: boolean }>) {
  const fetcher = useFetcher<Answer>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const busy = fetcher.state !== 'idle';
  const answer = fetcher.data;

  return (
    <section className="ws-presentations" aria-labelledby="ws-presentations-title">
      <h3 id="ws-presentations-title">Presentaciones</h3>
      <p className="ws-presentations__hint">Cómo más se vende este producto: un pack, una caja… El stock se cuenta siempre en unidades.</p>
      {answer && (
        <p className={answer.ok ? 'ws-success-note' : 'ws-alert'} role={answer.ok ? 'status' : 'alert'}>
          {answer.message}
        </p>
      )}
      {presentations.length === 0 ? (
        <p className="ws-presentations__empty">Se vende solo por unidad.</p>
      ) : (
        <ul className="ws-presentations__list">
          {presentations.map((item) =>
            editingId === item.id ? (
              <li key={item.id}>
                <fetcher.Form method="post" action={ACTION} className="ws-inline-form" onSubmit={() => setEditingId(null)}>
                  <input type="hidden" name="intent" value="update" />
                  <input type="hidden" name="productoId" value={productId} />
                  <input type="hidden" name="presentacionId" value={item.id} />
                  <PresentationFields canPrice={canPrice} value={item} />
                  <button type="submit" className="ws-button ws-button--auto" disabled={busy}>Guardar</button>
                  <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setEditingId(null)}>Cancelar</button>
                </fetcher.Form>
              </li>
            ) : (
              <li key={item.id} className={item.activo ? undefined : 'ws-presentations__off'}>
                <span className="ws-presentations__name">
                  {item.nombre} · {Number(item.factorConversion).toString()} u.
                  {!item.activo && ' (desactivada)'}
                </span>
                <span className="ws-presentations__meta">
                  {formatMoney(item.precio)}
                  {item.precioManual ? ' (precio propio)' : ' (calculado)'}
                  {item.codigoBarras && ` · ${item.codigoBarras}`}
                </span>
                {canEdit && (
                  <span className="ws-presentations__actions">
                    <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setEditingId(item.id)}>Editar</button>
                    <fetcher.Form method="post" action={ACTION}>
                      <input type="hidden" name="intent" value="toggle" />
                      <input type="hidden" name="productoId" value={productId} />
                      <input type="hidden" name="presentacionId" value={item.id} />
                      <input type="hidden" name="activo" value={String(!item.activo)} />
                      <button type="submit" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>{item.activo ? 'Desactivar' : 'Activar'}</button>
                    </fetcher.Form>
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {canEdit &&
        (adding ? (
          <fetcher.Form method="post" action={ACTION} className="ws-inline-form" onSubmit={() => setAdding(false)}>
            <input type="hidden" name="intent" value="create" />
            <input type="hidden" name="productoId" value={productId} />
            <PresentationFields canPrice={canPrice} />
            <button type="submit" className="ws-button ws-button--auto" disabled={busy}>Agregar</button>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setAdding(false)}>Cancelar</button>
          </fetcher.Form>
        ) : (
          <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setAdding(true)}>+ Agregar presentación</button>
        ))}
    </section>
  );
}
