import { parseFormData } from '@remix-run/form-data-parser';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRevalidator } from 'react-router';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { declareTransfer, fetchCheckout, fetchStore } from '~/services/store.server';
import { formatMoney } from '~/utils/format';
import {
  amountToTransfer,
  cbuText,
  isCheckoutId,
  RECEIPT_MAX_BYTES,
  receiptProblem,
  transferStep,
  type CheckoutStatus,
  type TransferAccount,
  type TransferStep,
} from '~/utils/transferencia';
import checkoutStyles from '../styles/checkout.css?url';

export const links = () => [{ rel: 'stylesheet', href: checkoutStyles }];

export const meta: MetaFunction = () => [{ title: 'Pagar por transferencia · Wapsell' }];

/**
 * D-PAY-22..26 (SPEC-PAY-001 §37.5) — the customer pays their checkout by transfer: the amount, the
 * store's alias and CBU/CVU with buttons to copy them and a QR of the alias (it only carries the
 * alias: the customer's bank app reads it and the customer still confirms the amount), then «Ya
 * transferí» with the operation number and a photo of the receipt, both optional. Then it waits for
 * the store and updates by itself.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const checkoutId = params.checkoutId ?? '';
  if (!isCheckoutId(checkoutId)) throw new Response('Pedido no encontrado', { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return redirect(`/tienda/${slug}/cuenta?volver=transferencia:${checkoutId}`);
  const store = await fetchStore(slug).catch(() => null);
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  try {
    const checkout = await fetchCheckout(customer.jwt, slug, checkoutId);
    const qr = checkout.cuenta?.alias ? await QRCode.toDataURL(checkout.cuenta.alias, { margin: 1, width: 360 }) : null;
    return data({ store, customerName: customer.nombre, checkout, qr, now: Date.now() });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw new Response('Pedido no encontrado', { status: 404 });
    throw error;
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const checkoutId = params.checkoutId ?? '';
  if (!isCheckoutId(checkoutId)) return data({ ok: false, message: 'Pedido no encontrado' }, { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return redirect(`/tienda/${slug}/cuenta?volver=transferencia:${checkoutId}`);
  const form = await parseFormData(request, { maxFileSize: RECEIPT_MAX_BYTES, maxFiles: 1, maxTotalSize: RECEIPT_MAX_BYTES + 64 * 1024 }).catch(() => null);
  if (!form) return data({ ok: false, message: 'El comprobante puede pesar hasta 5 MB.' }, { status: 413 });
  const file = form.get('comprobante');
  const receipt = file instanceof File && file.size > 0 ? file : null;
  const problem = receiptProblem(receipt);
  if (problem) return data({ ok: false, message: problem }, { status: 400 });
  const upload = new FormData();
  const referencia = String(form.get('referencia') ?? '').trim().slice(0, 60);
  if (referencia) upload.append('referencia', referencia);
  if (receipt) upload.append('comprobante', receipt, receipt.name);
  try {
    await declareTransfer(customer.jwt, slug, checkoutId, upload);
    return data({ ok: true, message: '' });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function TransferPage() {
  const { store, customerName, checkout, qr, now } = useLoaderData<typeof loader>();
  const step = transferStep(checkout, now);
  const amount = amountToTransfer(checkout);
  useRefreshWhile(step.kind === 'esperando');

  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customerName} />
      <section className="transfer-page">
        <div className="transfer-amount">
          <span className="eyebrow">PAGO POR TRANSFERENCIA</span>
          <strong>{formatMoney(amount)}</strong>
          {Number(checkout.costoEnvio) > 0 ? <small>Incluye {formatMoney(Number(checkout.costoEnvio))} de envío.</small> : null}
        </div>
        {step.kind === 'pagar' ? (
          <PayStep cuenta={step.cuenta} minutos={step.minutos} amount={amount} qr={qr} />
        ) : (
          <TransferStatus step={step} store={store} checkout={checkout} />
        )}
      </section>
    </main>
  );
}

const minutesText = (minutos: number) => (minutos === 1 ? '1 minuto' : `${minutos} minutos`);

/** Where to transfer, and «Ya transferí». */
function PayStep({ cuenta, minutos, amount, qr }: Readonly<{ cuenta: TransferAccount; minutos: number; amount: number; qr: string | null }>) {
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  return (
    <>
      <p className="transfer-note">Transferí exactamente este monto desde tu banco o billetera. Tenés {minutesText(minutos)} para avisarnos.</p>
      <div className="transfer-card">
        {cuenta.alias ? <CopyRow label="Alias" value={cuenta.alias} /> : null}
        {cuenta.cbu ? <CopyRow label="CBU / CVU" value={cuenta.cbu} shown={cbuText(cuenta.cbu)} /> : null}
        <div className="transfer-row">
          <span><small>Titular</small><b>{cuenta.titular}</b></span>
        </div>
        <CopyRow label="Monto" value={amount.toFixed(2).replace(/\.00$/, '')} shown={formatMoney(amount)} />
        {qr ? (
          <figure className="transfer-qr">
            <img src={qr} alt={`Código QR con el alias ${cuenta.alias}`} />
            <figcaption className="transfer-note">Escanealo desde la app de tu banco: trae el alias. El monto lo ponés vos.</figcaption>
          </figure>
        ) : null}
      </div>
      <Form method="post" encType="multipart/form-data" className="transfer-form">
        <label>
          <span>Número de operación (opcional)</span>
          <input name="referencia" maxLength={60} autoComplete="off" placeholder="Ej.: 123456789" />
        </label>
        <label>
          <span>Foto del comprobante (opcional)</span>
          <input name="comprobante" type="file" accept="image/jpeg,image/png,image/webp" />
        </label>
        {result && !result.ok ? <output className="form-error">{result.message}</output> : null}
        <button className="submit-order" type="submit" disabled={navigation.state !== 'idle'}>
          {navigation.state === 'idle' ? 'Ya transferí' : 'Avisando…'}
        </button>
        <small className="transfer-note">Avisá solo cuando hayas transferido. El negocio revisa su cuenta y confirma tu pedido.</small>
      </Form>
    </>
  );
}

