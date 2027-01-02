import QRCode from 'qrcode';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation } from 'react-router';
import type { CSSProperties } from 'react';
import { ArrowLeft, Printer, RotateCcw } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';
import { PRINT_STATES, labelsToPrint, qrSizeMm, type PrintJob } from '~/utils/identification';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Imprimir etiquetas · Wapsell' }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const job = await apiRequest<PrintJob>(token, `/catalogo/etiquetas/impresiones/${encodeURIComponent(params.trabajoId ?? '')}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) throw new Response('Impresión no encontrada', { status: 404 });
    throw error;
  });
  // One QR image per product (not per copy): the copies repeat it.
  const images: Record<string, string> = {};
  for (const label of job.etiquetas) {
    if (label.vigente) images[label.productoId] = await QRCode.toDataURL(label.qr.url, { margin: 1, width: 360, errorCorrectionLevel: 'M' });
  }
  return data({ job, images });
}

type ActionData = { ok: boolean; message: string };

/** §8.4: the printer side reports what it knows; with the browser, the person confirms the paper. */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.trabajoId ?? '');
  const intent = String(form.get('intent') ?? '');
  try {
    if (intent === 'reintentar') {
      await apiRequest(token, `/catalogo/etiquetas/impresiones/${id}/reintentar`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: 'Listo para imprimir de nuevo, con los mismos QR.' });
    }
    const estado = ['ENVIADO', 'COMPLETADO', 'FALLIDO'].find((value) => value === intent);
    if (!estado) return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
    await apiRequest(token, `/catalogo/etiquetas/impresiones/${id}/resultado`, {
      method: 'POST',
      body: JSON.stringify(estado === 'FALLIDO' ? { estado, error: String(form.get('error') ?? '').trim() || 'No salieron bien' } : { estado }),
    });
    const message = estado === 'COMPLETADO' ? 'Listo: quedó registrada como impresa.' : estado === 'FALLIDO' ? 'Quedó registrada como fallida. Podés reintentar.' : '';
    return data<ActionData>({ ok: true, message });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

/**
 * §8.3 Nivel 1 (browser): the labels laid out at the paper's width; «Imprimir» opens the print dialog,
 * where the person picks the ticketera. The browser cannot tell whether paper came out, so after
 * sending, the person says how it went (§8.4: sent is not printed).
 */
export default function PrintLabelsPage() {
  const { job, images } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const sent = useFetcher();
  const labels = labelsToPrint(job.etiquetas);
  const replaced = job.etiquetas.filter((label) => !label.vigente);
  const state = PRINT_STATES[job.estado];
  const style = { '--label-width': `${job.anchoPapel}mm`, '--label-qr': `${qrSizeMm(job.anchoPapel)}mm` } as CSSProperties;

  const print = () => {
    if (job.estado === 'CREADO') sent.submit({ intent: 'ENVIADO' }, { method: 'post' });
    window.print();
  };

  return (
    <div className="ws-page ws-page--wide ws-print-area">
      <PageHeader
        eyebrow="Productos · Etiquetas y QR"
        title={`Imprimir ${job.totalEtiquetas} ${job.totalEtiquetas === 1 ? 'etiqueta' : 'etiquetas'}`}
        lead={`Papel de ${job.anchoPapel} mm${job.impresora ? ` · ${job.impresora}` : ''}. En el diálogo de impresión elegí la ticketera, sin márgenes y a escala 100 %.`}
        action={
          <Link className="ws-button ws-button--outline ws-button--auto ws-no-print" to="/panel/inventario/etiquetas">
            <ArrowLeft size={16} aria-hidden="true" /> Etiquetas
          </Link>
        }
      />
      {result?.message ? (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? undefined : 'alert'}>{result.message}</p>
      ) : null}
      <div className="ws-workspace">
        <section className="ws-card" aria-labelledby="preview-title">
          <h2 id="preview-title" className="ws-card__title">Vista previa</h2>
          <div className="ws-labels" style={style}>
            {labels.map((label, index) => (
              <div className="ws-label" key={`${label.productoId}-${index}`}>
                <span className="ws-label__brand">WAPSELL</span>
                <span className="ws-label__name">{label.nombre}</span>
                <span className="ws-label__sku">SKU: {label.codigoInterno}</span>
                <img className="ws-label__qr" src={images[label.productoId]} alt={`QR ${label.qr.codigo}`} />
                <span className="ws-label__code">{label.qr.codigo}</span>
              </div>
            ))}
          </div>
        </section>
        <aside className="ws-stack ws-no-print">
          <section className="ws-card" aria-labelledby="job-title">
            <div className="ws-card__head">
              <h2 id="job-title" className="ws-card__title">Estado</h2>
              <StatusPill tone={state.tone}>{state.label}</StatusPill>
            </div>
            {job.error ? <p className="ws-field__hint">Último error: {job.error}</p> : null}
            {replaced.length > 0 ? (
              <p className="ws-alert" role="alert">
                {replaced.map((label) => label.nombre).join(', ')} cambió de QR después de preparar esta impresión: no se imprime. Preparala de nuevo desde Etiquetas.
              </p>
            ) : null}
            {job.estado === 'CREADO' || job.estado === 'ENVIADO' || job.estado === 'ACEPTADO' ? (
              <button className="ws-button ws-button--primary" type="button" onClick={print} disabled={labels.length === 0}>
                <Printer size={16} aria-hidden="true" /> Imprimir
              </button>
            ) : null}
            {job.estado === 'ENVIADO' || job.estado === 'ACEPTADO' ? (
              <Form method="post" className="ws-stack" aria-label="¿Salieron bien las etiquetas?">
                <p className="ws-field__hint">¿Salieron bien las etiquetas? La impresora no le avisa a Wapsell.</p>
                <div className="ws-ident__actions">
                  <button className="ws-button ws-button--secondary" type="submit" name="intent" value="COMPLETADO" disabled={busy}>Sí, salieron bien</button>
                  <button className="ws-button ws-button--outline" type="submit" name="intent" value="FALLIDO" disabled={busy}>No salieron</button>
                </div>
              </Form>
            ) : null}
            {job.estado === 'FALLIDO' || job.estado === 'COMPLETADO' ? (
              <Form method="post">
                <button className="ws-button ws-button--outline ws-button--auto" type="submit" name="intent" value="reintentar" disabled={busy}>
                  <RotateCcw size={16} aria-hidden="true" /> {job.estado === 'FALLIDO' ? 'Reintentar' : 'Imprimir de nuevo'}
                </button>
              </Form>
            ) : null}
            <p className="ws-field__hint">
              Intentos: {job.intentos}. Preparada por {job.creadoPor.nombre} el {new Date(job.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}.
            </p>
          </section>
          <section className="ws-card">
            <h2 className="ws-card__title">Consejos para la ticketera</h2>
            <ul className="ws-list">
              <li>El papel térmico común no es adhesivo: recortá por la línea punteada y usá un portaprecios o una funda.</li>
              <li>Si el QR sale borroso, probá con papel de 80 mm o limpiá el cabezal.</li>
              <li>Una pistola lectora tiene que ser 2D para leer QR.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
