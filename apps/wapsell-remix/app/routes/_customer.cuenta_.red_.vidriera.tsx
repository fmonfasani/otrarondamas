import type { FormEvent } from 'react';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useSearchParams,
  useSubmit,
} from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import type { InstagramAccount } from '~/components/red/InstagramCard';
import { INSTAGRAM_SAYS, MyInstagram } from '~/components/red/MyInstagram';
import { shrink } from '~/components/panel/ProductPhotos';
import { WorkItem, type Work } from '~/components/red/Works';
import { addWorkPhoto, getBuyer, redApi } from '~/services/buyer-session.server';

export const meta: MetaFunction = () => [{ title: 'Mi vidriera de creador · Wapsell' }];

type Rubro = { id: string; nombre: string };
type Red = { id: string; red: string; url: string; seguidoresDeclarados: number | null };
type Servicio = {
  id: string;
  titulo: string;
  descripcion: string;
  formato: string;
  precioDesde: string | null;
  plazoDias: number | null;
  activo: boolean;
};
type Trabajo = Work & { id: string };
type Vidriera = {
  titular: string;
  presentacion: string;
  estado: 'BORRADOR' | 'PUBLICADO' | 'OCULTO' | 'SUSPENDIDO';
  aceptaPropuestas: boolean;
  rubros: Rubro[];
  redes: Red[];
  instagram: (InstagramAccount & { vencido: boolean }) | null;
  /** The button waits for Meta's approval. */
  instagramDisponible: boolean;
  servicios: Servicio[];
  portfolio: Trabajo[];
  faltan: string[];
};
type Result = { ok: boolean; message: string };

const REDES = ['INSTAGRAM', 'TIKTOK', 'YOUTUBE', 'FACEBOOK', 'X', 'OTRA'] as const;
const FORMATOS: Record<string, string> = {
  POST: 'Posteo',
  REEL: 'Reel',
  HISTORIA: 'Historia',
  VIDEO_LARGO: 'Video largo',
  EVENTO: 'Evento',
  RESENA: 'Reseña',
  OTRO: 'Otro',
};
const FALTA: Record<string, string> = {
  TITULAR: 'un titular',
  RUBRO: 'al menos un rubro',
  RED: 'al menos una red',
  SERVICIO: 'al menos un servicio activo',
};
const ESTADO: Record<Vidriera['estado'], string> = {
  BORRADOR: 'Borrador: todavía no se ve.',
  PUBLICADO: 'Publicada: se ve en tu perfil público.',
  OCULTO: 'Oculta: no se ve hasta que la publiques.',
  SUSPENDIDO: 'Suspendida por Wapsell. Escribinos a soporte.',
};
const MAX_REDES = 6;
/** Buttons that send nothing else: where they go, and what is said once done. */
const BOTONES = new Map<string, { path: string; method: 'POST' | 'DELETE'; done: string }>([
  [
    'publicar',
    { path: '/vidriera/publicar', method: 'POST', done: 'Tu vidriera ya se ve en tu perfil.' },
  ],
  ['ocultar', { path: '/vidriera/ocultar', method: 'POST', done: 'Ocultamos tu vidriera.' }],
  [
    'instagram-actualizar',
    {
      path: '/instagram/actualizar',
      method: 'POST',
      done: 'Actualizamos los datos de tu Instagram.',
    },
  ],
  [
    'instagram-desconectar',
    {
      path: '/instagram',
      method: 'DELETE',
      done: 'Desconectamos tu Instagram y borramos lo que trajo.',
    },
  ],
]);

const LOGIN = '/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fvidriera';

