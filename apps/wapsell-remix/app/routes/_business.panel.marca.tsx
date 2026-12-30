import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { parseFormData } from '@remix-run/form-data-parser';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSubmit } from 'react-router';
import { useState, type FormEvent } from 'react';
import { BrandMark } from '~/components/brand/BrandMark';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload, settle } from '~/services/api.server';
import { ColorMixer } from '~/components/panel/ColorMixer';
import { BrandAi } from '~/components/panel/BrandAi';
import { shrink } from '~/components/panel/ProductPhotos';
import type { BrandAiAnswer, LogoAiStatus } from '~/utils/logo-ia';
import {
  COVER_UPLOAD_MAX_BYTES,
  FOOTER_MAX,
  LOGO_TEXT_MAX,
  LOGO_UPLOAD_MAX_BYTES,
  panelCoverUrl,
  panelLogoUrl,
  customPalette,
  type BrandPanel,
  type GeneratedLogo,
  type LogoFill,
  type LogoLetters,
  type LogoShape,
} from '~/utils/marca';
import { FILL_LABELS, LETTER_LABELS, SHAPES } from '~/utils/logo-shapes';
import type { loader as businessLoader } from './_business';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Tu marca · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const brand = await apiRequest<BrandPanel>(token, '/negocio/marca');
  // Only the Owner draws logos; without an answer the page goes on without that part.
  const logoIa = brand.puedeEditar ? await settle(apiRequest<LogoAiStatus>(token, '/negocio/marca/logo-ia')) : null;
  return data({ ...brand, logoIa });
}

type ActionResult = { ok: boolean; message: string; intent: string; dibujos?: BrandAiAnswer };

/** The fields that came with a value; the API has its own default for the rest. */
const picked = (form: FormData, ...names: string[]) =>
  Object.fromEntries(names.flatMap((name) => (form.get(name) ? [[name, String(form.get(name))]] : [])));

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const multipart = (request.headers.get('Content-Type') ?? '').includes('multipart/form-data');
  const form = multipart
    ? await parseFormData(request, {
        maxFileSize: COVER_UPLOAD_MAX_BYTES + 512 * 1024,
        maxFiles: 1,
        maxTotalSize: COVER_UPLOAD_MAX_BYTES + 1024 * 1024,
      }).catch(() => null)
    : await request.formData();
  const intent = String(form?.get('intent') ?? 'upload');
  const answer = (ok: boolean, message: string) => data<ActionResult>({ ok, message, intent }, { status: ok ? 200 : 400 });
  if (!form) return answer(false, 'La imagen es muy pesada: el logo puede pesar hasta 2 MB y la portada hasta 5 MB.');
  try {
    if (intent === 'upload') {
      const file = form.get('archivo');
      if (!(file instanceof File) || file.size === 0) return answer(false, 'Elegí la imagen de tu logo.');
      if (file.size > LOGO_UPLOAD_MAX_BYTES) return answer(false, 'El logo puede pesar hasta 2 MB.');
      const upload = new FormData();
      upload.append('archivo', file, file.name || 'logo.png');
      await apiUpload(token, '/negocio/marca/logo', upload);
      return answer(true, 'Listo: tu logo ya está en la tienda.');
    }
    if (intent === 'cover') {
      const file = form.get('archivo');
      if (!(file instanceof File) || file.size === 0) return answer(false, 'Elegí la imagen de tu portada.');
      const upload = new FormData();
      upload.append('archivo', file, file.name || 'portada.jpg');
      await apiUpload(token, '/negocio/marca/portada', upload);
      return answer(true, 'Listo: tu portada ya está en Inicio.');
    }
    if (intent === 'remove-cover') {
      await apiRequest(token, '/negocio/marca/portada', { method: 'DELETE' });
      return answer(true, 'Sacamos la portada.');
    }
    if (intent === 'remove-logo') {
      await apiRequest(token, '/negocio/marca/logo', { method: 'DELETE' });
      return answer(true, 'Sacamos el logo. La tienda muestra tus iniciales.');
    }
    if (intent === 'logo-ia' || intent === 'portada-ia') {
      const dibujos = await apiRequest<BrandAiAnswer>(token, `/negocio/marca/${intent}`, {
        method: 'POST',
        body: JSON.stringify({ descripcion: String(form.get('descripcion') ?? ''), estilo: String(form.get('estilo') ?? ''), ...picked(form, 'forma', 'relleno') }),
      });
      return data<ActionResult>({ ok: true, message: '', intent, dibujos });
    }
    if (intent === 'generate') {
      await apiRequest(token, '/negocio/marca', {
        method: 'PATCH',
        body: JSON.stringify({
          logoGenerado: { texto: String(form.get('texto') ?? ''), forma: 'CIRCULO', ...picked(form, 'forma', 'relleno', 'letra', 'color') },
        }),
      });
      return answer(true, 'Listo: tu logo nuevo ya está en la tienda.');
    }
    if (intent === 'palette') {
      await apiRequest(token, '/negocio/marca', {
        method: 'PATCH',
        body: JSON.stringify({ paleta: String(form.get('paleta') ?? '') }),
      });
      return answer(true, 'Listo: tu tienda ya usa estos colores.');
    }
    if (intent === 'documents') {
      await apiRequest(token, '/negocio/marca', {
        method: 'PATCH',
        body: JSON.stringify({
          logoEnComprobantes: form.get('logoEnComprobantes') === 'true',
          contactoEnComprobantes: form.get('contactoEnComprobantes') === 'true',
          pie: String(form.get('pie') ?? '').slice(0, FOOTER_MAX),
        }),
      });
      return answer(true, 'Listo: tus comprobantes ya salen así.');
    }
    return answer(false, 'No entendimos qué querías cambiar.');
  } catch (error) {
    return answer(false, error instanceof ApiError ? error.message : 'No pudimos guardar. Probá de nuevo.');
  }
}

