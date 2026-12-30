import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { Sparkles } from 'lucide-react';
import type { action as brandAction } from '~/routes/_business.panel.marca';
import {
  COVER_SIZE,
  LOGO_BRIEF_MAX,
  LOGO_SIZE,
  LOGO_STYLES,
  logosLeft,
  paintCover,
  paintLogo,
  paintedFile,
  type CoverDrawing,
  type LogoAiStatus,
  type LogoDrawing,
  type Size,
} from '~/utils/logo-ia';
import type { GeneratedLogo, Palette } from '~/utils/marca';
import { ResultNote } from './PageParts';

type Drawing = LogoDrawing | CoverDrawing;
type Paint = (ctx: CanvasRenderingContext2D, width: number) => void;

const KINDS = {
  logo: { ask: 'logo-ia', save: 'upload', size: LOGO_SIZE, create: 'Crear logos', pick: 'Elegí un logo', use: 'Usar este logo', lost: 'estos logos' },
  cover: { ask: 'portada-ia', save: 'cover', size: COVER_SIZE, create: 'Crear portadas', pick: 'Elegí una portada', use: 'Usar esta portada', lost: 'estas portadas' },
} as const;

function Preview({ paint, size, label }: Readonly<{ paint: Paint; size: Size; label: string }>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) paint(ctx, size.width);
  });
  return <canvas ref={ref} width={size.width} height={size.height} role="img" aria-label={label} />;
}

/**
 * OR-B4-069 and OR-B4-070 — «Crear con IA», for the logo and for the cover: the Owner says what
 * they sell, picks a style and gets up to four options in the store's colors. Shows nothing when
 * the server has no AI.
 */
export function BrandAi({
  kind,
  status,
  paleta,
  nombre,
  own,
}: Readonly<{
  kind: keyof typeof KINDS;
  status: LogoAiStatus | null;
  paleta: Palette;
  nombre: string;
  /** OR-B4-071 «Mejorar con IA»: the logo the Owner put together, to start from its shape. */
  own?: Pick<GeneratedLogo, 'texto' | 'forma' | 'relleno'>;
}>) {
  const words = KINDS[kind];
  const creator = useFetcher<typeof brandAction>();
  const saver = useFetcher<typeof brandAction>();
  const [chosen, setChosen] = useState(0);
  const [written, setWritten] = useState<'nombre' | 'letras' | 'nada'>('nombre');
  const [fromOwn, setFromOwn] = useState(false);
  const [failed, setFailed] = useState(false);
  const answer = creator.data;
  const options: Drawing[] = answer?.dibujos?.opciones ?? [];
  useEffect(() => setChosen(0), [answer]);

  if (!status?.disponible) return null;

  // The page reads it again after each request, so the logo and the cover say the same.
  const spent = status.cupo !== null && status.usados >= status.cupo;
  const drawing = creator.state !== 'idle';
  const saving = saver.state !== 'idle';
  const text = { nombre, letras: own?.texto ?? null, nada: null }[written];
  const painter =
    (option: Drawing): Paint =>
    (ctx, width) =>
      'forma' in option ? paintLogo(ctx, width, option, paleta, text) : paintCover(ctx, width, option, paleta, nombre);

  const save = async () => {
    setFailed(false);
    const file = await paintedFile(words.size, painter(options[chosen]));
    if (!file) return setFailed(true);
    const body = new FormData();
    body.set('intent', words.save);
    body.set('archivo', file, `${kind}.png`);
    await saver.submit(body, { method: 'post', encType: 'multipart/form-data' });
  };

  return (
    <div className={`ws-logo-ai ws-logo-ai--${kind}`}>
      <h3 className="ws-field__label"><Sparkles size={16} aria-hidden="true" /> Crear con IA</h3>
      <creator.Form method="post">
        <input type="hidden" name="intent" value={words.ask} />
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
        {own && (
          <label className="ws-check">
            <input type="checkbox" checked={fromOwn} onChange={(e) => setFromOwn(e.target.checked)} />
            <span><b>Mejorar el logo que armaste</b><small>Usa su forma y su relleno, y le suma un dibujo.</small></span>
          </label>
        )}
        {own && fromOwn && (
          <>
            <input type="hidden" name="forma" value={own.forma} />
            <input type="hidden" name="relleno" value={own.relleno} />
          </>
        )}
        <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={drawing || spent}>
          {drawing ? 'Dibujando…' : fromOwn ? 'Mejorar con IA' : words.create}
        </button>
      </creator.Form>
      <p className="ws-meta" role="status">
        {drawing ? 'Puede tardar hasta un minuto. No cierres esta pantalla.' : logosLeft(status)}
      </p>
      <p className="ws-meta">Lo que escribas acá se manda a Anthropic (Claude) para dibujar. El nombre de tu negocio no se manda.</p>
      {answer && !answer.ok && !drawing && <ResultNote ok={false} message={answer.message} />}

      {options.length > 0 && !drawing && (
        <>
          <div className="ws-logo-ai__options" role="radiogroup" aria-label={words.pick}>
            {options.map((option, i) => (
              <label key={i} className={`ws-brand__shape${i === chosen ? ' is-on' : ''}`}>
                <input type="radio" name={`${words.ask}-opcion`} checked={i === chosen} onChange={() => setChosen(i)} />
                <Preview paint={painter(option)} size={words.size} label={option.idea} />
              </label>
            ))}
          </div>
          {kind === 'logo' && (
            <label className="ws-field">
              <span className="ws-field__label">Texto debajo del dibujo</span>
              <span className="ws-field__control">
                <select value={written} onChange={(e) => setWritten(e.target.value as typeof written)}>
                  <option value="nombre">El nombre del negocio</option>
                  <option value="letras">Tus letras</option>
                  <option value="nada">Nada: el dibujo más grande</option>
                </select>
              </span>
            </label>
          )}
          <button className="ws-button ws-button--primary ws-button--auto" type="button" onClick={save} disabled={saving}>
            {saving ? 'Guardando…' : words.use}
          </button>
          <p className="ws-meta">Si salís sin elegir, {words.lost} se pierden.</p>
        </>
      )}
      {failed && <ResultNote ok={false} message="No pudimos preparar la imagen. Probá de nuevo." />}
      {saver.data && !saving && <ResultNote ok={saver.data.ok} message={saver.data.message} />}
    </div>
  );
}
