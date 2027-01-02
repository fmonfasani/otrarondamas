import { useState } from 'react';
import { Form, Link } from 'react-router';
import { Plus, Trash2, X } from 'lucide-react';
import { Field, TermsFields } from '~/components/red/AgreementParts';
import { type Campaign, KINDS } from '~/utils/colaboraciones';

const MAX = 20;

/** What the creator will publish, from 1 to 20. */
function DeliverablesEditor({ campaign, today }: Readonly<{ campaign: Campaign; today: string }>) {
  const [{ keys, next }, setRows] = useState({ keys: [0], next: 1 });
  return (
    <fieldset className="ws-settings-fields">
      <legend className="ws-field__label">Publicaciones</legend>
      {keys.map((key, i) => (
        <div key={key} className="ws-deliverable" role="group" aria-label={`Publicación ${i + 1}`}>
          <div className="ws-card__head">
            <b>Publicación {i + 1}</b>
            {keys.length > 1 && (
              <button type="button" className="ws-icon-button" aria-label={`Quitar la publicación ${i + 1}`} onClick={() => setRows({ keys: keys.filter((k) => k !== key), next })}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <Field label="Tipo">
            <select name="tipo" defaultValue="POST">
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Qué tiene que mostrar">
            <input name="descripcion" required minLength={3} maxLength={300} placeholder="Un video probando el producto" autoComplete="off" />
          </Field>
          <Field label="Fecha límite">
            <input type="date" name="fechaLimite" required min={campaign.desde > today ? campaign.desde : today} max={campaign.hasta} />
          </Field>
        </div>
      ))}
      {keys.length < MAX && (
        <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setRows({ keys: [...keys, next], next: next + 1 })}>
          <Plus size={16} aria-hidden="true" />
          Agregar otra
        </button>
      )}
    </fieldset>
  );
}

/** SSD-COL-001 COL-V04 — proposes an agreement to a creator, who answers from their account. */
export function ProposeAgreement({ campaign, alias, creators, today, busy, closeTo }: Readonly<{ campaign: Campaign; alias: string; creators: Array<{ alias: string; nombre: string }>; today: string; busy: boolean; closeTo: string }>) {
  return (
    <aside className="ws-card" aria-labelledby="propose-title">
      <div className="ws-card__head">
        <h2 id="propose-title" className="ws-card__title">Proponer a un creador</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar" preventScrollReset>
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="proponer" />
        <Field
          label="Alias del creador"
          hint={<>Si no lo sabés, buscalo en <Link className="ws-link" to="/panel/creadores">Creadores</Link>.</>}
        >
          <input name="creadorAlias" defaultValue={alias} list="creators" placeholder="@juana.cocina" required maxLength={31} autoCapitalize="none" autoComplete="off" />
        </Field>
        <datalist id="creators">
          {creators.map((c) => (
            <option key={c.alias} value={`@${c.alias}`}>{c.nombre}</option>
          ))}
        </datalist>
        <TermsFields campaign={campaign} />
        <DeliverablesEditor campaign={campaign} today={today} />
        <button className="ws-button ws-button--primary" disabled={busy}>Enviar propuesta</button>
      </Form>
    </aside>
  );
}
