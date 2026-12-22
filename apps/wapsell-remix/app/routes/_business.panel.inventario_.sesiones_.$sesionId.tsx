import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useFetcher, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarClock, ClipboardCheck, Package, ScanLine } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { KpiCards, PageHeader, StatusPill } from '~/components/panel/PageParts';
import { CameraScanner } from '~/components/panel/InventoryScan';
import {
  READ_SOURCES,
  SESSION_STATES,
  UNKNOWN_CODE,
  attachBodyFrom,
  correctionBodyFrom,
  scanBodyFrom,
  scanMessage,
  signed,
  unknownReadFrom,
  type IdentificationList,
  type ScanResult,
  type SessionDetail,
  type UnknownRead,
} from '~/utils/identification';
import { signalRead, unlockFeedback } from '~/utils/scan-feedback';
import { inventoryAbilities } from '~/utils/inventory';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Contar · Inventario por escaneo · Wapsell' }];

/** A product the unknown code can be attached to (D-INVQR-09). */
export type Candidate = { id: string; nombre: string; codigoInterno: string };
const MAX_CANDIDATES = 8;

async function candidatesFor(token: string, buscar: string): Promise<Candidate[] | null> {
  if (buscar.length < 2) return [];
  const params = new URLSearchParams({ search: buscar, pagina: '1' });
  return apiRequest<IdentificationList>(token, `/catalogo/identificacion?${params}`)
    .then((list) => list.productos.slice(0, MAX_CANDIDATES).map(({ id, nombre, codigoInterno }) => ({ id, nombre, codigoInterno })))
    .catch(() => null);
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  // `?buscar=` is the product search of «Código nuevo» (D-INVQR-09), loaded by a fetcher.
  const buscar = new URL(request.url).searchParams.get('buscar')?.trim() ?? '';
  const [session, candidatos] = await Promise.all([
    apiRequest<SessionDetail>(token, `/inventario/sesiones/${encodeURIComponent(params.sesionId ?? '')}`).catch((error) => {
      if (error instanceof ApiError && error.status === 404) throw new Response('Inventario no encontrado', { status: 404 });
      throw error;
    }),
    candidatesFor(token, buscar),
  ]);
  return data({ session, buscar, candidatos });
}

export type ScanActionData = {
  ok: boolean;
  message: string;
  aviso?: string | null;
  intent?: string;
  /** D-INVQR-09: the code read belongs to no product; the screen offers to attach it. */
  desconocido?: UnknownRead;
};

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.sesionId ?? '');
  const intent = String(form.get('intent') ?? '');
  const fail = (message: string, status = 400) => data<ScanActionData>({ ok: false, message, intent }, { status });
  try {
    if (intent === 'leer') {
      const parsed = scanBodyFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      try {
        const result = await apiRequest<ScanResult>(token, `/inventario/sesiones/${id}/lecturas`, { method: 'POST', body: JSON.stringify(parsed.body) });
        return data<ScanActionData>({ ok: true, message: scanMessage(result), aviso: result.aviso, intent });
      } catch (error) {
        if (error instanceof ApiError && error.code === UNKNOWN_CODE) {
          return data<ScanActionData>(
            { ok: false, message: 'Ningún producto tiene este código. Si es de un producto tuyo, asocialo y se cuenta.', intent, desconocido: unknownReadFrom(form) },
            { status: 404 },
          );
        }
        throw error;
      }
    }
    if (intent === 'asociar') {
      // D-INVQR-09: attach the unknown code to the product chosen, then count the read.
      const attach = attachBodyFrom(form);
      const parsed = scanBodyFrom(form);
      if (!attach.ok) return fail(attach.message);
      if (!parsed.ok) return fail(parsed.message);
      try {
        await apiRequest(token, `/catalogo/productos/${attach.productoId}/identificadores`, { method: 'POST', body: JSON.stringify(attach.body) });
      } catch (error) {
        if (error instanceof ApiError) {
          return data<ScanActionData>({ ok: false, message: error.message, intent, desconocido: unknownReadFrom(form) }, { status: error.status });
        }
        throw error;
      }
      try {
        const result = await apiRequest<ScanResult>(token, `/inventario/sesiones/${id}/lecturas`, { method: 'POST', body: JSON.stringify(parsed.body) });
        return data<ScanActionData>({ ok: true, message: `Código asociado. ${scanMessage(result)}`, aviso: result.aviso, intent });
      } catch (error) {
        if (error instanceof ApiError) return fail(`El código quedó asociado, pero no se contó: ${error.message} Escanealo de nuevo.`, error.status);
        throw error;
      }
    }
    if (intent === 'corregir') {
      const parsed = correctionBodyFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      const result = await apiRequest<ScanResult>(token, `/inventario/sesiones/${id}/conteos/${parsed.conteoId}`, { method: 'PATCH', body: JSON.stringify(parsed.body) });
      return data<ScanActionData>({ ok: true, message: `Corregido: ${scanMessage(result)}`, intent });
    }
    if (intent === 'cerrar') {
      await apiRequest(token, `/inventario/sesiones/${id}/cerrar`, { method: 'POST' });
      return redirect(`/panel/inventario/sesiones/${id}/diferencias`);
    }
    if (intent === 'anular') {
      await apiRequest(token, `/inventario/sesiones/${id}/anular`, { method: 'POST' });
      return redirect('/panel/inventario/sesiones');
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const qty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });
const newKey = () => crypto.randomUUID();

