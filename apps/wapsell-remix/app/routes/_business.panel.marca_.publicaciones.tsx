import { useState } from 'react';
import { data, Form, Link, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { ColorMixer } from '~/components/panel/ColorMixer';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { ProductAttributes, ProductDescription } from '~/components/store/Publication';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { fetchStoreCatalog } from '~/services/store.server';
import { formatMoney } from '~/utils/format';
import { customPalette, type BrandPanel } from '~/utils/marca';
import {
  ATTRIBUTE_LABELS,
  BACKDROP_LABELS,
  DEPTH_LABELS,
  DESCRIPTION_LABELS,
  LIGHT_LABELS,
  PHOTO_LABELS,
  PLAIN_STYLE,
  PRESETS,
  SHADOW_LABELS,
  pictureProps,
  presetOf,
  shadowOf,
  type ProductStyle,
} from '~/utils/publicacion';
import { isCutoutPhoto, storePhotoSrc } from '~/utils/store-browse';
import { adjustStyle, type Ajuste } from '~/utils/photo-adjust';

export const meta: MetaFunction = () => [{ title: 'Publicaciones · Wapsell' }];
export const handle = { pageHeader: true };

type Sample = { nombre: string; precio: string; foto: string | null; sinFondo?: boolean; ajuste?: Ajuste | null };
const EXAMPLES: Sample[] = [
  { nombre: 'Yerba 1 kg', precio: '4200', foto: null },
  { nombre: 'Café molido', precio: '6900', foto: null },
];
const EXAMPLE_ATTRIBUTES = [
  { nombre: 'Contenido', valor: '750 cc' },
  { nombre: 'Color', valor: 'Bordó' },
  { nombre: 'Origen', valor: 'Mendoza' },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [brand, business] = await Promise.all([
    apiRequest<BrandPanel>(token, '/negocio/marca'),
    settle(apiRequest<{ slug: string }>(token, '/negocio')),
  ]);
  // The preview uses what the store already shows; without photos there, examples.
  const listing = business ? await settle(fetchStoreCatalog(business.slug, new URLSearchParams())) : null;
  const productos = (listing?.productos ?? []).flatMap<Sample>((p) =>
    p.foto && business ? [{ nombre: p.nombre, precio: String(p.precio), foto: storePhotoSrc(business.slug, p.productoId, p.foto), sinFondo: isCutoutPhoto(p.foto), ajuste: p.fotoAjuste ?? null }] : [],
  );
  return data({ brand, productos: productos.slice(0, 4) });
}

const CHOICES = ['foto', 'fondo', 'luz', 'sombra', 'efecto3d', 'atributos', 'descripcion'] as const;

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const publicacion = {
    ...Object.fromEntries(CHOICES.map((name) => [name, String(form.get(name) ?? '')])),
    color: String(form.get('color') ?? '') || null,
    intensidad: Number(form.get('intensidad')),
  };
  try {
    await apiRequest(token, '/negocio/marca', { method: 'PATCH', body: JSON.stringify({ publicacion }) });
    return data({ ok: true, message: 'Listo: tus productos ya se ven así en la tienda.' });
  } catch (error) {
    return data({ ok: false, message: error instanceof ApiError ? error.message : 'No pudimos guardar. Probá de nuevo.' }, { status: 400 });
  }
}

function Choice<K extends string>({ label, value, options, onChange, disabled }: Readonly<{ label: string; value: K; options: Record<K, string>; onChange: (value: K) => void; disabled?: boolean }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">
        <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as K)}>
          {(Object.keys(options) as K[]).map((id) => <option key={id} value={id}>{options[id]}</option>)}
        </select>
      </span>
    </label>
  );
}

function Picture({ sample, props }: Readonly<{ sample: Sample; props: ReturnType<typeof pictureProps> }>) {
  return (
    <span {...props}>
      {sample.foto ? <img className={`product-photo${sample.sinFondo ? ' is-cutout' : ''}`} style={adjustStyle(sample.ajuste)} src={sample.foto} alt="" /> : <span className="product-initial">{sample.nombre.charAt(0)}</span>}
    </span>
  );
}

