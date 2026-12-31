import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { data, Form, Link, redirect, useActionData, useFetcher, useLoaderData, useNavigation, useSearchParams, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { panelPhotoSrc, type ProductPhoto } from '~/utils/catalog';
import { ADJUST_LEVELS, NEUTRAL, adjustStyle, isNeutral, sameLevels, signed, type AdjustLevel, type Ajuste } from '~/utils/photo-adjust';
import { backQuery, galleryHref } from '~/utils/photo-gallery';

export const handle = { pageHeader: true };

type AiStatus = { disponible: boolean; plan: string; cupo: number | null; usados: number };
type Suggestion = { ok: true; ajuste: Ajuste; explicacion: string; cupo: number | null; usados: number };
type Failure = { ok: false; message: string };

/** SSD-CAT-FOTO-001 FOTO-V04 — the photo to adjust, what is saved and how many AI suggestions are left. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const productId = encodeURIComponent(params.productoId ?? '');
  const [product, photos, ia] = await Promise.all([
    apiRequest<{ id: string; nombre: string }>(token, `/catalogo/productos/${productId}`),
    apiRequest<ProductPhoto[]>(token, `/catalogo/productos/${productId}/fotos`),
    apiRequest<AiStatus>(token, '/catalogo/fotos/ia').catch(() => null),
  ]);
  const photo = photos.find((p) => p.id === params.fotoId);
  if (!photo) throw new Response('No encontramos esa foto.', { status: 404 });
  return { product: { id: product.id, nombre: product.nombre }, photo, ia };
}

const numberOf = (form: FormData, key: AdjustLevel) => {
  const value = Number(form.get(key));
  return Number.isFinite(value) ? Math.round(value) : 0;
};

/**
 * «ia» asks for a suggestion (nothing is saved, BR-FOTO-009); «save» and «clear» change the photo
 * and come back to it in Fotos, with the same filters.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const url = `/catalogo/productos/${encodeURIComponent(params.productoId ?? '')}/fotos/${encodeURIComponent(params.fotoId ?? '')}`;
  try {
    if (intent === 'ia') {
      const answer = await apiRequest<Omit<Suggestion, 'ok'>>(token, `${url}/ajuste-ia`, { method: 'POST' });
      return data<Suggestion>({ ok: true, ...answer });
    }
    const updatedAt = String(form.get('updatedAt') ?? '');
    const back = String(form.get('volver') ?? '');
    if (intent === 'clear') {
      await apiRequest(token, url, { method: 'PATCH', body: JSON.stringify({ ajuste: null, ...(updatedAt ? { updatedAt } : {}) }) });
      return redirect(galleryHref(back, 'Listo: la foto se ve como era.', params.fotoId));
    }
    if (intent === 'save') {
      const fondo = String(form.get('fondoSugerido') ?? '');
      const ajuste = {
        brillo: numberOf(form, 'brillo'),
        contraste: numberOf(form, 'contraste'),
        saturacion: numberOf(form, 'saturacion'),
        calidez: numberOf(form, 'calidez'),
        fondoSugerido: fondo || null,
      };
      const ajusteOrigen = form.get('origen') === 'IA' ? 'IA' : 'MANUAL';
      await apiRequest(token, url, { method: 'PATCH', body: JSON.stringify({ ajuste, ajusteOrigen, ...(updatedAt ? { updatedAt } : {}) }) });
      return redirect(galleryHref(back, isNeutral(ajuste) ? 'Listo: la foto se ve como era.' : 'Listo: la tienda muestra la foto ajustada.', params.fotoId));
    }
  } catch (error) {
    if (error instanceof ApiError) return data<Failure>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
  return data<Failure>({ ok: false, message: 'No entendimos qué querías hacer.' }, { status: 400 });
}

/** «Te quedan 18 este mes» / «Sin límite en tu plan». */
function quotaText(ia: AiStatus) {
  if (ia.cupo === null) return 'Sin límite en tu plan.';
  const left = Math.max(0, ia.cupo - ia.usados);
  return left === 0 ? `Usaste los ${ia.cupo} ajustes con IA de este mes.` : `Te ${left === 1 ? 'queda 1' : `quedan ${left}`} este mes.`;
}

export default function AdjustPage() {
  const { product, photo, ia } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const ai = useFetcher<typeof action>();
  const [searchParams] = useSearchParams();
  const back = backQuery(searchParams.toString());
  const gallery = `/panel/mercaderia/fotos?${new URLSearchParams([...new URLSearchParams(back), ['f', photo.id]]).toString()}`;
  const [levels, setLevels] = useState<Ajuste>(photo.ajuste ?? NEUTRAL);
  const [suggested, setSuggested] = useState<Ajuste | null>(photo.ajusteOrigen === 'IA' ? (photo.ajuste ?? null) : null);
  const [why, setWhy] = useState<string | null>(null);
  const [status, setStatus] = useState(ia);
  const aiAnswer = ai.data;

  // A new suggestion fills the sliders; the person decides (BR-FOTO-009).
  useEffect(() => {
    if (!aiAnswer) return;
    if (aiAnswer.ok && 'ajuste' in aiAnswer) {
      setLevels(aiAnswer.ajuste);
      setSuggested(aiAnswer.ajuste);
      setWhy(aiAnswer.explicacion);
      setStatus((current) => (current ? { ...current, cupo: aiAnswer.cupo, usados: aiAnswer.usados } : current));
    }
  }, [aiAnswer]);

  const src = panelPhotoSrc(product.id, photo.id, 'tienda', photo.sinFondoAt);
  const busy = navigation.state !== 'idle';
  const asking = ai.state !== 'idle';
  const fromAi = suggested !== null && sameLevels(levels, suggested);
  const noneLeft = status ? status.cupo !== null && status.usados >= status.cupo : true;
  const aiProblem = aiAnswer && !aiAnswer.ok && 'message' in aiAnswer ? aiAnswer.message : null;
  const set = (key: AdjustLevel, value: number) => setLevels((current) => ({ ...current, [key]: value }));

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader eyebrow="Gestión de Inventario · Fotos" title="Ajustar la foto" lead={`${product.nombre}: brillo, contraste, color y calidez. El archivo no cambia: la tienda aplica el ajuste al mostrarla.`} action={<Link to={gallery} className="ws-button ws-button--outline ws-button--auto">Volver a Fotos</Link>} />
      {result && !result.ok && 'message' in result ? <ResultNote ok={false} message={result.message} /> : null}
      <section className="ws-card ws-adjust">
        <div className="ws-adjust__pair">
          <figure>
            <img src={src} alt={`${product.nombre}: como está`} />
            <figcaption>Antes</figcaption>
          </figure>
          <figure>
            <img src={src} style={adjustStyle(levels)} alt={`${product.nombre}: con el ajuste`} />
            <figcaption>Después</figcaption>
          </figure>
        </div>
        <div className="ws-adjust__tools">
          <div className="ws-adjust__ai">
            <ai.Form method="post">
              <input type="hidden" name="intent" value="ia" />
              <button type="submit" className="ws-button ws-button--secondary ws-button--auto" disabled={asking || busy || !status?.disponible || noneLeft}>
                <Sparkles size={16} aria-hidden="true" /> {asking ? 'La IA está mirando la foto…' : 'Que la IA lo ajuste'}
              </button>
            </ai.Form>
            <p className="ws-gallery__meta">
              {status ? (status.disponible ? quotaText(status) : 'La IA no está disponible ahora.') : 'No pudimos ver tu cupo de IA.'} La IA solo elige los números; vos decidís si los usás.
            </p>
            {aiProblem ? <p className="ws-alert" role="alert">{aiProblem}</p> : null}
            {why && fromAi ? <p className="ws-adjust__why" role="status">{why}</p> : null}
            {levels.fondoSugerido ? (
              <p className="ws-gallery__meta">
                <span className="ws-adjust__swatch" style={{ background: levels.fondoSugerido }} aria-hidden="true" /> La IA sugiere este fondo ({levels.fondoSugerido}). Podés usarlo en <Link to="/panel/marca/publicaciones">Tu marca › Publicaciones</Link>.
              </p>
            ) : null}
          </div>
          <Form method="post" className="ws-adjust__form">
            <input type="hidden" name="intent" value="save" />
            <input type="hidden" name="volver" value={back} />
            <input type="hidden" name="updatedAt" value={photo.updatedAt ?? ''} />
            <input type="hidden" name="origen" value={fromAi ? 'IA' : 'MANUAL'} />
            <input type="hidden" name="fondoSugerido" value={levels.fondoSugerido ?? ''} />
            {ADJUST_LEVELS.map(({ key, label, max, less, more }) => (
              <label key={key} className="ws-field">
                <span>
                  {label}: {signed(levels[key])}
                </span>
                <input type="range" name={key} min={-max} max={max} step={1} value={levels[key]} onChange={(event) => set(key, Number(event.currentTarget.value))} aria-valuetext={`${signed(levels[key])} (${levels[key] < 0 ? less : levels[key] > 0 ? more : 'sin cambio'})`} />
                <span className="ws-adjust__ends" aria-hidden="true">
                  <span>{less}</span>
                  <span>{more}</span>
                </span>
              </label>
            ))}
            <div className="ws-eraser__row">
              <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>
                {busy ? 'Guardando…' : 'Usar este ajuste'}
              </button>
              <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={() => setLevels({ ...NEUTRAL, fondoSugerido: levels.fondoSugerido })} disabled={busy || isNeutral(levels)}>
                Volver a cero
              </button>
              <Link to={gallery} className="ws-button ws-button--outline ws-button--auto">Cancelar</Link>
            </div>
          </Form>
          {photo.ajuste ? (
            <Form method="post">
              <input type="hidden" name="intent" value="clear" />
              <input type="hidden" name="volver" value={back} />
              <input type="hidden" name="updatedAt" value={photo.updatedAt ?? ''} />
              <button type="submit" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Quitar el ajuste guardado</button>
            </Form>
          ) : null}
        </div>
      </section>
    </div>
  );
}