/**
 * §11 Vista 4: the scanner. The 2D scanner gun types the code and an Enter into the code field;
 * the camera reads it; or the person types it. Each read adds one, or the quantity typed (§7.1),
 * and the person can correct a count before finishing.
 */
export default function InventoryScanPage() {
  const { session } = useLoaderData<typeof loader>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const scan = useFetcher<ScanActionData>();
  const fix = useFetcher<ScanActionData>();
  const finder = useFetcher<typeof loader>();
  const code = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState('LECTOR');
  const [quantity, setQuantity] = useState('');
  const [unknown, setUnknown] = useState<UnknownRead | null>(null);
  const [query, setQuery] = useState('');
  const open = session.estado === 'ABIERTA' && can.adjust;
  const state = SESSION_STATES[session.estado];
  const total = session.conteos.length;

  const read = (codigo: string, fuente: string) => {
    if (!codigo.trim()) return;
    scan.submit(
      { intent: 'leer', codigo, fuente, cantidad: quantity, clave: newKey() },
      { method: 'post' },
    );
  };

  const attach = (productoId: string) => {
    if (!unknown) return;
    scan.submit(
      { intent: 'asociar', productoId, codigo: unknown.codigo, fuente: unknown.fuente, cantidad: unknown.cantidad, clave: newKey() },
      { method: 'post' },
    );
  };

  const dismissUnknown = () => {
    setUnknown(null);
    setQuery('');
    code.current?.focus();
  };

  // After each read the field empties and keeps the focus, ready for the next one. A beep (and a
  // vibration on Android) says whether it counted (D-INVQR-11). An unknown code opens «Código nuevo».
  useEffect(() => {
    if (scan.state !== 'idle' || !scan.data) return;
    signalRead(scan.data.ok ? 'ok' : 'error');
    if (code.current) code.current.value = '';
    if (scan.data.ok) {
      setQuantity('');
      setUnknown(null);
      setQuery('');
    }
    if (scan.data.desconocido) {
      setUnknown(scan.data.desconocido);
      search.current?.focus();
      return;
    }
    code.current?.focus();
  }, [scan.state, scan.data]);

  // The product search of «Código nuevo», a moment after the person stops typing.
  useEffect(() => {
    if (!unknown || query.trim().length < 2) return;
    const timer = window.setTimeout(() => finder.load(`/panel/inventario/sesiones/${session.id}?buscar=${encodeURIComponent(query.trim())}`), 250);
    return () => window.clearTimeout(timer);
    // Only the typed text matters.
  }, [query, unknown, session.id]);

  const candidates = query.trim().length >= 2 && finder.data?.buscar === query.trim() ? finder.data.candidatos : undefined;

  return (
    // Browsers play sound only after a touch or a key press; the first one turns the beep on.
    <div className="ws-page ws-page--wide" onPointerDownCapture={unlockFeedback} onKeyDownCapture={unlockFeedback}>
      <PageHeader
        eyebrow="Inventario por escaneo"
        title={session.nota ?? 'Inventario'}
        lead={`${session.ubicacion.nombre} · empezado por ${session.creadaPor.nombre} el ${new Date(session.createdAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}. Contar no cambia el stock: los ajustes se aprueban al final.`}
        selectors={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/sesiones">
            <ArrowLeft size={16} aria-hidden="true" /> Inventarios
          </Link>
        }
      />
      <KpiCards
        label="Conteo"
        items={[
          { icon: Package, tone: 'blue', value: total, label: total === 1 ? 'Producto contado' : 'Productos contados' },
          { icon: ScanLine, tone: 'orange', value: session.lecturas.length >= 20 ? '20+' : session.lecturas.length, label: 'Lecturas' },
          { icon: ClipboardCheck, tone: 'green', value: state.label, label: 'Estado' },
          { icon: CalendarClock, tone: 'yellow', value: session.conteos.filter((c) => c.producto.controlaVencimiento).length, label: 'Con vencimiento (se ajustan por lote)' },
        ]}
      />
      {session.estado !== 'ABIERTA' ? (
        <p className="ws-notice">
          Este inventario no está abierto.{' '}
          <Link className="ws-link" to={`/panel/inventario/sesiones/${session.id}/diferencias`}>Ver las diferencias</Link>
        </p>
      ) : null}

      <div className="ws-workspace">
        <section className="ws-card ws-card--table" aria-labelledby="counts-title">
          <h2 id="counts-title" className="ws-card__title">Lo contado</h2>
          {session.conteos.length === 0 ? (
            <div className="ws-empty"><b>Escaneá el primer producto.</b></div>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="is-num">Contado</th>
                    <th><span className="ws-sr-only">Corregir</span></th>
                  </tr>
                </thead>
                <tbody>
                  {session.conteos.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.producto.nombre} <span className="ws-ident__code">· {c.producto.codigoInterno}</span>
                        {c.producto.controlaVencimiento ? <span className="ws-field__hint"> · se ajusta por lote</span> : null}
                      </td>
                      <td className="is-num">{qty(c.cantidadContada)}</td>
                      <td>
                        {open ? (
                          <details>
                            <summary className="ws-link">Corregir</summary>
                            <fix.Form
                              method="post"
                              className="ws-form ws-form--inline"
                              onSubmit={(event) => {
                                const input = event.currentTarget.elements.namedItem('clave') as HTMLInputElement;
                                input.value = newKey();
                              }}
                            >
                              <input type="hidden" name="intent" value="corregir" />
                              <input type="hidden" name="conteoId" value={c.id} />
                              <input type="hidden" name="clave" defaultValue="" />
                              <label className="ws-field">
                                <span className="ws-field__label">Cantidad correcta</span>
                                <span className="ws-field__control"><input name="cantidad" inputMode="decimal" required defaultValue={qty(c.cantidadContada)} /></span>
                              </label>
                              <label className="ws-field">
                                <span className="ws-field__label">Motivo</span>
                                <span className="ws-field__control"><input name="motivo" required maxLength={160} placeholder="Ej.: escaneé dos veces" /></span>
                              </label>
                              <button className="ws-button ws-button--secondary" type="submit" disabled={fix.state !== 'idle'}>Guardar</button>
                            </fix.Form>
                          </details>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {fix.data ? <p className={fix.data.ok ? 'ws-success-note' : 'ws-alert'} role={fix.data.ok ? undefined : 'alert'}>{fix.data.message}</p> : null}
        </section>

        <aside className="ws-stack">
          {open ? (
            <section className="ws-card" aria-labelledby="scan-title">
              <h2 id="scan-title" className="ws-card__title">Escanear</h2>
              <form
                className="ws-scan"
                onSubmit={(event) => {
                  event.preventDefault();
                  read(code.current?.value ?? '', source);
                }}
              >
                <div className="ws-scan__row">
                  <label className="ws-field">
                    <span className="ws-field__label">Código</span>
                    <span className="ws-field__control">
                      {/* A 2D scanner gun types here and presses Enter. */}
                      <input ref={code} name="codigo" autoFocus autoComplete="off" spellCheck={false} placeholder="Escaneá o escribí el código" />
                    </span>
                  </label>
                  <label className="ws-field ws-field--qty">
                    <span className="ws-field__label">Cantidad</span>
                    <span className="ws-field__control">
                      <input name="cantidad" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="1" />
                    </span>
                  </label>
                </div>
                <label className="ws-field">
                  <span className="ws-field__label">Leo con</span>
                  <span className="ws-field__control">
                    <select value={source} onChange={(event) => setSource(event.target.value)}>
                      {READ_SOURCES.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </span>
                </label>
                <button className="ws-button ws-button--primary" type="submit" disabled={scan.state !== 'idle'}>
                  <ScanLine size={16} aria-hidden="true" /> Sumar
                </button>
              </form>
              <CameraScanner onCode={(value) => read(value, 'CAMARA')} disabled={!open || scan.state !== 'idle'} />
              {unknown ? (
                <section className="ws-scan__pending" aria-labelledby="unknown-title">
                  <p id="unknown-title">
                    Código nuevo: <span className="ws-ident__code">{unknown.codigo}</span>
                  </p>
                  <p className="ws-field__hint">
                    {scan.data?.desconocido && scan.state === 'idle' ? scan.data.message : 'Ningún producto tiene este código.'}
                  </p>
                  <label className="ws-field">
                    <span className="ws-field__label">¿De qué producto es?</span>
                    <span className="ws-field__control">
                      <input
                        ref={search}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        autoComplete="off"
                        placeholder="Buscá por nombre o código interno"
                      />
                    </span>
                  </label>
                  {candidates === null ? <p className="ws-field__hint">No pudimos buscar productos. Probá de nuevo.</p> : null}
                  {candidates?.length === 0 ? <p className="ws-field__hint">No hay productos con ese nombre o código.</p> : null}
                  {candidates?.length ? (
                    <ul className="ws-scan__matches">
                      {candidates.map((p) => (
                        <li key={p.id}>
                          <span>
                            {p.nombre} <span className="ws-ident__code">· {p.codigoInterno}</span>
                          </span>
                          <button type="button" className="ws-button ws-button--secondary" onClick={() => attach(p.id)} disabled={scan.state !== 'idle'}>
                            Asociar y contar
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="ws-ident__actions">
                    <button type="button" className="ws-button ws-button--outline" onClick={dismissUnknown}>
                      Descartar
                    </button>
                  </div>
                </section>
              ) : null}
              {scan.data && !scan.data.desconocido ? (
                <p className={scan.data.ok ? 'ws-scan__last' : 'ws-alert'} role={scan.data.ok ? undefined : 'alert'} aria-live="polite">
                  {scan.data.message}
                </p>
              ) : null}
              {scan.data?.aviso ? <p className="ws-field__hint">{scan.data.aviso}</p> : null}
              <p className="ws-field__hint">Sin cantidad, cada lectura suma 1. Con cantidad, suma lo que escribas (una caja suma sus unidades).</p>
            </section>
          ) : null}
          <section className="ws-card" aria-labelledby="reads-title">
            <h2 id="reads-title" className="ws-card__title">Últimas lecturas</h2>
            {session.lecturas.length === 0 ? (
              <p className="ws-field__hint">Todavía no hay lecturas.</p>
            ) : (
              <ul className="ws-list">
                {session.lecturas.map((r) => (
                  <li key={r.id}>
                    {r.producto.nombre}: {signed(r.cantidad)} → {qty(r.cantidadResultante)}
                    {r.presentacion ? ` (${r.presentacion})` : ''}
                    {r.tipo === 'CORRECCION' ? ` · corrección: ${r.motivo}` : ''}
                    <span className="ws-field__hint"> · {r.usuario}, {new Date(r.createdAt).toLocaleTimeString('es-AR', { timeStyle: 'short' })}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {open ? (
            <section className="ws-card">
              <Form method="post" className="ws-stack">
                <p className="ws-field__hint">Al finalizar se toma el stock del sistema y ves las diferencias. Podés volver a contar antes de aprobar.</p>
                <button className="ws-button ws-button--secondary" type="submit" name="intent" value="cerrar" disabled={busy || total === 0}>
                  <ClipboardCheck size={16} aria-hidden="true" /> Finalizar conteo
                </button>
                <button
                  className="ws-button ws-button--outline"
                  type="submit"
                  name="intent"
                  value="anular"
                  disabled={busy}
                  onClick={(event) => {
                    if (!window.confirm('¿Anular este inventario? Lo contado se descarta y el stock no cambia.')) event.preventDefault();
                  }}
                >
                  Anular inventario
                </button>
              </Form>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