/** OR-B4-072 — how the store shows its products: a recommended style, and touch-ups within limits. */
export default function PublicationsPage() {
  const { brand, productos } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [style, setStyle] = useState<ProductStyle>(brand.publicacion ?? PLAIN_STYLE);
  const set = (change: Partial<ProductStyle>) => setStyle((current) => ({ ...current, ...change }));

  const paletteFor = (id: string | null) => (id ? (brand.opciones.paletas.find((p) => p.id === id) ?? customPalette(id)) : null);
  const mixed = style.color?.startsWith('#') ?? false;
  const shown: ProductStyle = { ...style, colores: paletteFor(style.color) };
  const preset = presetOf(style);
  const fills = style.foto === 'LLENA';
  const lifted = style.efecto3d !== 'NINGUNO';
  const samples = productos.length > 0 ? productos : EXAMPLES;
  const storeColors = { '--store-primary': brand.paleta.primario, '--store-on-primary': brand.paleta.sobrePrimario, '--store-soft': brand.paleta.suave } as React.CSSProperties;

  return (
    <div className="ws-page" style={storeColors}>
      <PageHeader
        eyebrow="Ajustes · Tu marca"
        title="Cómo se ven tus productos."
        lead="Elegí un estilo recomendado y retocalo si querés. Sale con los colores de tu tienda y es igual en todos los productos."
      />
      <p><Link className="ws-link" to="/panel/marca">← Volver a Tu marca</Link></p>
      {!brand.puedeEditar && <p className="ws-meta">Solo el Owner cambia la marca del negocio.</p>}

      <div className="ws-brand">
        <Form method="post" className="ws-brand__forms">
          {CHOICES.map((name) => <input key={name} type="hidden" name={name} value={name === 'sombra' ? shadowOf(style) : style[name]} />)}
          <input type="hidden" name="color" value={style.color ?? ''} />
          <input type="hidden" name="intensidad" value={style.intensidad} />

          <section className="ws-card" aria-labelledby="pub-presets">
            <h2 id="pub-presets" className="ws-card__title">Recomendados</h2>
            <fieldset className="ws-pub__presets" disabled={!brand.puedeEditar}>
              <legend className="ws-sr-only">Estilo recomendado</legend>
              {PRESETS.map((p) => (
                <label key={p.id} className={`ws-pub__preset${p.id === preset ? ' is-on' : ''}`}>
                  <input type="radio" name="recomendado" value={p.id} checked={p.id === preset} onChange={() => set(p.look)} />
                  <Picture sample={samples[0]} props={pictureProps({ ...shown, ...p.look }, brand.paleta)} />
                  {p.nombre}
                </label>
              ))}
            </fieldset>
            <p className="ws-meta">«Limpio», «Suave», «Estudio» y «Flotante» quedan mejor con fotos sin fondo. Si sacás las fotos con el celular, <Link to="/panel/mercaderia/fotos?fondo=con-fondo">sacales el fondo en Fotos</Link> o probá «Vitrina» o «Perspectiva».</p>
          </section>

          <section className="ws-card" aria-labelledby="pub-look">
            <h2 id="pub-look" className="ws-card__title">Retoques</h2>
            <fieldset className="ws-pub__fields" disabled={!brand.puedeEditar}>
              <legend className="ws-sr-only">Retoques de la foto</legend>
              <Choice label="Foto" value={style.foto} options={PHOTO_LABELS} onChange={(foto) => set({ foto })} />
              <Choice label="Fondo" value={style.fondo} options={BACKDROP_LABELS} onChange={(fondo) => set({ fondo })} disabled={fills} />
              <label className="ws-field">
                <span className="ws-field__label">Color del fondo</span>
                <span className="ws-field__control">
                  <select
                    value={mixed ? 'propio' : (style.color ?? '')}
                    disabled={fills}
                    onChange={(e) => set({ color: e.target.value === 'propio' ? (shown.colores ?? brand.paleta).primario : e.target.value || null })}
                  >
                    <option value="">El de tu tienda</option>
                    {brand.opciones.paletas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    <option value="propio">Otro color</option>
                  </select>
                </span>
              </label>
              <label className="ws-pub__range">
                <span className="ws-field__label">Intensidad del color: {style.intensidad}%</span>
                <input type="range" min={0} max={100} step={5} value={style.intensidad} disabled={fills} onChange={(e) => set({ intensidad: Number(e.target.value) })} />
              </label>
              <Choice label="Luz" value={style.luz} options={LIGHT_LABELS} onChange={(luz) => set({ luz })} disabled={fills} />
              <Choice label="Sombra" value={shadowOf(style)} options={SHADOW_LABELS} onChange={(sombra) => set({ sombra })} disabled={fills} />
              <Choice label="Efecto 3D" value={style.efecto3d} options={DEPTH_LABELS} onChange={(efecto3d) => set({ efecto3d })} disabled={fills} />
            </fieldset>
            {mixed && !fills && brand.puedeEditar && style.color && <ColorMixer value={style.color} onChange={(color) => set({ color })} plain />}
            <p className="ws-meta" role="status">
              {fills
                ? 'Cuando la foto llena todo el espacio no se ve el fondo. Para usar fondo, luz, sombra y 3D elegí otra forma de foto.'
                : `El fondo siempre queda claro, para que el producto se destaque.${lifted ? ' Con efecto 3D siempre hay sombra.' : ''}`}
            </p>
          </section>

          <section className="ws-card" aria-labelledby="pub-text">
            <h2 id="pub-text" className="ws-card__title">Características y descripción</h2>
            <fieldset className="ws-pub__fields" disabled={!brand.puedeEditar}>
              <legend className="ws-sr-only">Características y descripción</legend>
              <Choice label="Características" value={style.atributos} options={ATTRIBUTE_LABELS} onChange={(atributos) => set({ atributos })} />
              <Choice label="Descripción" value={style.descripcion} options={DESCRIPTION_LABELS} onChange={(descripcion) => set({ descripcion })} />
            </fieldset>
            <div className="ws-pub__page">
              <ProductAttributes attributes={EXAMPLE_ATTRIBUTES} layout={style.atributos} />
              <ProductDescription text="Un texto de ejemplo: así se lee la descripción de cada producto en su página." layout={style.descripcion} />
            </div>
            <p className="ws-meta">Las características son los atributos que cargás en cada producto, como «Contenido: 750 cc». Si elegís mostrarlas, las ven tus clientes.</p>
            {brand.puedeEditar && (
              <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>Guardar cambios</button>
            )}
            {result && <ResultNote ok={result.ok} message={result.message} />}
          </section>
        </Form>

        <aside className="ws-brand__preview ws-pub__preview" aria-label="Vista previa de tus productos">
          <p className="ws-field__label">{productos.length > 0 ? 'Así se ven tus productos' : 'Así se van a ver tus productos (ejemplo)'}</p>
          <div className="ws-pub__cards">
            {samples.map((sample) => (
              <div key={sample.foto ?? sample.nombre} className="product-card">
                <Picture sample={sample} props={pictureProps(shown, brand.paleta)} />
                <div className="product-info">
                  <div>{sample.nombre}</div>
                  <strong>{formatMoney(sample.precio)}</strong>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
