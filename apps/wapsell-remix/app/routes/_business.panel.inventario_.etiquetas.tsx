import { randomUUID } from 'node:crypto';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { useState } from 'react';
import { Barcode, Filter, Printer, QrCode, ScanLine, Tags } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import {
  IDENTIFICATION_FILTERS,
  PRINT_STATES,
  paperWidthFrom,
  printItemsFrom,
  type IdentificationList,
  type PrintJob,
  type PrintJobRow,
} from '~/utils/identification';
import { inventoryAbilities } from '~/utils/inventory';
import type { Page } from '~/utils/panel-list';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Etiquetas y QR · Inventario · Wapsell' }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const q = url.searchParams.get('q')?.trim() ?? '';
  const filtro = url.searchParams.get('filtro') ?? '';
  const pagina = url.searchParams.get('pagina') ?? '1';
  const params = new URLSearchParams({ pagina });
  if (q) params.set('search', q);
  if (filtro) params.set('filtro', filtro);
  const [list, prints] = await Promise.all([
    settle(apiRequest<IdentificationList>(token, `/catalogo/identificacion?${params}`)),
    settle(apiRequest<{ trabajos: PrintJobRow[] }>(token, '/catalogo/etiquetas/impresiones')),
  ]);
  // One key per form shown: a double submit or a retried request creates the job once.
  return data({ list, prints: prints?.trabajos.slice(0, 5) ?? [], q, filtro, printKey: randomUUID() });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  try {
    if (form.get('intent') === 'qr') {
      const productoId = String(form.get('productoId') ?? '');
      const result = await apiRequest<{ creado: boolean; qr: { codigo: string } }>(token, `/catalogo/productos/${encodeURIComponent(productoId)}/qr`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: result.creado ? `QR generado: ${result.qr.codigo}.` : `El producto ya tenía su QR: ${result.qr.codigo}.` });
    }
    const parsed = printItemsFrom(form);
    if (!parsed.ok) return fail(parsed.message);
    const job = await apiRequest<PrintJob>(token, '/catalogo/etiquetas/impresiones', {
      method: 'POST',
      body: JSON.stringify({
        anchoPapel: paperWidthFrom(form),
        claveIdempotencia: String(form.get('clave') ?? ''),
        impresora: String(form.get('impresora') ?? '').trim() || undefined,
        items: parsed.items,
      }),
    });
    return redirect(`/panel/inventario/etiquetas/imprimir/${job.id}`);
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/** §11 Vista 1 + Vista 3: which products are identified, and the labels to print for a selection. */
export default function LabelsPage() {
  const { list, prints, q, filtro, printKey } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const [picked, setPicked] = useState<Record<string, number>>({});
  const pickedIds = Object.keys(picked);
  const total = Object.values(picked).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);

  const page: Page<unknown> | null = list
    ? {
        rows: list.productos,
        page: list.pagina,
        pages: Math.max(1, Math.ceil(list.total / list.porPagina)),
        total: list.total,
        from: list.total === 0 ? 0 : (list.pagina - 1) * list.porPagina + 1,
        to: (list.pagina - 1) * list.porPagina + list.productos.length,
      }
    : null;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Etiquetas y QR"
        lead="Cada producto tiene su QR de Wapsell, aunque ya traiga código de barras. Elegí productos e imprimí sus etiquetas en la ticketera."
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/sesiones">
            <ScanLine size={16} aria-hidden="true" /> Inventario por escaneo
          </Link>
        }
      />
      {!list ? <p className="ws-alert" role="alert">No pudimos cargar los productos. Puede que tu rol no vea la mercadería.</p> : null}
      {list ? (
        <KpiCards
          label="Identificación de productos"
          items={[
            { icon: Tags, tone: 'blue', value: list.resumen.productos, label: 'Productos activos' },
            { icon: QrCode, tone: 'green', value: list.resumen.conQr, label: 'Con QR Wapsell', to: '?filtro=con-qr' },
            { icon: QrCode, tone: 'orange', value: list.resumen.sinQr, label: 'Sin QR Wapsell', to: '?filtro=sin-qr' },
            { icon: Barcode, tone: 'yellow', value: list.resumen.sinCodigoFabricante, label: 'Sin código de fabricante', to: '?filtro=sin-codigo' },
          ]}
        />
      ) : null}
      {result ? (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? undefined : 'alert'}>
          {result.message}
        </p>
      ) : null}
      {list ? (
        <div className="ws-workspace">
          <section className="ws-card ws-card--table" aria-labelledby="ident-title">
            <h2 id="ident-title" className="ws-card__title">Productos</h2>
            <FilterBar
              search={{ placeholder: 'Buscar por nombre, código o EAN', value: q }}
              selects={[{ name: 'filtro', label: 'Identificación', icon: Filter, value: filtro, options: [...IDENTIFICATION_FILTERS] }]}
            />
            {list.productos.length === 0 ? (
              <div className="ws-empty"><b>No hay productos con ese filtro.</b></div>
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table ws-table--list">
                  <thead>
                    <tr>
                      {can.adjust ? <th className="ws-table__pick"><span className="ws-sr-only">Elegir</span></th> : null}
                      <th>Producto</th>
                      <th>Código de fabricante</th>
                      <th>QR Wapsell</th>
                      {can.adjust ? <th className="is-num">Copias</th> : null}
                      <th><span className="ws-sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.productos.map((p) => {
                      const on = p.id in picked;
                      return (
                        <tr key={p.id} className={on ? 'is-selected' : undefined}>
                          {can.adjust ? (
                            <td className="ws-table__pick">
                              <input
                                type="checkbox"
                                form="print-form"
                                name="producto"
                                value={p.id}
                                checked={on}
                                aria-label={`Imprimir ${p.nombre}`}
                                onChange={(event) =>
                                  setPicked((current) => {
                                    const next = { ...current };
                                    if (event.target.checked) next[p.id] = 1;
                                    else delete next[p.id];
                                    return next;
                                  })
                                }
                              />
                            </td>
                          ) : null}
                          <td>
                            <Link className="ws-link" to={`/panel/inventario/etiquetas/${p.id}`}>{p.nombre}</Link>
                            <span className="ws-ident__code"> · {p.codigoInterno}</span>
                          </td>
                          <td>
                            {p.codigoBarras ? <span className="ws-ident__code">{p.codigoBarras}</span> : <span className="ws-sheet__none">—</span>}
                            {p.otrosCodigos > 0 ? <span className="ws-field__hint"> +{p.otrosCodigos} códigos</span> : null}
                          </td>
                          <td>{p.qr ? <span className="ws-ident__code">{p.qr.codigo}</span> : <StatusPill tone="warning">Sin QR</StatusPill>}</td>
                          {can.adjust ? (
                            <td className="is-num">
                              {on ? (
                                <input
                                  className="ws-copies"
                                  form="print-form"
                                  type="number"
                                  min={1}
                                  max={50}
                                  name={`copias-${p.id}`}
                                  value={picked[p.id]}
                                  aria-label={`Copias de ${p.nombre}`}
                                  onChange={(event) => setPicked((current) => ({ ...current, [p.id]: Number(event.target.value) }))}
                                />
                              ) : null}
                            </td>
                          ) : null}
                          <td>
                            {can.adjust && !p.qr ? (
                              <Form method="post">
                                <input type="hidden" name="productoId" value={p.id} />
                                <button className="ws-button ws-button--outline ws-button--auto" type="submit" name="intent" value="qr" disabled={busy}>
                                  Generar QR
                                </button>
                              </Form>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {page ? <Pagination page={page} noun="productos" /> : null}
              </div>
            )}
          </section>
          <aside className="ws-stack">
            {can.adjust ? (
              <Form method="post" id="print-form" className="ws-card" aria-labelledby="print-title">
                <input type="hidden" name="clave" value={printKey} />
                <h2 id="print-title" className="ws-card__title">Imprimir etiquetas</h2>
                <p className="ws-field__hint">
                  {pickedIds.length === 0
                    ? 'Tildá los productos de la lista. Los que no tienen QR lo reciben al imprimir; reimprimir nunca cambia el QR.'
                    : `${pickedIds.length} ${pickedIds.length === 1 ? 'producto' : 'productos'}, ${total} ${total === 1 ? 'etiqueta' : 'etiquetas'}.`}
                </p>
                <label className="ws-field">
                  <span className="ws-field__label">Ancho del papel</span>
                  <span className="ws-field__control">
                    <select name="anchoPapel" defaultValue="58">
                      <option value="58">58 mm</option>
                      <option value="80">80 mm</option>
                    </select>
                  </span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Ticketera (opcional)</span>
                  <span className="ws-field__control">
                    <input name="impresora" maxLength={120} placeholder="Ej.: Ticketera mostrador" />
                  </span>
                </label>
                <button className="ws-button ws-button--primary" type="submit" name="intent" value="imprimir" disabled={busy || pickedIds.length === 0}>
                  <Printer size={16} aria-hidden="true" /> Preparar impresión
                </button>
              </Form>
            ) : null}
            <section className="ws-card" aria-labelledby="prints-title">
              <h2 id="prints-title" className="ws-card__title">Últimas impresiones</h2>
              {prints.length === 0 ? (
                <p className="ws-field__hint">Todavía no imprimiste etiquetas.</p>
              ) : (
                <ul className="ws-list">
                  {prints.map((job) => (
                    <li key={job.id}>
                      <Link className="ws-link" to={`/panel/inventario/etiquetas/imprimir/${job.id}`}>
                        {new Date(job.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · {job.totalEtiquetas} etiquetas · {job.anchoPapel} mm
                      </Link>{' '}
                      <StatusPill tone={PRINT_STATES[job.estado].tone}>{PRINT_STATES[job.estado].label}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
