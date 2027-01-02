import type { ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { ExternalLink, X } from 'lucide-react';
import { StatusPill } from '~/components/panel/PageParts';
import { EarlierTerms, Field, ReasonFields, TermsFields, TermsSummary } from '~/components/red/AgreementParts';
import { type Agreement, agreementState, type Campaign, canEnd, type Deliverable, deliverableState, endText, extensionRange, formatDay, isMyTurn, kindLabel, type Metrics, salesText } from '~/utils/colaboraciones';
import { formatMoney } from '~/utils/format';

export interface PanelAgreement extends Agreement {
  alias: string | null;
  metricas: Metrics;
}
export const creatorName = (alias: string | null) => (alias ? `@${alias}` : 'Cuenta borrada');

/** An action that asks first: what it does, its fields and its button, folded under its name. */
export function Folded({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <details className="ws-creator-report">
      <summary>{title}</summary>
      {children}
    </details>
  );
}

/** A button that posts one action about `id`. */
export function Act({ intent, id, version, label, primary, busy }: Readonly<{ intent: string; id?: string; version?: number; label: string; primary?: boolean; busy: boolean }>) {
  return (
    <Form method="post" className="ws-inline-form" preventScrollReset>
      {id && <input type="hidden" name="id" value={id} />}
      {version && <input type="hidden" name="version" value={version} />}
      <button className={`ws-button ws-button--auto ${primary ? 'ws-button--primary' : 'ws-button--outline'}`} name="intent" value={intent} disabled={busy}>{label}</button>
    </Form>
  );
}

/** COL-V06 — one thing to publish: where it is, its link, and what the business may do with it. */
function DeliverableItem({ d, canReview, busy }: Readonly<{ d: Deliverable; canReview: boolean; busy: boolean }>) {
  const state = deliverableState(d.estado);
  return (
    <li className="ws-deliverable">
      <div className="ws-card__head">
        <b>{kindLabel(d.tipo)}</b>
        <span className="ws-pills">
          {d.tarde && <StatusPill tone="warning">Entregado tarde</StatusPill>}
          <StatusPill tone={state.tone}>{state.label}</StatusPill>
        </span>
      </div>
      <p>{d.descripcion}</p>
      <p className="ws-meta">Fecha límite: {formatDay(d.fechaLimite)}{d.extensiones > 0 ? ' (con más plazo)' : ''}</p>
      {d.evidenciaUrl && (
        <a className="ws-link" href={d.evidenciaUrl} target="_blank" rel="noopener noreferrer">
          Ver la publicación <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}
      {d.comentarioRevision && d.estado !== 'APROBADO' && <p className="ws-meta">Pediste: {d.comentarioRevision}</p>}
      {canReview && d.estado === 'ENVIADO' && (
        <>
          <Act intent="aprobar" id={d.id} label="Aprobar" primary busy={busy} />
          <Folded title="Pedir cambios">
            <Form method="post" className="ws-form" preventScrollReset>
              <input type="hidden" name="intent" value="pedir-cambios" />
              <input type="hidden" name="id" value={d.id} />
              <Field label="Qué tiene que cambiar">
                <textarea name="comentario" rows={3} required minLength={3} maxLength={500} />
              </Field>
              <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Pedir cambios</button>
            </Form>
          </Folded>
        </>
      )}
      {canReview && d.estado === 'VENCIDO' && d.extensiones === 0 && (
        <Folded title="Dar más plazo">
          <Form method="post" className="ws-form" preventScrollReset>
            <input type="hidden" name="intent" value="extender" />
            <input type="hidden" name="id" value={d.id} />
            <Field label="Nueva fecha límite" hint="Se puede una sola vez, hasta 30 días desde hoy.">
              <input type="date" name="nuevaFecha" required {...extensionRange()} />
            </Field>
            <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Dar más plazo</button>
          </Form>
        </Folded>
      )}
    </li>
  );
}

function EndForm({ a, intent, note, label, busy }: Readonly<{ a: PanelAgreement; intent: string; note: string; label: string; busy: boolean }>) {
  return (
    <Folded title={label}>
      <Form method="post" className="ws-form" preventScrollReset>
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="id" value={a.id} />
        <p className="ws-meta">{note}</p>
        <ReasonFields />
        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>{label}</button>
      </Form>
    </Folded>
  );
}

/** What the business may do with the agreement itself. */
function AgreementMoves({ a, campaign, busy }: Readonly<{ a: PanelAgreement; campaign: Campaign; busy: boolean }>) {
  if (a.estado === 'PROPUESTO') {
    return (
      <>
        {isMyTurn(a, 'COMERCIO') && (
          <>
            <Act intent="aceptar" id={a.id} version={a.version} label="Aceptar contrapropuesta" primary busy={busy} />
            <Folded title="Contraproponer">
              <Form method="post" className="ws-form" preventScrollReset>
                <input type="hidden" name="intent" value="contrapropuesta" />
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="version" value={a.version} />
                <TermsFields campaign={campaign} terms={a.terminos} />
                <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Enviar contrapropuesta</button>
              </Form>
            </Folded>
          </>
        )}
        <Folded title="Retirar la propuesta">
          <p className="ws-meta">El creador ya no la va a poder aceptar.</p>
          <Act intent="retirar" id={a.id} label="Retirar la propuesta" busy={busy} />
        </Folded>
      </>
    );
  }
  if (!canEnd(a)) return null;
  return (
    <>
      {a.estado === 'EN_CURSO' && a.entregables.some((d) => d.estado === 'VENCIDO') && (
        <EndForm a={a} intent="incumplido" label="Marcar incumplido" note="Termina el acuerdo porque el creador no entregó a tiempo. No se puede deshacer." busy={busy} />
      )}
      <EndForm a={a} intent="cancelar-acuerdo" label="Cancelar el acuerdo" note="Las ventas dejan de sumar a la campaña desde mañana. No se puede deshacer." busy={busy} />
    </>
  );
}

const AUTHORS = { COMERCIO: 'Tu negocio', CREADOR: 'El creador' };

/** SSD-COL-001 COL-V05 — one agreement: its terms, what it sold, what the creator publishes. */
export function CampaignAgreement({ a, campaign, canManage, canReview, busy, closeTo }: Readonly<{ a: PanelAgreement; campaign: Campaign; canManage: boolean; canReview: boolean; busy: boolean; closeTo: string }>) {
  const state = agreementState(a, 'COMERCIO');
  const ended = endText(a, 'COMERCIO');
  return (
    <aside className="ws-card ws-agreement" aria-labelledby="agreement-title">
      <div className="ws-card__head">
        <h2 id="agreement-title" className="ws-card__title">{creatorName(a.alias)}</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar" preventScrollReset>
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <div><StatusPill tone={state.tone}>{state.label}</StatusPill></div>
      {ended && <p className="ws-meta">{ended}</p>}
      <TermsSummary terms={a.terminos} />
      <p>
        <b>Vendió:</b>{' '}
        {a.metricas.medicion === 'ACTIVA' ? `${formatMoney(a.metricas.neto)} en ${salesText(a.metricas.ventas)}` : 'sin medición todavía'}
      </p>
      <EarlierTerms versions={a.versiones} authors={AUTHORS} />
      {canManage && a.alias && <Act intent="chat" id={a.id} label="Abrir chat" busy={busy} />}
      {canManage && <AgreementMoves key={`${a.estado}-${a.version}`} a={a} campaign={campaign} busy={busy} />}
      <h3 className="ws-card__title">Publicaciones</h3>
      <ul className="ws-batches">
        {a.entregables.map((d) => (
          <DeliverableItem key={`${d.id}-${d.estado}`} d={d} canReview={canReview && a.estado === 'EN_CURSO'} busy={busy} />
        ))}
      </ul>
    </aside>
  );
}
