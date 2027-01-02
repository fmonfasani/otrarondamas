import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowLeft, Printer, QrCode } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';
import { IDENTIFIER_TYPES, PRINT_STATES, paperWidthFrom, type IdentificationDetail, type PrintJob } from '~/utils/identification';
import { inventoryAbilities, type Supplier } from '~/utils/inventory';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Identificación del producto · Wapsell' }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.productoId ?? '');
  const [detail, suppliers] = await Promise.all([
    settle(apiRequest<IdentificationDetail>(token, `/catalogo/identificacion/${id}`)),
    settle(apiRequest<Supplier[]>(token, '/proveedores')),
  ]);
  if (!detail) throw new Response('Producto no encontrado', { status: 404 });
  const qrImage = detail.qr ? await QRCode.toDataURL(detail.qr.url, { margin: 1, width: 280, errorCorrectionLevel: 'M' }) : null;
  return data({ detail, qrImage, suppliers: suppliers ?? [], printKey: randomUUID() });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.productoId ?? '');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  const intent = String(form.get('intent') ?? '');
  try {
    if (intent === 'qr') {
      const result = await apiRequest<{ creado: boolean; qr: { codigo: string } }>(token, `/catalogo/productos/${id}/qr`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: result.creado ? `QR generado: ${result.qr.codigo}.` : 'El producto ya tenía su QR.' });
    }
    if (intent === 'agregar') {
      const tipo = String(form.get('tipo') ?? '');
      const valor = String(form.get('valor') ?? '').trim();
      if (!valor) return fail('Escribí el código.');
      const proveedorId = tipo === 'PROVEEDOR' ? String(form.get('proveedorId') ?? '') || undefined : undefined;
      await apiRequest(token, `/catalogo/productos/${id}/identificadores`, { method: 'POST', body: JSON.stringify({ tipo, valor, proveedorId }) });
      return data<ActionData>({ ok: true, message: 'Código asociado al producto.' });
    }
    if (intent === 'desactivar') {
      const identifier = encodeURIComponent(String(form.get('identificadorId') ?? ''));
      await apiRequest(token, `/catalogo/productos/${id}/identificadores/${identifier}/desactivar`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: 'Código desactivado. Si era el QR, la próxima impresión lleva uno nuevo.' });
    }
    if (intent === 'imprimir') {
      const copias = Number(String(form.get('copias') ?? '1'));
      if (!Number.isInteger(copias) || copias < 1 || copias > 50) return fail('Las copias van de 1 a 50.');
      const job = await apiRequest<PrintJob>(token, '/catalogo/etiquetas/impresiones', {
        method: 'POST',
        body: JSON.stringify({ anchoPapel: paperWidthFrom(form), claveIdempotencia: String(form.get('clave') ?? ''), items: [{ productoId: params.productoId, copias }] }),
      });
      return redirect(`/panel/inventario/etiquetas/imprimir/${job.id}`);
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('es-AR') : '—');

