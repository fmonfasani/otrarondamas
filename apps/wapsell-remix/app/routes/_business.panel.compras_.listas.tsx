import { parseFormData } from '@remix-run/form-data-parser';
import { useEffect, useState } from 'react';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowLeft, FileSpreadsheet } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload, settle } from '~/services/api.server';
import { SectionTabs } from '~/components/panel/PageParts';
import type { loader as businessLoader } from './_business';
import { formatDateTime, formatMoney } from '~/utils/format';
import type { Product } from '~/utils/catalog';
import { inventoryAbilities, type Supplier } from '~/utils/inventory';
import {
  BIG_CHANGE_PERCENT,
  PRICE_LIST_FIELDS,
  appliedMessage,
  columnLetter,
  columnMapFrom,
  columnsProblem,
  reviewGroups,
  rowChange,
  type ColumnsPreview,
  type PriceList,
  type PriceListRow,
  type PriceListSummary,
} from '~/utils/price-lists';

/** §27.10: a list of at most 5 MB (the API checks again). */
const LIST_MAX_BYTES = 5 * 1024 * 1024;
/** Rows shown per group; a longer group says how many more there are. */
const ROWS_SHOWN = 300;

export const meta: MetaFunction = () => [{ title: 'Lista de precios · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const supplierId = url.searchParams.get('p') ?? '';
  const listId = url.searchParams.get('l');
  if (!supplierId) throw redirect('/panel/compras/proveedores');
  const id = encodeURIComponent(supplierId);
  const [suppliers, recent, list, products] = await Promise.all([
    settle(apiRequest<Supplier[]>(token, '/proveedores')),
    settle(apiRequest<PriceListSummary[]>(token, `/proveedores/${id}/listas`)),
    listId ? settle(apiRequest<PriceList>(token, `/proveedores/${id}/listas/${encodeURIComponent(listId)}`)) : null,
    listId ? settle(apiRequest<Product[]>(token, '/catalogo/productos?activo=true')) : null,
  ]);
  return data({
    supplier: suppliers?.find((s) => s.id === supplierId) ?? null,
    recent: recent ?? [],
    list,
    listId,
    products: (products ?? []).map((p) => ({ id: p.id, nombre: p.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
  });
}

type Answer = { ok: false; message: string } | { ok: true; message: string } | { ok: true; preview: ColumnsPreview };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const multipart = (request.headers.get('Content-Type') ?? '').includes('multipart/form-data');
  const form = multipart
    ? await parseFormData(request, { maxFileSize: LIST_MAX_BYTES, maxFiles: 1 }).catch(() => null)
    : await request.formData();
  const fail = (message: string, status = 400) => data<Answer>({ ok: false, message }, { status });
  if (!form) return fail('La lista puede pesar hasta 5 MB.', 413);
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const supplier = encodeURIComponent(text('proveedorId'));
  const list = encodeURIComponent(text('listaId'));
  const intent = text('intent');
  try {
    if (intent === 'preview' || intent === 'create') {
      const file = form.get('archivo');
      if (!(file instanceof File) || file.size === 0) return fail('Elegí la lista del proveedor (Excel o CSV).');
      const upload = new FormData();
      upload.append('archivo', file, file.name);
      if (intent === 'preview') {
        const preview = await apiUpload<ColumnsPreview>(token, `/proveedores/${supplier}/listas/columnas`, upload);
        return data<Answer>({ ok: true, preview });
      }
      const columns = columnMapFrom(form);
      const problem = columnsProblem(columns);
      if (problem) return fail(problem);
      upload.append('columnas', JSON.stringify(columns));
      if (text('listaFecha')) upload.append('listaFecha', text('listaFecha'));
      const created = await apiUpload<PriceList>(token, `/proveedores/${supplier}/listas`, upload);
      return redirect(`/panel/compras/listas?p=${supplier}&l=${created.id}`);
    }
    if (intent === 'decide') {
      const body = text('ignorar') === '1' ? { ignorar: true } : { productoId: text('productoId') };
      if (!('ignorar' in body) && !body.productoId) return fail('Elegí el producto.');
      await apiRequest(token, `/proveedores/${supplier}/listas/${list}/renglones/${encodeURIComponent(text('fila'))}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      return data<Answer>({ ok: true, message: 'Renglón actualizado.' });
    }
    if (intent === 'apply') {
      const applied = await apiRequest<PriceList>(token, `/proveedores/${supplier}/listas/${list}/aplicar`, { method: 'POST' });
      return data<Answer>({ ok: true, message: applied.resultado ? appliedMessage(applied.resultado) : 'Lista aplicada.' });
    }
    if (intent === 'discard') {
      await apiRequest(token, `/proveedores/${supplier}/listas/${list}/descartar`, { method: 'POST' });
      return redirect(`/panel/compras/listas?p=${supplier}`);
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const STATE_LABEL: Record<PriceList['estado'], string> = { REVISION: 'En revisión', APLICADA: 'Aplicada', DESCARTADA: 'Descartada' };
const VIA_LABEL: Record<NonNullable<PriceListRow['via']>, string> = {
  CODIGO_PROVEEDOR: 'por su código',
  CODIGO_BARRAS: 'por código de barras',
  NOMBRE: 'sugerido por nombre',
  PERSONA: 'elegido por vos',
};

/**
 * D-PROC-11 (Owner, 2026-12-19) / PROC-V08: a supplier's price list. Upload the Excel or CSV,
 * check which column holds what, review the rows (cost changes, new products for this supplier,
 * rows without a product) and apply. Sale prices never change here (BR-PROC-040).
 */
export default function SupplierPriceListRoute() {
  const { supplier, recent, list, listId, products } = useLoaderData<typeof loader>();
  const answer = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canEdit = inventoryAbilities(layout?.user.rol ?? '').purchases;
  const busy = useNavigation().state !== 'idle';
  const back = supplier ? `/panel/compras/proveedores?p=${supplier.id}` : '/panel/compras/proveedores';
  const preview = answer && 'preview' in answer ? answer.preview : null;
  const message = answer && 'message' in answer ? answer : null;

  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">COMPRAS</p>
          <h1 className="ws-page__title">Lista de precios{supplier ? ` de ${supplier.nombre}` : ''}</h1>
          <p className="ws-page__lead">
            Subí la lista del proveedor y revisala antes de aplicarla: cambian sus costos y códigos, nunca tus precios de venta.
          </p>
        </div>
        <Link className="ws-button ws-button--ghost ws-button--auto" to={back}>
          <ArrowLeft size={16} aria-hidden="true" /> Volver al proveedor
        </Link>
      </div>
      <SectionTabs />
      {message && <p className={message.ok ? 'ws-success-note' : 'ws-alert'} role={message.ok ? 'status' : 'alert'}>{message.message}</p>}
      {!supplier ? (
        <p className="ws-alert" role="alert">No encontramos ese proveedor.</p>
      ) : listId ? (
        list ? (
          <Review list={list} supplierId={supplier.id} products={products} canEdit={canEdit} busy={busy} />
        ) : (
          <p className="ws-alert" role="alert">No encontramos esa lista.</p>
        )
      ) : (
        <>
          {canEdit && <Upload supplierId={supplier.id} preview={preview} busy={busy} />}
          <RecentLists supplierId={supplier.id} lists={recent} />
        </>
      )}
    </div>
  );
}

function Upload({ supplierId, preview, busy }: Readonly<{ supplierId: string; preview: ColumnsPreview | null; busy: boolean }>) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
  return (
    <section className="ws-card" aria-labelledby="list-upload">
      <h2 id="list-upload" className="ws-card__title">Subir la lista</h2>
      <Form method="post" encType="multipart/form-data" className="ws-form">
        <input type="hidden" name="proveedorId" value={supplierId} />
        <label className="ws-field">
          <span className="ws-field__label">Archivo (Excel .xlsx o CSV, hasta 5 MB)</span>
          <span className="ws-field__control">
            <input type="file" name="archivo" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Fecha de la lista</span>
          <span className="ws-field__control"><input type="date" name="listaFecha" defaultValue={today} max={today} /></span>
        </label>
        {preview && (
          <>
            <p className="ws-meta"><span>{preview.archivoNombre} · {preview.renglones} renglones</span></p>
            <div className="ws-price-list__columns">
              {PRICE_LIST_FIELDS.map((field) => (
                <label key={field.key} className="ws-field">
                  <span className="ws-field__label">{field.label}{field.required ? '' : ' (opcional)'}</span>
                  <span className="ws-field__control">
                    <select name={`col_${field.key}`} defaultValue={preview.columnas[field.key] ?? ''}>
                      <option value="">{field.required ? 'Elegí la columna' : 'No está'}</option>
                      {preview.encabezados.map((h, i) => (
                        <option key={i} value={i}>{columnLetter(i)} · {h || '(sin título)'}</option>
                      ))}
                    </select>
                  </span>
                </label>
              ))}
            </div>
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>{preview.encabezados.map((h, i) => <th key={i}>{columnLetter(i)} · {h}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.muestra.map((row, r) => (
                    <tr key={r}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="ws-ident__actions">
          {preview ? (
            <button className="ws-button ws-button--primary ws-button--auto" name="intent" value="create" disabled={busy}>
              {busy ? 'Leyendo…' : 'Leer la lista'}
            </button>
          ) : null}
          <button className={`ws-button ${preview ? 'ws-button--outline' : 'ws-button--primary'} ws-button--auto`} name="intent" value="preview" disabled={busy}>
            <FileSpreadsheet size={16} aria-hidden="true" /> {preview ? 'Ver columnas de nuevo' : 'Ver columnas'}
          </button>
        </div>
      </Form>
    </section>
  );
}

function RecentLists({ supplierId, lists }: Readonly<{ supplierId: string; lists: PriceListSummary[] }>) {
  if (lists.length === 0) return null;
  return (
    <section className="ws-card" aria-labelledby="list-recent">
      <h2 id="list-recent" className="ws-card__title">Listas cargadas</h2>
      <ul className="ws-price-list__recent">
        {lists.map((l) => (
          <li key={l.id}>
            <span>
              <Link to={`/panel/compras/listas?p=${supplierId}&l=${l.id}`}>{l.archivoNombre}</Link> · lista del{' '}
              {l.listaFecha.split('-').reverse().join('/')} · {formatDateTime(l.createdAt)}
            </span>
            <b>{STATE_LABEL[l.estado]}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Review({
  list,
  supplierId,
  products,
  canEdit,
  busy,
}: Readonly<{ list: PriceList; supplierId: string; products: Array<{ id: string; nombre: string }>; canEdit: boolean; busy: boolean }>) {
  const groups = reviewGroups(list.renglones);
  const open = list.estado === 'REVISION' && canEdit;
  const [checking, setChecking] = useState(false);
  useEffect(() => setChecking(false), [list.pendientes, list.estado]);
  const hidden = (
    <>
      <input type="hidden" name="proveedorId" value={supplierId} />
      <input type="hidden" name="listaId" value={list.id} />
    </>
  );
  return (
    <>
      <section className="ws-card" aria-labelledby="list-summary">
        <h2 id="list-summary" className="ws-card__title">{list.archivoNombre}</h2>
        <p className="ws-meta">
          <span>{STATE_LABEL[list.estado]}</span>
          <span>Lista del {list.listaFecha.split('-').reverse().join('/')}</span>
          <span>{list.resumen.actualizados} cambian de costo</span>
          <span>{list.resumen.vinculados + list.pendientes} nuevos para este proveedor</span>
          <span>{list.resumen.sinEmparejar} sin emparejar</span>
          {list.omitidas.length > 0 && <span>{list.omitidas.length} filas sin leer</span>}
        </p>
        {list.estado === 'APLICADA' && list.resultado && <p className="ws-success-note">{appliedMessage(list.resultado)}</p>}
        {list.omitidas.length > 0 && (
          <p className="ws-field__hint">
            Filas sin leer: {list.omitidas.slice(0, 10).map((o) => `${o.fila} (${o.motivo.toLowerCase()})`).join(', ')}
            {list.omitidas.length > 10 ? ` y ${list.omitidas.length - 10} más` : ''}.
          </p>
        )}
        {open && (
          <>
            {list.pendientes > 0 && (
              <p className="ws-alert" role="alert">
                {list.pendientes === 1
                  ? 'Queda un producto sugerido por nombre: confirmalo o ignoralo para poder aplicar.'
                  : `Quedan ${list.pendientes} productos sugeridos por nombre: confirmalos o ignoralos para poder aplicar.`}
              </p>
            )}
            {checking ? (
              <div className="ws-scan__pending" aria-live="polite">
                <p>
                  Vas a cambiar {list.resumen.actualizados} costos y sumar {list.resumen.vinculados} productos a este proveedor. Los
                  precios de venta no cambian.
                </p>
                <div className="ws-ident__actions">
                  <Form method="post">
                    {hidden}
                    <button className="ws-button ws-button--primary ws-button--auto" name="intent" value="apply" disabled={busy}>Aplicar la lista</button>
                  </Form>
                  <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setChecking(false)}>Volver</button>
                </div>
              </div>
            ) : (
              <div className="ws-ident__actions">
                <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={() => setChecking(true)} disabled={busy || list.pendientes > 0}>
                  Aplicar
                </button>
                <Form method="post">
                  {hidden}
                  <button className="ws-button ws-button--ghost ws-button--auto" name="intent" value="discard" disabled={busy}>Descartar la lista</button>
                </Form>
              </div>
            )}
          </>
        )}
      </section>

      <RowGroup title="Cambian de costo" rows={groups.cambian} empty="Ningún costo cambia.">
        {(row) => {
          const change = rowChange(row);
          const big = change !== null && Math.abs(change) > BIG_CHANGE_PERCENT;
          return (
            <>
              <p className="ws-price-list__price">
                {formatMoney(row.costoAnterior)} → {formatMoney(row.costo)}
                {row.unidad ? <small> por {row.unidad}</small> : null}
                {change !== null && (
                  <small className={big ? 'ws-price-list__big' : undefined}> · {change > 0 ? '+' : ''}{String(change).replace('.', ',')}%</small>
                )}
              </p>
              {open && <IgnoreRow row={row} hidden={hidden} busy={busy} />}
            </>
          );
        }}
      </RowGroup>

      <RowGroup title="Nuevos para este proveedor" rows={groups.nuevos} empty="No hay productos nuevos para este proveedor.">
        {(row) => (
          <>
            <p className="ws-price-list__price">{formatMoney(row.costo)}</p>
            {row.accion === 'SUGERIDO' && open ? (
              <div className="ws-price-list__order">
                <Form method="post" className="ws-price-list__order">
                  {hidden}
                  <input type="hidden" name="fila" value={row.fila} />
                  <label className="ws-field">
                    <span className="ws-field__label">¿Es este producto?</span>
                    <span className="ws-field__control">
                      <select name="productoId" defaultValue={row.productoId ?? ''}>
                        {row.sugerencias.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                      </select>
                    </span>
                  </label>
                  <button className="ws-button ws-button--primary ws-button--auto" name="intent" value="decide" disabled={busy}>Confirmar</button>
                </Form>
                <IgnoreRow row={row} hidden={hidden} busy={busy} />
              </div>
            ) : (
              open && <IgnoreRow row={row} hidden={hidden} busy={busy} />
            )}
          </>
        )}
      </RowGroup>

      <RowGroup title="Sin emparejar" rows={groups.sinEmparejar} empty="Todos los renglones tienen producto.">
        {(row) => (
          <>
            <p className="ws-price-list__price">{formatMoney(row.costo)}</p>
            {open && (
              <div className="ws-price-list__order">
                <Form method="post" className="ws-price-list__order">
                  {hidden}
                  <input type="hidden" name="fila" value={row.fila} />
                  <label className="ws-field">
                    <span className="ws-field__label">Es el producto</span>
                    <span className="ws-field__control">
                      <select name="productoId" defaultValue="" required>
                        <option value="" disabled>Elegí un producto</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                      </select>
                    </span>
                  </label>
                  <button className="ws-button ws-button--outline ws-button--auto" name="intent" value="decide" disabled={busy}>Usar</button>
                </Form>
                <IgnoreRow row={row} hidden={hidden} busy={busy} />
              </div>
            )}
          </>
        )}
      </RowGroup>

      {groups.ignorados.length > 0 && (
        <p className="ws-meta"><span>{groups.ignorados.length} renglones ignorados: no cambian nada.</span></p>
      )}
    </>
  );
}

function IgnoreRow({ row, hidden, busy }: Readonly<{ row: PriceListRow; hidden: React.ReactNode; busy: boolean }>) {
  return (
    <Form method="post">
      {hidden}
      <input type="hidden" name="fila" value={row.fila} />
      <input type="hidden" name="ignorar" value="1" />
      <button className="ws-button ws-button--ghost ws-button--auto" name="intent" value="decide" disabled={busy}>Ignorar</button>
    </Form>
  );
}

function RowGroup({
  title,
  rows,
  empty,
  children,
}: Readonly<{ title: string; rows: PriceListRow[]; empty: string; children: (row: PriceListRow) => React.ReactNode }>) {
  return (
    <section className="ws-card" aria-label={title}>
      <h2 className="ws-card__title">{title} ({rows.length})</h2>
      {rows.length === 0 ? (
        <p className="ws-meta">{empty}</p>
      ) : (
        <ul className="ws-price-list__rows">
          {rows.slice(0, ROWS_SHOWN).map((row) => (
            <li key={row.fila} className="ws-price-list__row">
              <div className="ws-price-list__head">
                <b>{row.codigo}</b>
                <span>{row.descripcion ?? ''}</span>
              </div>
              {row.producto && (
                <p className="ws-meta">
                  <span>{row.producto}</span>
                  {row.via && <span>{VIA_LABEL[row.via]}</span>}
                </p>
              )}
              {children(row)}
            </li>
          ))}
        </ul>
      )}
      {rows.length > ROWS_SHOWN && <p className="ws-field__hint">Y {rows.length - ROWS_SHOWN} renglones más con la misma acción.</p>}
    </section>
  );
}
