import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { useState } from 'react';
import { AuthShell } from '~/components/auth/AuthShell';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { isMyTurn } from '~/utils/colaboraciones';

export const meta: MetaFunction = () => [{ title: 'Mi perfil en la Red · Wapsell' }];

type Perfil = {
  alias: string;
  nombreVisible: string;
  bio: string;
  zonaProvincia: string | null;
  zonaLocalidad: string | null;
  fechaNacimiento: string | null;
  visibilidad: 'PRIVADO' | 'PUBLICO';
  estado: 'ACTIVO' | 'SUSPENDIDO' | 'ANONIMIZADO';
  suspensionMotivo: string | null;
};
type Capacidad = { tipo: 'CREADOR' | 'CANDIDATO'; estado: 'ACTIVA' | 'PAUSADA' | 'SUSPENDIDA' };
type Mine = { perfil: Perfil | null; capacidades: Capacidad[] };
type Result = { ok: boolean; message: string };

const CAPACIDADES: { tipo: Capacidad['tipo']; titulo: string; texto: string }[] = [
  {
    tipo: 'CREADOR',
    titulo: 'Hago contenido',
    texto: 'Los comercios te pueden encontrar y proponerte campañas.',
  },
  {
    tipo: 'CANDIDATO',
    titulo: 'Busco trabajo',
    texto: 'Los comercios pueden ver que buscás trabajo cuando publiques tu perfil.',
  },
];

