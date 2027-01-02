import { randomUUID } from 'node:crypto';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PageHeader, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { formatDateTime } from '~/utils/format';
import {
  STEP_DONE,
  TRANSFER_STATES,
  differenceOf,
  historyText,
  isStep,
  pendingOf,
  quantity,
  receptionText,
  stepBodyFrom,
  type SentLot,
  type Transfer,
  type TransferItem,
  type TransferStep,
} from '~/utils/stock-transfers';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Transferencia · Wapsell' }];

/** SUC-V07: one transfer, and the step that is this person's. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const transfer = await apiRequest<Transfer>(token, `/inventario/transferencias/${encodeURIComponent(params.transferenciaId ?? '')}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) throw new Response('Transferencia no encontrada', { status: 404 });
    throw error;
  });
  return data({ transfer, clave: randomUUID() });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const fail = (message: string, status = 400) => data({ ok: false, message }, { status });
  const step = String(form.get('paso') ?? '');
  if (!isStep(step)) return fail('No entendimos qué querías hacer.');
  const parsed = stepBodyFrom(step, form);
  if (!parsed.ok) return fail(parsed.message);
  try {
    await apiRequest(token, `/inventario/transferencias/${encodeURIComponent(params.transferenciaId ?? '')}/${step}`, {
      method: 'POST',
      body: JSON.stringify(parsed.body),
    });
    return data({ ok: true, message: STEP_DONE[step] });
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

type FormProps = Readonly<{ transfer: Transfer; clave: string; busy: boolean }>;

/** A card with one step: the version that was read and the key go with it. */
function StepForm({
  step,
  title,
  button,
  confirm,
  outline,
  disabled,
  transfer,
  clave,
  busy,
  children,
}: FormProps &
  Readonly<{ step: TransferStep; title: string; button: string; confirm?: string; outline?: boolean; disabled?: boolean; children?: ReactNode }>) {
  return (
    <Form
      method="post"
      className="ws-card ws-form"
      aria-label={title}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <h2 className="ws-card__title">{title}</h2>
      <input type="hidden" name="paso" value={step} />
      <input type="hidden" name="version" value={transfer.version} />
      <input type="hidden" name="clave" value={clave} />
      {children}
      <button className={`ws-button ${outline ? 'ws-button--outline' : 'ws-button--primary'}`} type="submit" disabled={busy || disabled}>
        {button}
      </button>
    </Form>
  );
}

function Amount({
  name,
  label,
  value,
  onChange,
}: Readonly<{ name: string; label: string; value?: number; onChange?: (name: string, value: string) => void }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">
        <input
          name={name}
          inputMode="decimal"
          maxLength={12}
          defaultValue={value === undefined ? '' : String(value).replace('.', ',')}
          onChange={onChange ? (event) => onChange(name, event.currentTarget.value) : undefined}
        />
      </span>
    </label>
  );
}

function Reason({ required, hint }: Readonly<{ required?: boolean; hint?: string }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{required ? 'Motivo' : 'Motivo (opcional)'}</span>
      <span className="ws-field__control"><input name="motivo" required={required} maxLength={300} /></span>
      {hint ? <span className="ws-field__hint">{hint}</span> : null}
    </label>
  );
}

type Line = { item: TransferItem; lot: SentLot };
const lotText = ({ item, lot }: Line) =>
  `${item.nombre} · lote ${lot.numeroLote}${lot.vencimiento ? `, vence ${new Date(lot.vencimiento).toLocaleDateString('es-AR', { timeZone: 'UTC' })}` : ''}`;

function ApproveForm(props: FormProps) {
  return (
    <StepForm {...props} step="aprobar" title="Aprobar el pedido" button="Aprobar">
      <p className="ws-field__hint">Lo que apruebes queda reservado: nadie lo vende acá hasta que salga.</p>
      {props.transfer.items.map((item) => (
        <Amount key={item.id} name={`aprobado:${item.id}`} label={`${item.nombre} (pidieron ${quantity(item.solicitado)})`} value={item.solicitado} />
      ))}
    </StepForm>
  );
}

function ReceiveForm(props: FormProps) {
  const lines = props.transfer.items.flatMap((item) => item.lotes.map((lot) => ({ item, lot }))).filter(({ lot }) => pendingOf(lot) > 0);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const change = (name: string, value: string) => setTyped((current) => ({ ...current, [name]: value }));
  const sum = receptionText(lines.map(({ lot }) => lot), typed);
  return (
    <StepForm {...props} step="recibir" title="Recibir" button="Guardar lo recibido" disabled={!sum.ok}>
      <p className="ws-field__hint">Contá lo que llegó. Si una parte todavía viene en camino, anotá solo lo que llegó.</p>
      {lines.map((line) => (
        <fieldset key={line.lot.id} className="ws-transfer-lot">
          <legend>{lotText(line)}</legend>
          <div className="ws-transfer-lot__fields">
            <Amount name={`recibido:${line.lot.id}`} label={`Llegó bien (de ${quantity(pendingOf(line.lot))})`} value={pendingOf(line.lot)} onChange={change} />
            <Amount name={`daniado:${line.lot.id}`} label="Dañado" onChange={change} />
            <Amount name={`faltante:${line.lot.id}`} label="No llegó" onChange={change} />
          </div>
        </fieldset>
      ))}
      <output className={sum.ok ? undefined : 'ws-alert'}>{sum.text}</output>
      <Reason hint="Hace falta si algo llegó dañado o no llegó." />
    </StepForm>
  );
}

