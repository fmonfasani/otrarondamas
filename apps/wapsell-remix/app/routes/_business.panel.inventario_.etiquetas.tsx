import { randomUUID } from 'node:crypto';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { useState } from 'react';
import { Barcode, Printer, QrCode, ScanLine, Tags } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { MAX_PICKED, NothingFound, PagePicker, PickBar, PickedFields, usePicks } from '~/components/panel/ListPicks';
import { cardLink, cleared, filterQuery, hrefOf, isFiltered, pageOf, renamedAddress, searchQuery } from '~/utils/list-search';
import { forRole } from '~/utils/product-search';
import { LABEL_SEARCH, OLD_LABEL_NAMES } from '~/utils/product-views';
import {
  MAX_COPIES,
  PRINT_STATES,
  paperWidthFrom,
  printItemsFrom,
  type IdentificationList,
  type IdentificationRow,
  type PrintJob,
  type PrintJobRow,
} from '~/utils/identification';
import { inventoryAbilities } from '~/utils/inventory';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Etiquetas y QR · Inventario · Wapsell' }];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, OLD_LABEL_NAMES);
  if (moved) throw redirect(moved);
  const [list, prints] = await Promise.all([
    settle(apiRequest<IdentificationList>(token, `/catalogo/identificacion?${searchQuery(url.searchParams, LABEL_SEARCH)}`)),
    settle(apiRequest<{ trabajos: PrintJobRow[] }>(token, '/catalogo/etiquetas/impresiones')),
  ]);
  // One key per form shown: a double submit or a retried request creates the job once.
  return data({ list, prints: prints?.trabajos.slice(0, 5) ?? [], printKey: randomUUID() });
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
    // BR-SRC-011: «every result» is worked out again by the API with the same filters.
    if (form.get('todos') === '1') {
      const query = searchQuery(new URLSearchParams(String(form.get('filtros') ?? '')), LABEL_SEARCH);
      const all = await apiRequest<{ ids: string[]; total: number }>(token, `/catalogo/productos/buscar/ids?vista=etiquetas&${query}`);
      if (all.total > MAX_PICKED) {
        return fail(`Son ${all.total} productos y se imprimen hasta ${MAX_PICKED} por vez. Achicá la búsqueda con un filtro.`);
      }
      for (const id of all.ids) form.append('producto', id);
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
  const { list, prints, printKey } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user);
  const busy = useNavigation().state !== 'idle';
  const { params } = useListParams();
  const search = filterQuery(params, LABEL_SEARCH);
  const picks = usePicks(list?.filas.map((p) => p.id) ?? [], list?.total ?? 0, search, null);
  // Only what is not one copy.
  const [copies, setCopies] = useState<Record<string, number>>({});
  const copiesOf = (id: string) => copies[id] ?? 1;
  const total = picks.everything ? picks.count : picks.ids.reduce((sum, id) => sum + (Number.isFinite(copiesOf(id)) ? copiesOf(id) : 0), 0);
  const card = (key: string, value: string) => cardLink(params, LABEL_SEARCH, key, value);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Productos"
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
            { icon: Tags, tone: 'blue', value: list.tarjetas.activos, label: 'Productos activos', to: hrefOf(cleared(params, LABEL_SEARCH)) },
            { icon: QrCode, tone: 'green', value: list.tarjetas['qr:con'], label: 'Con QR Wapsell', ...card('qr', 'con') },
            { icon: QrCode, tone: 'orange', value: list.tarjetas['qr:sin'], label: 'Sin QR Wapsell', ...card('qr', 'sin') },
            { icon: Barcode, tone: 'yellow', value: list.tarjetas['codigo:sin'], label: 'Sin código de barras', ...card('codigo', 'sin') },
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
          <section className="ws-card" aria-label="Productos">
            <ListSearch
              definition={forRole(LABEL_SEARCH, list.opciones, params)}
              options={list.opciones}
              suggestions={list.sugerencias}
              total={list.total}
              picker={can.adjust && list.filas.length > 0 ? <PagePicker picks={picks} /> : null}
            />
            {list.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, LABEL_SEARCH) ? hrefOf(cleared(params, LABEL_SEARCH)) : null}>
                <b>Todavía no hay productos activos.</b>
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {list.filas.map((p) => (
                  <LabelRow
                    key={p.id}
                    product={p}
                    busy={busy}
                    picking={
                      can.adjust
                        ? {
                            on: picks.has(p.id),
                            toggle: () => picks.toggle(p.id),
                            // «Every result» prints one of each.
                            copies: picks.has(p.id) && !picks.everything ? copiesOf(p.id) : null,
                            setCopies: (n) => setCopies((now) => ({ ...now, [p.id]: n })),
                          }
                        : null
                    }
                  />
                ))}
              </ul>
            )}
            <Pagination page={pageOf(list)} noun={list.total === 1 ? 'producto' : 'productos'} />
            <PickBar picks={picks} total={list.total}>
              <button className="ws-button ws-button--primary ws-button--auto" type="submit" form="print-form" name="intent" value="imprimir" disabled={busy}>
                <Printer size={16} aria-hidden="true" /> Preparar impresión
              </button>
            </PickBar>
          </section>
          <aside className="ws-stack">
            {can.adjust ? (
              <Form method="post" id="print-form" className="ws-card" aria-labelledby="print-title">
                <input type="hidden" name="clave" value={printKey} />
                <PickedFields picks={picks} search={search} />
                {picks.everything ? null : picks.ids.map((id) => <input key={id} type="hidden" name={`copias-${id}`} value={copiesOf(id)} />)}
                <h2 id="print-title" className="ws-card__title">Imprimir etiquetas</h2>
                <p className="ws-field__hint">
                  {picks.count === 0
                    ? 'Tildá los productos de la lista. Los que no tienen QR lo reciben al imprimir; reimprimir nunca cambia el QR.'
                    : `${picks.count} ${picks.count === 1 ? 'producto' : 'productos'}, ${total} ${total === 1 ? 'etiqueta' : 'etiquetas'}.`}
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
                <button className="ws-button ws-button--primary" type="submit" name="intent" value="imprimir" disabled={busy || picks.count === 0}>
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

/** A product of the list: its codes, its QR (or the button that makes it) and how many labels. */
function LabelRow({
  product: p,
  busy,
  picking,
}: Readonly<{
  product: IdentificationRow;
  busy: boolean;
  picking: { on: boolean; toggle: () => void; copies: number | null; setCopies: (n: number) => void } | null;
}>) {
  return (
    <li className={`ws-hit__row${picking ? ' has-pick' : ''}`}>
      {picking && (
        <label className="ws-search__pick">
          <input type="checkbox" checked={picking.on} aria-label={`Imprimir ${p.nombre}`} onChange={picking.toggle} />
        </label>
      )}
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={`/panel/inventario/etiquetas/${p.id}`}>
          {p.nombre}
        </Link>
        <p className="ws-hit__meta">
          {[
            p.codigoInterno,
            p.marca,
            p.codigoBarras ? `barras ${p.codigoBarras}` : p.otrosCodigos > 0 ? null : 'sin código de barras',
            p.otrosCodigos > 0 ? `+${p.otrosCodigos} ${p.otrosCodigos === 1 ? 'código' : 'códigos'}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="ws-hit__marks">
          {p.qr ? <StatusPill tone="success">QR {p.qr.codigo}</StatusPill> : <StatusPill tone="warning">Sin QR</StatusPill>}
        </div>
      </div>
      <div className="ws-hit__figure">
        {picking && picking.copies !== null ? (
          <label className="ws-hit__copies">
            Copias
            <input
              className="ws-copies"
              type="number"
              min={1}
              max={MAX_COPIES}
              value={Number.isFinite(picking.copies) ? picking.copies : ''}
              aria-label={`Copias de ${p.nombre}`}
              onChange={(event) => picking.setCopies(event.target.value === '' ? Number.NaN : Number(event.target.value))}
            />
          </label>
        ) : picking && !p.qr ? (
          <Form method="post">
            <input type="hidden" name="productoId" value={p.id} />
            <button className="ws-button ws-button--outline ws-button--auto" type="submit" name="intent" value="qr" disabled={busy}>
              Generar QR
            </button>
          </Form>
        ) : null}
      </div>
    </li>
  );
}