/**
 * SSD-CRE-001 CRE-V03..V06 — the creator's showcase in the App Cliente: state and checklist,
 * text and niches, the connected Instagram (OR-B4-061), the other networks with declared
 * followers, services with a «from $» price, the portfolio (links and photos, D-CRE-08), and
 * publishing. Only with the CREADOR capability on; otherwise it sends back to the profile.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(LOGIN);
  const [vidriera, rubros] = await Promise.all([
    redApi<Vidriera>('/creador/vidriera', { jwt: buyer.jwt }),
    redApi<Rubro[]>('/rubros', { jwt: buyer.jwt }),
  ]);
  if (!vidriera.ok) {
    if (vidriera.code === 'CAPACIDAD_INACTIVA' || vidriera.code === 'IDENTIDAD_SIN_UNIR') {
      return redirect('/cuenta/red');
    }
    throw new Response(vidriera.message, { status: vidriera.status });
  }
  return data({ vidriera: vidriera.data, rubros: rubros.ok ? rubros.data : [] });
}

const pesos = (raw: string) => {
  const clean = raw.replaceAll('.', '').replace(',', '.').trim();
  return clean ? Number(clean) : null;
};

export async function action({ request }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(LOGIN);
  const jwt = buyer.jwt;
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const id = encodeURIComponent(text('id'));
  const boton = BOTONES.get(intent);
  let result;
  let done = 'Listo, guardamos los cambios.';
  if (intent === 'datos') {
    result = await redApi('/creador/vidriera', {
      method: 'PUT',
      jwt,
      body: {
        titular: text('titular'),
        presentacion: text('presentacion'),
        rubroIds: form.getAll('rubroIds').map(String),
        aceptaPropuestas: form.get('aceptaPropuestas') === 'si',
      },
    });
  } else if (intent === 'redes') {
    const redes = REDES.flatMap((red) => {
      const url = text(`url-${red}`);
      const seguidores = text(`seguidores-${red}`).replaceAll('.', '');
      return url
        ? [{ red, url, ...(seguidores ? { seguidoresDeclarados: Number(seguidores) } : {}) }]
        : [];
    }).slice(0, MAX_REDES);
    result = await redApi('/creador/redes', { method: 'PUT', jwt, body: { redes } });
  } else if (intent === 'servicio') {
    const plazo = text('plazoDias');
    result = await redApi('/creador/servicios', {
      method: 'POST',
      jwt,
      body: {
        titulo: text('titulo'),
        descripcion: text('descripcion'),
        formato: text('formato'),
        precioDesde: pesos(text('precioDesde')),
        plazoDias: plazo ? Number(plazo) : null,
      },
    });
    done = 'Agregamos el servicio.';
  } else if (intent === 'servicio-activo') {
    result = await redApi(`/creador/servicios/${id}`, {
      method: 'PUT',
      jwt,
      body: { activo: form.get('activo') === 'si' },
    });
  } else if (intent === 'servicio-borrar') {
    result = await redApi(`/creador/servicios/${id}`, { method: 'DELETE', jwt });
    done = 'Borramos el servicio.';
  } else if (intent === 'trabajo') {
    result = await redApi('/creador/portfolio', {
      method: 'POST',
      jwt,
      body: {
        url: text('url'),
        titulo: text('titulo'),
        marcaMencionada: text('marcaMencionada') || undefined,
      },
    });
    done = 'Agregamos el trabajo.';
  } else if (intent === 'trabajo-foto') {
    const file = form.get('archivo');
    if (!(file instanceof File) || file.size === 0) {
      return data<Result>({ ok: false, message: 'Elegí una foto.' }, { status: 400 });
    }
    const upload = new FormData();
    upload.append('titulo', text('titulo'));
    upload.append('marcaMencionada', text('marcaMencionada'));
    upload.append('archivo', file, file.name);
    result = await addWorkPhoto(jwt, upload);
    done = 'Agregamos la foto.';
  } else if (intent === 'trabajo-borrar') {
    result = await redApi(`/creador/portfolio/${id}`, { method: 'DELETE', jwt });
    done = 'Borramos el trabajo.';
  } else if (boton) {
    result = await redApi(`/creador${boton.path}`, { method: boton.method, jwt });
    done = boton.done;
  } else {
    return data<Result>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  }
  // Read the page again: its section now says why and offers to connect it again.
  if (!result.ok && result.code === 'INSTAGRAM_VENCIDO') {
    return redirect('/cuenta/red/vidriera#t-instagram');
  }
  if (!result.ok) return data<Result>({ ok: false, message: result.message }, { status: 400 });
  return data<Result>({ ok: true, message: done });
}

export default function MiVidriera() {
  const { vidriera: v, rubros } = useLoaderData<typeof loader>();
  const [search] = useSearchParams();
  const result = useActionData<typeof action>() ?? INSTAGRAM_SAYS[search.get('instagram') ?? ''];
  const busy = useNavigation().state !== 'idle';
  const submit = useSubmit();
  /** A photo of the phone is made lighter before it goes up. */
  const sendPhoto = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get('archivo');
    if (file instanceof File && file.size > 0) body.set('archivo', await shrink(file), file.name);
    await submit(body, { method: 'post', encType: 'multipart/form-data' });
    form.reset();
  };
  const editable = v.estado !== 'SUSPENDIDO';
  const redDe = (red: string) => v.redes.find((r) => r.red === red);

  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">WAPSELL RED · CREADOR</p>
        <h1 className="ws-intro__title">Mi vidriera</h1>
        <p className="ws-intro__lead">{ESTADO[v.estado]}</p>
      </div>

      <div aria-live="polite">
        {result?.ok && <output className="ws-notice">{result.message}</output>}
        {result && !result.ok && (
          <p className="ws-alert" role="alert">
            {result.message}
          </p>
        )}
      </div>

      {editable && (
        <section aria-label="Publicación">
          {v.faltan.length > 0 ? (
            <p className="ws-switch-account">
              Para publicarla te falta: {v.faltan.map((f) => FALTA[f] ?? f).join(', ')}.
            </p>
          ) : null}
          <Form method="post">
            <input
              type="hidden"
              name="intent"
              value={v.estado === 'PUBLICADO' ? 'ocultar' : 'publicar'}
            />
            <button
              type="submit"
              className={v.estado === 'PUBLICADO' ? 'ws-button' : 'ws-button ws-button--primary'}
              disabled={busy || (v.estado !== 'PUBLICADO' && v.faltan.length > 0)}
            >
              {v.estado === 'PUBLICADO' ? 'Ocultar mi vidriera' : 'Publicar mi vidriera'}
            </button>
          </Form>
          <p className="ws-switch-account">
            Se publica dentro de tu perfil de la Red, que tiene que estar público.
          </p>
        </section>
      )}

      <MyInstagram
        account={v.instagram}
        available={v.instagramDisponible}
        editable={editable}
        busy={busy}
      />

      {editable && (
        <>
          <section aria-labelledby="t-datos">
            <h2 id="t-datos">Quién sos como creador</h2>
            <Form method="post" className="ws-form">
              <input type="hidden" name="intent" value="datos" />
              <label className="ws-field">
                <span className="ws-field__label">Titular</span>
                <input
                  name="titular"
                  defaultValue={v.titular}
                  maxLength={80}
                  placeholder="Ej.: Gastronomía en Rosario"
                />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Presentación</span>
                <textarea
                  name="presentacion"
                  defaultValue={v.presentacion}
                  maxLength={1000}
                  rows={4}
                />
              </label>
              <fieldset className="ws-field">
                <legend className="ws-field__label">Rubros (hasta 3)</legend>
                {rubros.map((r) => (
                  <label key={r.id}>
                    <input
                      type="checkbox"
                      name="rubroIds"
                      value={r.id}
                      defaultChecked={v.rubros.some((x) => x.id === r.id)}
                    />{' '}
                    {r.nombre}
                  </label>
                ))}
              </fieldset>
              <label>
                <input
                  type="checkbox"
                  name="aceptaPropuestas"
                  value="si"
                  defaultChecked={v.aceptaPropuestas}
                />{' '}
                Estoy tomando propuestas de comercios
              </label>
              <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
                Guardar
              </button>
            </Form>
          </section>

          <section aria-labelledby="t-redes">
            <h2 id="t-redes">{v.instagram ? 'Mis otras redes' : 'Mis redes'}</h2>
            <p className="ws-switch-account">
              Pegá el link de tu perfil (https://…). Los seguidores los declarás vos y se muestran
              como «declarados».
            </p>
            <Form method="post" className="ws-form">
              <input type="hidden" name="intent" value="redes" />
              {REDES.filter((red) => red !== 'INSTAGRAM' || !v.instagram).map((red) => (
                <fieldset key={red} className="ws-field">
                  <legend className="ws-field__label">
                    {red === 'OTRA' ? 'Otra red' : red.charAt(0) + red.slice(1).toLowerCase()}
                  </legend>
                  <input
                    name={`url-${red}`}
                    type="url"
                    inputMode="url"
                    defaultValue={redDe(red)?.url ?? ''}
                    maxLength={500}
                    placeholder="https://"
                    aria-label={`Link de ${red}`}
                  />
                  <input
                    name={`seguidores-${red}`}
                    inputMode="numeric"
                    pattern="[0-9.]*"
                    defaultValue={redDe(red)?.seguidoresDeclarados ?? ''}
                    placeholder="Seguidores"
                    aria-label={`Seguidores en ${red}`}
                  />
                </fieldset>
              ))}
              <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
                Guardar redes
              </button>
            </Form>
          </section>

          <section aria-labelledby="t-servicios">
            <h2 id="t-servicios">Qué ofrezco</h2>
            {v.servicios.length === 0 ? (
              <p className="ws-switch-account">Todavía no cargaste servicios.</p>
            ) : (
              <ul className="ws-switch-account">
                {v.servicios.map((s) => (
                  <li key={s.id}>
                    <b>{s.titulo}</b> · {FORMATOS[s.formato] ?? s.formato} ·{' '}
                    {s.precioDesde
                      ? `desde $ ${Number(s.precioDesde).toLocaleString('es-AR')}`
                      : 'a convenir'}
                    {s.plazoDias ? ` · ${s.plazoDias} días` : ''}
                    {s.activo ? '' : ' · pausado'}{' '}
                    <Form method="post" style={{ display: 'inline' }}>
                      <input type="hidden" name="intent" value="servicio-activo" />
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="activo" value={s.activo ? 'no' : 'si'} />
                      <button type="submit" className="ws-link-button" disabled={busy}>
                        {s.activo ? 'Pausar' : 'Activar'}
                      </button>
                    </Form>{' '}
                    <Form method="post" style={{ display: 'inline' }}>
                      <input type="hidden" name="intent" value="servicio-borrar" />
                      <input type="hidden" name="id" value={s.id} />
                      <button type="submit" className="ws-link-button" disabled={busy}>
                        Borrar
                      </button>
                    </Form>
                  </li>
                ))}
              </ul>
            )}
            <Form method="post" className="ws-form">
              <input type="hidden" name="intent" value="servicio" />
              <label className="ws-field">
                <span className="ws-field__label">Servicio</span>
                <input name="titulo" required minLength={3} maxLength={80} />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Formato</span>
                <select name="formato" required defaultValue="POST">
                  {Object.entries(FORMATOS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Descripción (opcional)</span>
                <textarea name="descripcion" maxLength={500} rows={2} />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Precio desde, en $ (vacío = a convenir)</span>
                <input name="precioDesde" inputMode="decimal" pattern="[0-9.,]*" />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Plazo en días (opcional)</span>
                <input name="plazoDias" type="number" min={1} max={90} />
              </label>
              <p className="ws-switch-account">
                El precio es orientativo: el real lo acordás con cada comercio.
              </p>
              <button type="submit" className="ws-button" disabled={busy}>
                Agregar servicio
              </button>
            </Form>
          </section>

          <section aria-labelledby="t-trabajos">
            <h2 id="t-trabajos">Trabajos que hice</h2>
            {v.portfolio.length === 0 ? (
              <p className="ws-switch-account">Todavía no cargaste trabajos.</p>
            ) : (
              <ul className="ws-switch-account">
                {v.portfolio.map((t) => (
                  <li key={t.id}>
                    <WorkItem work={t} photos="/cuenta/red/trabajo" />{' '}
                    <Form method="post" style={{ display: 'inline' }}>
                      <input type="hidden" name="intent" value="trabajo-borrar" />
                      <input type="hidden" name="id" value={t.id} />
                      <button type="submit" className="ws-link-button" disabled={busy}>
                        Borrar
                      </button>
                    </Form>
                  </li>
                ))}
              </ul>
            )}
            <Form method="post" className="ws-form">
              <input type="hidden" name="intent" value="trabajo" />
              <label className="ws-field">
                <span className="ws-field__label">Link del trabajo</span>
                <input name="url" type="url" required maxLength={500} placeholder="https://" />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Título (opcional)</span>
                <input name="titulo" maxLength={80} />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Marca con la que trabajaste (opcional)</span>
                <input name="marcaMencionada" maxLength={80} />
              </label>
              <button type="submit" className="ws-button" disabled={busy}>
                Agregar trabajo
              </button>
            </Form>
            <Form
              method="post"
              encType="multipart/form-data"
              className="ws-form"
              onSubmit={sendPhoto}
            >
              <input type="hidden" name="intent" value="trabajo-foto" />
              <label className="ws-field">
                <span className="ws-field__label">O subí una foto</span>
                <input
                  type="file"
                  name="archivo"
                  accept="image/jpeg,image/png,image/webp"
                  required
                />
                <small className="ws-meta">
                  JPG, PNG o WebP de hasta 5 MB. Le sacamos la ubicación y los datos de la cámara.
                </small>
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Qué se ve en la foto (opcional)</span>
                <input name="titulo" maxLength={80} />
              </label>
              <label className="ws-field">
                <span className="ws-field__label">Marca con la que trabajaste (opcional)</span>
                <input name="marcaMencionada" maxLength={80} />
              </label>
              <button type="submit" className="ws-button" disabled={busy}>
                Subir foto
              </button>
            </Form>
          </section>
        </>
      )}

      <p className="ws-switch-account">
        <Link to="/cuenta/red">Volver a mi perfil de la Red</Link>
      </p>
    </AuthShell>
  );
}