function ResolveForm(props: FormProps) {
  const lines = props.transfer.items.flatMap((item) => item.lotes.map((lot) => ({ item, lot }))).filter(({ lot }) => differenceOf(lot) > 0);
  return (
    <StepForm {...props} step="resolver" title="Resolver la diferencia" button="Cerrar la transferencia" confirm="¿Cerrar la transferencia? No se puede cambiar después.">
      {lines.map((line) => (
        <fieldset key={line.lot.id} className="ws-transfer-lot">
          <legend>{lotText(line)}</legend>
          <p className="ws-field__hint">
            Dañado: {quantity(line.lot.daniado)} · No llegó: {quantity(line.lot.faltante)}
          </p>
          <div className="ws-transfer-lot__fields">
            <Amount name={`perdido:${line.lot.id}`} label="Se perdió" value={differenceOf(line.lot)} />
            <Amount name={`aparecido:${line.lot.id}`} label={`Apareció en ${props.transfer.destino?.nombre}`} />
            <Amount name={`devuelto:${line.lot.id}`} label={`Volvió a ${props.transfer.origen?.nombre}`} />
          </div>
        </fieldset>
      ))}
      <Reason required />
    </StepForm>
  );
}

export default function TransferPage() {
  const { transfer, clave } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const state = TRANSFER_STATES[transfer.estado];
  const can = (step: TransferStep) => transfer.pasos.includes(step);
  // Another version is another form: what was typed over the old one goes away.
  const props = { transfer, clave, busy };
  const waiting = !['RECIBIDA', 'CERRADA', 'RECHAZADA', 'CANCELADA'].includes(transfer.estado);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Inventario · Transferencias"
        title={`#${transfer.numero} · ${transfer.origen?.nombre} → ${transfer.destino?.nombre}`}
        lead={transfer.nota ?? undefined}
        selectors={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
        selectorsLabel="Estado"
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/transferencias">
            <ArrowLeft size={16} aria-hidden="true" /> Transferencias
          </Link>
        }
      />
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}
      <div className="ws-workspace">
        <div className="ws-stack">
          <section className="ws-card ws-card--table" aria-labelledby="items-title">
            <h2 id="items-title" className="ws-card__title">Mercadería</h2>
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="is-num">Pedido</th>
                    <th className="is-num">Aprobado</th>
                    <th className="is-num">Enviado</th>
                    <th className="is-num">Recibido</th>
                    <th className="is-num">Dañado</th>
                    <th className="is-num">No llegó</th>
                  </tr>
                </thead>
                <tbody>
                  {transfer.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.nombre} <span className="ws-ident__code">· {item.codigoInterno}</span></td>
                      <td className="is-num">{quantity(item.solicitado)}</td>
                      <td className="is-num">{item.aprobado === null ? '—' : quantity(item.aprobado)}</td>
                      <td className="is-num">{quantity(item.despachado)}</td>
                      <td className="is-num">{quantity(item.recibido)}</td>
                      <td className="is-num">{quantity(item.daniado)}</td>
                      <td className="is-num">{quantity(item.faltante)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="ws-card" aria-labelledby="history-title">
            <h2 id="history-title" className="ws-card__title">Historial</h2>
            <ol className="ws-hit">
              {transfer.historial.map((event) => (
                <li key={event.id} className="ws-hit__row">
                  <div className="ws-hit__what">
                    <b>{historyText(event)}</b>
                    <p className="ws-hit__meta">
                      {event.usuario.nombre} · {formatDateTime(event.createdAt)}
                      {event.detalle?.motivo ? ` · ${event.detalle.motivo}` : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="ws-stack" key={transfer.version}>
          {can('aprobar') ? <ApproveForm {...props} /> : null}
          {can('despachar') ? (
            <StepForm {...props} step="despachar" title="Despachar" button="Despachar" confirm="¿Ya sale? La mercadería deja de estar en el stock de esta sucursal.">
              <p className="ws-field__hint">Al despachar sale del stock, primero lo que vence antes. Después no se cancela.</p>
            </StepForm>
          ) : null}
          {can('preparar') ? <StepForm {...props} step="preparar" title="Preparar" button="Empezar a preparar" outline /> : null}
          {can('recibir') ? <ReceiveForm {...props} /> : null}
          {can('resolver') ? <ResolveForm {...props} /> : null}
          {can('rechazar') ? (
            <StepForm {...props} step="rechazar" title="Rechazar" button="Rechazar el pedido" outline>
              <Reason required />
            </StepForm>
          ) : null}
          {can('cancelar') ? (
            <StepForm {...props} step="cancelar" title="Cancelar" button="Cancelar la transferencia" outline confirm="¿Cancelar la transferencia?">
              <Reason />
            </StepForm>
          ) : null}
          {waiting && transfer.pasos.length === 0 ? (
            <section className="ws-card"><p>El paso que sigue es de otra persona.</p></section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