/** After «Ya transferí»: waiting for the store, confirmed, not found or lapsed. */
function TransferStatus({
  step,
  store,
  checkout,
}: Readonly<{ step: Exclude<TransferStep, { kind: 'pagar' }>; store: { nombre: string; slug: string }; checkout: CheckoutStatus }>) {
  const base = `/tienda/${store.slug}`;
  const chat = <Link to={`${base}/chat`}>Escribirle a {store.nombre}</Link>;
  if (step.kind === 'esperando') {
    return (
      <output className="transfer-status">
        <strong>Esperando que {store.nombre} confirme tu transferencia</strong>
        <span>Tiene {minutesText(step.minutos)} para confirmarla. Te guardamos los productos mientras tanto.</span>
        <small className="transfer-note">Esta página se actualiza sola.</small>
      </output>
    );
  }
  if (step.kind === 'pagado') {
    return (
      <output className="transfer-status">
        <strong>¡Listo! {store.nombre} confirmó tu transferencia</strong>
        <span>Tu pedido ya está en preparación.</span>
        <Link to={step.pedidoId ? `${base}/pedido/${step.pedidoId}` : `${base}/cuenta`}>Seguir mi pedido</Link>
      </output>
    );
  }
  if (step.kind === 'rechazada') {
    return (
      <output className="transfer-status">
        <strong>{store.nombre} no encontró tu transferencia</strong>
        <span>Si ya transferiste, escribile por el chat con el comprobante para resolverlo.</span>
        {chat}
      </output>
    );
  }
  if (step.kind === 'mercadopago') {
    return (
      <output className="transfer-status">
        <strong>Este pedido se paga con Mercado Pago</strong>
        <Link to={`${base}/pagar/${checkout.id}`}>Ir a pagar</Link>
      </output>
    );
  }
  const said = Boolean(checkout.avisadaAt);
  return (
    <output className="transfer-status">
      <strong>Este pedido venció</strong>
      <span>
        {said
          ? 'El negocio no llegó a confirmar tu transferencia a tiempo. Si ya transferiste, escribile por el chat con el comprobante.'
          : 'Pasaron 30 minutos sin pagar. Si todavía no transferiste, armá el pedido de nuevo.'}
      </span>
      {said ? chat : <Link to={`${base}?carrito=1`}>Volver a la tienda</Link>}
    </output>
  );
}

/** A value to copy: the alias, the CBU/CVU or the amount, as the customer types it in their bank. */
function CopyRow({ label, value, shown }: Readonly<{ label: string; value: string; shown?: string }>) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="transfer-row">
      <span><small>{label}</small><b>{shown ?? value}</b></span>
      <button
        type="button"
        className="transfer-copy"
        aria-label={`Copiar ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined);
        }}
      >
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

/** While the store has the transfer to confirm, read it again every 15 seconds. */
function useRefreshWhile(waiting: boolean) {
  const { revalidate, state } = useRevalidator();
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setInterval(() => {
      if (state === 'idle' && document.visibilityState === 'visible') void revalidate();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [waiting, revalidate, state]);
}
