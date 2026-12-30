import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { Sparkles } from 'lucide-react';
import type { action as brandAction } from '~/routes/_business.panel.marca';
import { LOGO_BRIEF_MAX, LOGO_STYLES, logoFile, logosLeft, paintLogo, type LogoAiStatus, type LogoDrawing } from '~/utils/logo-ia';
import type { Palette } from '~/utils/marca';
import { ResultNote } from './PageParts';

const SIDE = 132;

function LogoPreview({ logo, paleta, nombre }: Readonly<{ logo: LogoDrawing; paleta: Palette; nombre: string | null }>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) paintLogo(ctx, SIDE * 2, logo, paleta, nombre);
  }, [logo, paleta, nombre]);
  return <canvas ref={ref} width={SIDE * 2} height={SIDE * 2} role="img" aria-label={logo.idea} />;
}

/**
 * OR-B4-069 — «Crear con IA»: the Owner says what they sell, picks a style and gets up to four
 * logos in the store's colors. Shows nothing when the server has no AI.
 */
export function LogoAi({ status, paleta, nombre }: Readonly<{ status: LogoAiStatus | null; paleta: Palette; nombre: string }>) {
  const creator = useFetcher<typeof brandAction>();
  const saver = useFetcher<typeof brandAction>();
  const [chosen, setChosen] = useState(0);
  const [withName, setWithName] = useState(true);
  const [failed, setFailed] = useState(false);
  const answer = creator.data;
  const options = answer?.logos?.opciones ?? [];
  useEffect(() => setChosen(0), [answer]);

  if (!status?.disponible) return null;

  const now = { ...status, usados: answer?.logos?.usados ?? status.usados };
  const spent = now.cupo !== null && now.usados >= now.cupo;
  const drawing = creator.state !== 'idle';
  const saving = saver.state !== 'idle';
  const text = withName ? nombre : null;

  const save = async () => {
    setFailed(false);
    const file = await logoFile(options[chosen], paleta, text);
    if (!file) return setFailed(true);
    const body = new FormData();
    body.set('intent', 'upload');
    body.set('archivo', file, 'logo.png');
    await saver.submit(body, { method: 'post', encType: 'multipart/form-data' });
  };

  return (
    <div className="ws-logo-ai">
      <h3 className="ws-field__label"><Sparkles size={16} aria-hidden="true" /> Crear con IA</h3>
      <creator.Form method="post">
        <input type="hidden" name="intent" value="logo-ia" />
        <fieldset className="ws-settings-fields" disabled={drawing || spent}>
          <label className="ws-field">
            <span className="ws-field__label">¿Qué vendés?</span>
            <span className="ws-field__control">
              <input name="descripcion" maxLength={LOGO_BRIEF_MAX} minLength={3} placeholder="Pan casero, facturas y tortas" required />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Estilo</span>
            <span className="ws-field__control">
              <select name="estilo" defaultValue="SIMPLE">
                {LOGO_STYLES.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </span>
          </label>
        </fieldset>
        <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={drawing || spent}>
          {drawing ? 'Dibujando…' : options.length > 0 ? 'Crear otros' : 'Crear logos'}
        </button>
      </creator.Form>
      <p className="ws-meta" role="status">
        {drawing ? 'Puede tardar hasta un minuto. No cierres esta pantalla.' : logosLeft(now)}
      </p>
      <p className="ws-meta">Lo que escribas acá se manda a Anthropic (Claude) para dibujar. El nombre de tu negocio no se manda.</p>
      {answer && !answer.ok && !drawing && <ResultNote ok={false} message={answer.message} />}

      {options.length > 0 && !drawing && (
        <>
          <div className="ws-logo-ai__options" role="radiogroup" aria-label="Elegí un logo">
            {options.map((logo, i) => (
              <label key={i} className={`ws-brand__shape${i === chosen ? ' is-on' : ''}`}>
                <input type="radio" name="logo-ia-opcion" checked={i === chosen} onChange={() => setChosen(i)} />
                <LogoPreview logo={logo} paleta={paleta} nombre={text} />
              </label>
            ))}
          </div>
          <label className="ws-check">
            <input type="checkbox" checked={withName} onChange={(e) => setWithName(e.target.checked)} />
            <span><b>Con el nombre del negocio</b><small>Sin el nombre, el dibujo se ve más grande.</small></span>
          </label>
          <button className="ws-button ws-button--primary ws-button--auto" type="button" onClick={save} disabled={saving}>
            {saving ? 'Guardando…' : 'Usar este logo'}
          </button>
          <p className="ws-meta">Si salís sin elegir, estos logos se pierden.</p>
        </>
      )}
      {failed && <ResultNote ok={false} message="No pudimos preparar la imagen. Probá de nuevo." />}
      {saver.data && !saving && <ResultNote ok={saver.data.ok} message={saver.data.message} />}
    </div>
  );
}