/** §11 Vista 2: everything that identifies one product — its QR, its codes and its label prints. */
export default function ProductIdentificationPage() {
  const { detail, qrImage, suppliers, printKey } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const { producto } = detail;
  const active = detail.identificadores.filter((i) => i.activo);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Productos · Etiquetas y QR"
        title={producto.nombre}
        lead={`Código interno ${producto.codigoInterno}. El QR no cambia aunque cambies el nombre o el precio.`}
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/etiquetas">
            <ArrowLeft size={16} aria-hidden="true" /> Etiquetas
          </Link>
        }
      />
      {result ? (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? undefined : 'alert'}>
          {result.message}
        </p>
      ) : null}
      {!producto.activo ? <p className="ws-alert" role="alert">El producto está desactivado: su QR no abre la tienda y no se cuenta en inventarios.</p> : null}

      <div className="ws-workspace">
        <section className="ws-card" aria-labelledby="codes-title">
          <h2 id="codes-title" className="ws-card__title">Códigos del producto</h2>
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Código</th>
                  <th>Origen</th>
                  <th><span className="ws-sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Código interno</td>
                  <td className="ws-ident__code">{producto.codigoInterno}</td>
                  <td>Wapsell</td>
                  <td />
                </tr>
                {producto.codigoBarras ? (
                  <tr>
                    <td>Código de barras principal</td>
                    <td className="ws-ident__code">{producto.codigoBarras}</td>
                    <td>Fabricante</td>
                    <td><Link className="ws-link" to={`/panel/mercaderia/${producto.id}`}>Editar en Mercadería</Link></td>
                  </tr>
                ) : null}
                {detail.presentaciones.filter((p) => p.codigoBarras).map((p) => (
                  <tr key={p.id}>
                    <td>{p.nombre} (cuenta {p.factorConversion})</td>
                    <td className="ws-ident__code">{p.codigoBarras}</td>
                    <td>Presentación</td>
                    <td />
                  </tr>
                ))}
                {detail.codigosProveedor.map((c) => (
                  <tr key={`${c.proveedor.id}-${c.codigo}`}>
                    <td>Proveedor {c.proveedor.nombre}</td>
                    <td className="ws-ident__code">{c.codigo}</td>
                    <td>Compras</td>
                    <td />
                  </tr>
                ))}
                {active.map((i) => (
                  <tr key={i.id}>
                    <td>{i.nombreTipo === 'de proveedor' ? `Proveedor${i.Proveedor ? ` ${i.Proveedor.nombre}` : ''}` : i.nombreTipo === 'propio' ? 'Código propio' : i.nombreTipo}</td>
                    <td className="ws-ident__code">{i.valor}</td>
                    <td>{i.origen === 'FABRICANTE' ? 'Fabricante' : i.origen === 'PROVEEDOR' ? 'Proveedor' : 'Negocio'}</td>
                    <td>
                      {can.adjust ? (
                        <Form method="post">
                          <input type="hidden" name="identificadorId" value={i.id} />
                          <button className="ws-button ws-button--outline ws-button--auto" type="submit" name="intent" value="desactivar" disabled={busy}>
                            Desactivar
                          </button>
                        </Form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {can.adjust ? (
            <Form method="post" className="ws-form ws-form--inline" aria-label="Asociar un código">
              <label className="ws-field">
                <span className="ws-field__label">Tipo</span>
                <span className="ws-field__control">
                  <select name="tipo" defaultValue="EAN13">
                    {IDENTIFIER_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Código</span>
                <span className="ws-field__control">
                  <input name="valor" required maxLength={80} inputMode="text" placeholder="7790895000997" />
                </span>
              </label>
              {suppliers.length > 0 ? (
                <label className="ws-field">
                  <span className="ws-field__label">Proveedor (solo para código de proveedor)</span>
                  <span className="ws-field__control">
                    <select name="proveedorId" defaultValue="">
                      <option value="">Sin proveedor</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.nombre}</option>
                      ))}
                    </select>
                  </span>
                </label>
              ) : null}
              <button className="ws-button ws-button--secondary" type="submit" name="intent" value="agregar" disabled={busy}>
                Asociar código
              </button>
            </Form>
          ) : null}
          {detail.qrAnteriores.length > 0 ? (
            <p className="ws-field__hint">
              QR reemplazados (ya no se leen): {detail.qrAnteriores.map((q) => `${q.codigo} (${day(q.desactivadoAt)})`).join(', ')}.
            </p>
          ) : null}
        </section>

        <aside className="ws-stack">
          <section className="ws-card" aria-labelledby="qr-title">
            <h2 id="qr-title" className="ws-card__title">QR Wapsell</h2>
            {detail.qr && qrImage ? (
              <div className="ws-ident__qr">
                <img src={qrImage} alt={`QR de ${producto.nombre}`} />
                <div className="ws-stack">
                  <b className="ws-ident__code">{detail.qr.codigo}</b>
                  <a className="ws-link" href={qrImage} download={`${detail.qr.codigo}.png`}>Descargar QR</a>
                  {can.adjust ? (
                    <Form method="post">
                      <input type="hidden" name="identificadorId" value={detail.qr.identificadorId} />
                      <button className="ws-button ws-button--outline ws-button--auto" type="submit" name="intent" value="desactivar" disabled={busy}>
                        Reemplazar QR
                      </button>
                    </Form>
                  ) : null}
                </div>
              </div>
            ) : (
              <>
                <p className="ws-field__hint">Este producto todavía no tiene QR de Wapsell.</p>
                {can.adjust && producto.activo ? (
                  <Form method="post">
                    <button className="ws-button ws-button--primary" type="submit" name="intent" value="qr" disabled={busy}>
                      <QrCode size={16} aria-hidden="true" /> Generar QR
                    </button>
                  </Form>
                ) : null}
              </>
            )}
            {can.adjust && producto.activo ? (
              <Form method="post" className="ws-form ws-form--inline" aria-label="Imprimir etiquetas de este producto">
                <input type="hidden" name="clave" value={printKey} />
                <label className="ws-field">
                  <span className="ws-field__label">Copias</span>
                  <span className="ws-field__control"><input name="copias" type="number" min={1} max={50} defaultValue={1} /></span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Papel</span>
                  <span className="ws-field__control">
                    <select name="anchoPapel" defaultValue="58">
                      <option value="58">58 mm</option>
                      <option value="80">80 mm</option>
                    </select>
                  </span>
                </label>
                <button className="ws-button ws-button--secondary" type="submit" name="intent" value="imprimir" disabled={busy}>
                  <Printer size={16} aria-hidden="true" /> Imprimir
                </button>
              </Form>
            ) : null}
          </section>
          <section className="ws-card" aria-labelledby="history-title">
            <h2 id="history-title" className="ws-card__title">Historial de impresión</h2>
            {detail.impresiones.length === 0 ? (
              <p className="ws-field__hint">Todavía no se imprimieron etiquetas de este producto.</p>
            ) : (
              <ul className="ws-list">
                {detail.impresiones.map((job) => (
                  <li key={job.id}>
                    <Link className="ws-link" to={`/panel/inventario/etiquetas/imprimir/${job.id}`}>
                      {day(job.createdAt)} · {job.copias} {job.copias === 1 ? 'copia' : 'copias'} · {job.anchoPapel} mm
                    </Link>{' '}
                    <StatusPill tone={PRINT_STATES[job.estado].tone}>{PRINT_STATES[job.estado].label}</StatusPill>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