/** Photos from a phone weigh more than 5 MB: the longest side is brought down before sending. */
const COVER_MAX_SIDE = 2000;

/** Tu marca: the store's colors, its logo (uploaded or a simple generated one) and the receipts. */
export default function BrandPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const busy = useNavigation().state !== 'idle';
  const submit = useSubmit();
  const sendCover = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    const file = body.get('archivo');
    if (file instanceof File && file.size > 0) body.set('archivo', await shrink(file, COVER_MAX_SIDE), file.name);
    await submit(body, { method: 'post', encType: 'multipart/form-data' });
  };
  const nombre = layout?.user.empresaNombre ?? 'Tu negocio';

  const [paletteId, setPaletteId] = useState(data.paleta.id);
  const paletteFor = (id: string) => data.opciones.paletas.find((p) => p.id === id) ?? customPalette(id);
  const palette = paletteFor(paletteId) ?? data.paleta;
  const mixed = paletteId.startsWith('#');
  const generated = data.logo?.tipo === 'GENERADO' ? data.logo : null;
  const [text, setText] = useState(generated?.texto ?? data.opciones.iniciales);
  const [shape, setShape] = useState<LogoShape>(generated?.forma ?? 'CIRCULO');
  const [fill, setFill] = useState<LogoFill>(generated?.relleno ?? 'PLENO');
  const [letters, setLetters] = useState<LogoLetters>(generated?.letra ?? 'MODERNA');
  /** Empty: the logo follows the store. */
  const [logoColor, setLogoColor] = useState(generated?.color ?? '');
  const logoMixed = logoColor.startsWith('#');
  const logoPalette = paletteFor(logoColor) ?? palette;
  const mine: GeneratedLogo = { tipo: 'GENERADO', texto: text || '?', forma: shape, relleno: fill, letra: letters, colores: logoPalette };
  const uploadedSrc = data.logo?.tipo === 'IMAGEN' ? panelLogoUrl(data.logo.version) : null;
  const disabled = !data.puedeEditar || busy;
  // Each section says, under its own button, whether it was saved.
  const notice = (...intents: string[]) =>
    result && intents.includes(result.intent) ? <ResultNote ok={result.ok} message={result.message} /> : null;

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Ajustes · Tu marca"
        title="Una tienda que se ve como tu negocio."
        lead="Elegí tus colores, poné tu logo y tu portada, y decidí qué llevan tus comprobantes."
      />

      {!data.puedeEditar && <p className="ws-meta">Solo el Owner cambia la marca del negocio.</p>}

      <div className="ws-brand">
        <div className="ws-brand__forms">
          <section className="ws-card" aria-labelledby="brand-colors">
            <h2 id="brand-colors" className="ws-card__title">Colores</h2>
            <p className="ws-meta">Elegí una paleta o mezclá tu color. Cuidamos que todo se lea bien, en el celular y en la computadora.</p>
            <Form method="post">
              <input type="hidden" name="intent" value="palette" />
              <fieldset className="ws-brand__palettes" disabled={disabled}>
                <legend className="ws-sr-only">Paleta de la tienda</legend>
                {data.opciones.paletas.map((p) => (
                  <label key={p.id} className={`ws-brand__swatch${p.id === paletteId ? ' is-on' : ''}`}>
                    <input
                      type="radio"
                      name="paleta"
                      value={p.id}
                      checked={p.id === paletteId}
                      onChange={() => setPaletteId(p.id)}
                    />
                    <span style={{ background: p.primario }} aria-hidden="true" />
                    {p.nombre}
                  </label>
                ))}
                <label className={`ws-brand__swatch${mixed ? ' is-on' : ''}`}>
                  <input type="radio" name="paleta" value={mixed ? paletteId : palette.primario} checked={mixed} onChange={() => setPaletteId(palette.primario)} />
                  <span className={mixed ? undefined : 'ws-brand__any'} style={mixed ? { background: palette.primario } : undefined} aria-hidden="true" />
                  Tu color
                </label>
              </fieldset>
              {mixed && data.puedeEditar && <ColorMixer value={paletteId} onChange={setPaletteId} />}
              {data.puedeEditar && (
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
                  Guardar cambios
                </button>
              )}
              {notice('palette')}
            </Form>
          </section>

          <section className="ws-card" aria-labelledby="brand-logo">
            <h2 id="brand-logo" className="ws-card__title">Logo</h2>
            <p className="ws-meta">Subí el logo que ya tenés, armá uno con tus iniciales o creá uno con IA.</p>

            <Form method="post" encType="multipart/form-data" className="ws-brand__row">
              <input type="hidden" name="intent" value="upload" />
              <label className="ws-field">
                <span className="ws-field__label">Tu logo (JPG, PNG o WebP, hasta 2 MB)</span>
                <span className="ws-field__control">
                  <input type="file" name="archivo" accept="image/jpeg,image/png,image/webp" disabled={disabled} required />
                </span>
              </label>
              {data.puedeEditar && (
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Subir logo</button>
              )}
            </Form>

            <p className="ws-brand__or"><span>o</span></p>

            <Form method="post">
              <input type="hidden" name="intent" value="generate" />
              <fieldset className="ws-settings-fields" disabled={disabled}>
                <label className="ws-field">
                  <span className="ws-field__label">Letras (hasta {LOGO_TEXT_MAX})</span>
                  <span className="ws-field__control">
                    <input
                      name="texto"
                      value={text}
                      onChange={(e) => setText(e.target.value.slice(0, LOGO_TEXT_MAX))}
                      maxLength={LOGO_TEXT_MAX}
                      required
                    />
                  </span>
                </label>
                <div className="ws-brand__shapes" role="radiogroup" aria-label="Forma del logo">
                  {data.opciones.formas.filter((f) => f in SHAPES).map((f) => (
                    <label key={f} className={`ws-brand__shape${f === shape ? ' is-on' : ''}`}>
                      <input type="radio" name="forma" value={f} checked={f === shape} onChange={() => setShape(f)} />
                      <BrandMark logo={{ ...mine, forma: f }} paleta={palette} nombre={nombre} size={44} />
                      {SHAPES[f].nombre}
                    </label>
                  ))}
                </div>
                <div className="ws-brand__row">
                  <label className="ws-field">
                    <span className="ws-field__label">Relleno</span>
                    <span className="ws-field__control">
                      <select name="relleno" value={fill} onChange={(e) => setFill(e.target.value as LogoFill)}>
                        {Object.entries(FILL_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Letra</span>
                    <span className="ws-field__control">
                      <select name="letra" value={letters} onChange={(e) => setLetters(e.target.value as LogoLetters)}>
                        {Object.entries(LETTER_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Color del logo</span>
                    <span className="ws-field__control">
                      <select value={logoMixed ? 'propio' : logoColor} onChange={(e) => setLogoColor(e.target.value === 'propio' ? logoPalette.primario : e.target.value)}>
                        <option value="">El de tu tienda</option>
                        {data.opciones.paletas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                        <option value="propio">Otro color</option>
                      </select>
                    </span>
                  </label>
                </div>
                <input type="hidden" name="color" value={logoColor} />
                {logoMixed && <ColorMixer value={logoColor} onChange={setLogoColor} />}
              </fieldset>
              {data.puedeEditar && (
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy || !text.trim()}>
                  Usar este logo
                </button>
              )}
            </Form>
            {notice('upload', 'generate', 'remove-logo')}

            {data.logoIa?.disponible && (
              <>
                <p className="ws-brand__or"><span>o</span></p>
                <BrandAi kind="logo" status={data.logoIa} paleta={logoPalette} nombre={nombre} own={mine} />
              </>
            )}

            {data.logo && data.puedeEditar && (
              <Form method="post">
                <input type="hidden" name="intent" value="remove-logo" />
                <button className="ws-link" type="submit" disabled={busy}>Sacar el logo</button>
              </Form>
            )}
          </section>

          <section className="ws-card" aria-labelledby="brand-cover">
            <h2 id="brand-cover" className="ws-card__title">Portada</h2>
            <p className="ws-meta">Subí una foto ancha de tu local o de tus productos{data.logoIa?.disponible ? ', o creá una con IA' : ''}. La ve tu equipo arriba de todo, en Inicio.</p>
            {data.portada && <img className="ws-cover" src={panelCoverUrl(data.portada.version)} alt={`Portada de ${nombre}`} />}
            <Form method="post" encType="multipart/form-data" className="ws-brand__row" onSubmit={sendCover}>
              <input type="hidden" name="intent" value="cover" />
              <label className="ws-field">
                <span className="ws-field__label">{data.portada ? 'Cambiar la portada' : 'Tu portada'} (JPG, PNG o WebP)</span>
                <span className="ws-field__control">
                  <input type="file" name="archivo" accept="image/jpeg,image/png,image/webp" disabled={disabled} required />
                </span>
              </label>
              {data.puedeEditar && (
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Subir portada</button>
              )}
            </Form>
            {notice('cover', 'remove-cover')}
            {data.logoIa?.disponible && (
              <>
                <p className="ws-brand__or"><span>o</span></p>
                <BrandAi kind="cover" status={data.logoIa} paleta={palette} nombre={nombre} />
              </>
            )}
            {data.portada && data.puedeEditar && (
              <Form method="post">
                <input type="hidden" name="intent" value="remove-cover" />
                <button className="ws-link" type="submit" disabled={busy}>Sacar la portada</button>
              </Form>
            )}
          </section>

          <section className="ws-card" aria-labelledby="brand-products">
            <h2 id="brand-products" className="ws-card__title">Publicaciones</h2>
            <p className="ws-meta">Cómo se ven tus productos en la tienda: fondo, luz, sombra, efecto 3D, características y descripción.</p>
            <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/marca/publicaciones">Elegir el estilo</Link>
          </section>

          <section className="ws-card" aria-labelledby="brand-docs">
            <h2 id="brand-docs" className="ws-card__title">Comprobantes</h2>
            <p className="ws-meta">Lo que llevan los comprobantes de venta que imprimís o compartís. Todo es opcional.</p>
            <Form method="post">
              <input type="hidden" name="intent" value="documents" />
              <fieldset className="ws-settings-fields" disabled={disabled}>
                <label className="ws-check">
                  <input type="checkbox" name="logoEnComprobantes" value="true" defaultChecked={data.documentos.logoEnComprobantes} />
                  <span><b>Mostrar el logo</b><small>Arriba, junto al nombre del negocio.</small></span>
                </label>
                <label className="ws-check">
                  <input type="checkbox" name="contactoEnComprobantes" value="true" defaultChecked={data.documentos.contactoEnComprobantes} />
                  <span><b>Mostrar teléfono y dirección</b><small>Los de Ajustes.</small></span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Mensaje al pie (opcional)</span>
                  <span className="ws-field__control">
                    <textarea name="pie" defaultValue={data.documentos.pie} maxLength={FOOTER_MAX} rows={2} placeholder="¡Gracias por tu compra! Cambios dentro de los 10 días con este comprobante." />
                  </span>
                </label>
              </fieldset>
              {data.puedeEditar && (
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Guardar cambios</button>
              )}
              {notice('documents')}
            </Form>
            <p className="ws-meta">Facturas: llegan cuando Wapsell facture con ARCA; van a usar este mismo diseño.</p>
          </section>
        </div>

        <aside className="ws-brand__preview" aria-label="Vista previa de la tienda">
          <p className="ws-field__label">Así se ve tu tienda</p>
          <div className="ws-brand__store">
            <div className="ws-brand__store-head">
              <BrandMark
                logo={uploadedSrc ? data.logo : mine}
                paleta={palette}
                nombre={nombre}
                src={uploadedSrc}
                size={34}
              />
              <b>{nombre}</b>
            </div>
            <div className="ws-brand__store-hero" style={{ background: palette.suave }}>
              <span style={{ color: palette.primario }}>OFERTAS DE LA SEMANA</span>
              <button type="button" tabIndex={-1} style={{ background: palette.primario, color: palette.sobrePrimario }}>
                Ver catálogo
              </button>
            </div>
            <div className="ws-brand__store-cards">
              {['Yerba 1 kg', 'Café', 'Galletitas'].map((n) => (
                <div key={n}>
                  <i style={{ background: palette.suave }} />
                  <small>{n}</small>
                  <span style={{ background: palette.primario, color: palette.sobrePrimario }}>Agregar</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