/**
 * SSD-PRF-001 PRF-V01..V04 — the person's network profile in the App Cliente: preview and state,
 * the edit form (alias, name, bio, area, birth date), publishing with consent, and capabilities.
 * A buyer not yet joined to their person sees the SSD-IAM-002 card instead.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred');
  const mine = await redApi<Mine>('/perfil', { jwt: buyer.jwt });
  if (!mine.ok) {
    if (mine.code === 'IDENTIDAD_SIN_UNIR') return data({ sinUnir: true as const, mine: null, propuestas: 0, colaboraciones: 0, cobros: 0 });
    throw new Response(mine.message, { status: mine.status });
  }
  // Codes (SSD-ATR-001 PR D), campaigns (SSD-COL-001) and payments (SSD-STL-001) waiting for an answer. Without them the profile still opens.
  const [codes, agreements, accounts] = await Promise.all([
    redApi<{ estado: string }[]>('/creador/codigos', { jwt: buyer.jwt }),
    redApi<{ estado: string; turno: string }[]>('/creador/colaboraciones', { jwt: buyer.jwt }),
    redApi<{ items: { estado: string }[] }>('/creador/cobros', { jwt: buyer.jwt }),
  ]);
  const propuestas = codes.ok ? codes.data.filter((c) => c.estado === 'PROPUESTO').length : 0;
  const colaboraciones = agreements.ok ? agreements.data.filter((a) => isMyTurn(a, 'CREADOR')).length : 0;
  const cobros = accounts.ok ? accounts.data.items.filter((a) => a.estado === 'PAGADA_INFORMADA').length : 0;
  return data({ sinUnir: false as const, mine: mine.data, propuestas, colaboraciones, cobros });
}

export async function action({ request }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred');
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  let result;
  if (intent === 'guardar') {
    result = await redApi('/perfil', {
      method: 'PUT',
      jwt: buyer.jwt,
      body: {
        alias: text('alias'),
        nombreVisible: text('nombreVisible'),
        bio: text('bio'),
        zonaProvincia: text('zonaProvincia'),
        zonaLocalidad: text('zonaLocalidad'),
        ...(text('fechaNacimiento') ? { fechaNacimiento: text('fechaNacimiento') } : {}),
      },
    });
  } else if (intent === 'publicar') {
    result = await redApi('/perfil/publicar', {
      method: 'POST',
      jwt: buyer.jwt,
      body: { consentimiento: form.get('consentimiento') === 'si' },
    });
  } else if (intent === 'ocultar') {
    result = await redApi('/perfil/ocultar', { method: 'POST', jwt: buyer.jwt });
  } else if (intent === 'activar' || intent === 'pausar') {
    const tipo = text('tipo').toLowerCase();
    result = await redApi(`/capacidades/${encodeURIComponent(tipo)}/${intent}`, {
      method: 'POST',
      jwt: buyer.jwt,
    });
  } else {
    return data<Result>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  }
  if (!result.ok) return data<Result>({ ok: false, message: result.message }, { status: 400 });
  const done: Record<string, string> = {
    guardar: 'Listo, guardamos tu perfil.',
    publicar: 'Tu perfil ya se ve en Wapsell.',
    ocultar: 'Tu perfil volvió a ser privado.',
    activar: 'Listo, quedó activado.',
    pausar: 'Listo, quedó en pausa.',
  };
  return data<Result>({ ok: true, message: done[intent] });
}

export default function MiPerfilRed() {
  const { sinUnir, mine, propuestas, colaboraciones, cobros } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [consent, setConsent] = useState(false);

  if (sinUnir || !mine) {
    return (
      <AuthShell>
        <div className="ws-intro">
          <p className="ws-intro__eyebrow">WAPSELL RED</p>
          <h1 className="ws-intro__title">Confirmá tu cuenta primero</h1>
          <p className="ws-intro__lead">
            Para tener tu perfil en la Red, confirmá que esta cuenta es tuya.
          </p>
        </div>
        <Link className="ws-button ws-button--primary" to="/cuenta">
          Ir a mi cuenta
        </Link>
      </AuthShell>
    );
  }

  const perfil = mine.perfil;
  const editable = !perfil || perfil.estado === 'ACTIVO';
  const publico = perfil?.visibilidad === 'PUBLICO';
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">WAPSELL RED</p>
        <h1 className="ws-intro__title">{perfil ? `@${perfil.alias}` : 'Armá tu perfil'}</h1>
        <p className="ws-intro__lead">
          {perfil
            ? publico
              ? 'Tu perfil es público: cualquiera con el link lo puede ver.'
              : 'Tu perfil es privado: solo lo ves vos.'
            : 'Elegí cómo te van a ver en Wapsell. Nace privado; lo publicás cuando quieras.'}
        </p>
      </div>

      <div aria-live="polite">
        {result?.ok && <output className="ws-notice">{result.message}</output>}
        {result && !result.ok && (
          <p className="ws-alert" role="alert">
            {result.message}
          </p>
        )}
      </div>

      {propuestas > 0 && (
        <section className="ws-form" aria-label="Códigos propuestos">
          <p>
            <b>
              {propuestas === 1
                ? 'Un negocio te propone un código.'
                : `${propuestas} negocios te proponen un código.`}
            </b>{' '}
            Aceptalo para que cuente lo que vendés.
          </p>
          <Link className="ws-button ws-button--primary" to="/cuenta/red/codigos">
            {propuestas === 1 ? 'Ver la propuesta' : 'Ver las propuestas'}
          </Link>
        </section>
      )}

      {perfil?.estado === 'SUSPENDIDO' && (
        <p className="ws-alert" role="alert">
          Tu perfil está suspendido{perfil.suspensionMotivo ? `: ${perfil.suspensionMotivo}` : '.'}
        </p>
      )}

      {perfil && publico && (
        <p className="ws-switch-account">
          Tu link: <Link to={`/@/${perfil.alias}`}>wapsell.com/@/{perfil.alias}</Link>
        </p>
      )}

      {editable && (
        <section aria-label="Datos del perfil">
          <Form method="post" className="ws-form">
            <input type="hidden" name="intent" value="guardar" />
            <label className="ws-field">
              <span className="ws-field__label">Alias</span>
              <input
                name="alias"
                defaultValue={perfil?.alias ?? ''}
                required
                minLength={3}
                maxLength={31}
                autoCapitalize="none"
                aria-describedby="alias-regla"
              />
              <small id="alias-regla">
                De 3 a 30 letras, números, punto o guion bajo. Lo podés cambiar una vez cada 30
                días.
              </small>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Nombre que ven los demás</span>
              <input
                name="nombreVisible"
                defaultValue={perfil?.nombreVisible ?? ''}
                required
                maxLength={60}
              />
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Sobre vos</span>
              <textarea name="bio" defaultValue={perfil?.bio ?? ''} maxLength={280} rows={3} />
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Provincia (opcional)</span>
              <input
                name="zonaProvincia"
                defaultValue={perfil?.zonaProvincia ?? ''}
                maxLength={80}
              />
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Localidad (opcional)</span>
              <input
                name="zonaLocalidad"
                defaultValue={perfil?.zonaLocalidad ?? ''}
                maxLength={80}
              />
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Fecha de nacimiento (no se muestra)</span>
              <input
                type="date"
                name="fechaNacimiento"
                defaultValue={perfil?.fechaNacimiento ?? ''}
              />
            </label>
            <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
              Guardar
            </button>
          </Form>
        </section>
      )}

      {perfil && editable && (
        <section aria-label="Visibilidad">
          {publico ? (
            <Form method="post">
              <input type="hidden" name="intent" value="ocultar" />
              <button type="submit" className="ws-button" disabled={busy}>
                Volver a privado
              </button>
            </Form>
          ) : (
            <Form method="post">
              <input type="hidden" name="intent" value="publicar" />
              <label>
                <input
                  type="checkbox"
                  name="consentimiento"
                  value="si"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />{' '}
                Entiendo que mi perfil (alias, nombre, foto, bio y zona) se va a ver en Wapsell.
              </label>
              <button
                type="submit"
                className="ws-button ws-button--primary"
                disabled={busy || !consent}
              >
                Publicar mi perfil
              </button>
            </Form>
          )}
        </section>
      )}

      {perfil && (
        <section aria-label="Qué hacés en la Red">
          {CAPACIDADES.map((c) => {
            const actual = mine.capacidades.find((x) => x.tipo === c.tipo);
            const activa = actual?.estado === 'ACTIVA';
            const suspendida = actual?.estado === 'SUSPENDIDA';
            return (
              <Form method="post" key={c.tipo} className="ws-switch-account">
                <input type="hidden" name="intent" value={activa ? 'pausar' : 'activar'} />
                <input type="hidden" name="tipo" value={c.tipo} />
                <b>{c.titulo}</b> — {c.texto}{' '}
                <button
                  type="submit"
                  role="switch"
                  aria-checked={activa}
                  className="ws-link-button"
                  disabled={busy || suspendida}
                >
                  {suspendida ? 'Suspendido' : activa ? 'Activado · Pausar' : 'Activar'}
                </button>
              </Form>
            );
          })}
          <p className="ws-switch-account">
            Para activar estas opciones tenés que ser mayor de 18.
          </p>
          {mine.capacidades.some((c) => c.tipo === 'CREADOR' && c.estado === 'ACTIVA') && (
            <Link className="ws-button ws-button--primary" to="/cuenta/red/vidriera">
              Armar mi vidriera de creador
            </Link>
          )}
          {mine.capacidades.some((c) => c.tipo === 'CREADOR') && (
            <Link className="ws-button" to="/cuenta/red/chats">
              Mis chats con negocios
            </Link>
          )}
          {mine.capacidades.some((c) => c.tipo === 'CREADOR') && (
            <Link className="ws-button" to="/cuenta/red/codigos">
              Mis códigos y ventas
            </Link>
          )}
          {mine.capacidades.some((c) => c.tipo === 'CREADOR') && (
            <Link className="ws-button" to="/cuenta/red/colaboraciones">
              Mis colaboraciones{colaboraciones > 0 ? ` (${colaboraciones} para responder)` : ''}
            </Link>
          )}
          {mine.capacidades.some((c) => c.tipo === 'CREADOR') && (
            <Link className="ws-button" to="/cuenta/red/cobros">
              Mis cobros{cobros > 0 ? ` (${cobros} para confirmar)` : ''}
            </Link>
          )}
        </section>
      )}

      <p className="ws-switch-account">
        <Link to="/cuenta">Volver a mi cuenta</Link>
      </p>
    </AuthShell>
  );
}
