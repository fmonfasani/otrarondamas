import {
  data,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { LegalPage } from '~/components/legal/LegalPage';
import { getApiBaseUrl } from '~/services/api.server';

export const meta: MetaFunction = () => [
  { title: 'Darme de baja · Wapsell' },
  { name: 'robots', content: 'noindex' },
];

/** The two parts of an unsubscribe link: the address, and the signature only the API can check. */
function linkParts(url: URL, form?: FormData) {
  const pick = (key: string) => {
    const value = url.searchParams.get(key) ?? form?.get(key);
    return typeof value === 'string' ? value.slice(0, 700) : '';
  };
  return { e: pick('e'), t: pick('t') };
}

/**
 * SSD-MAIL-001 v0.8 (D-MAIL-11 A) — «Darme de baja» of Wapsell's news. Opening the link only shows
 * a button (mail scanners open links on their own); the button, or the one-click POST that mail
 * apps send (RFC 8058, to this same address), unsubscribes. No session needed.
 */
export function loader({ request }: LoaderFunctionArgs) {
  const { e, t } = linkParts(new URL(request.url));
  return data({ e, t, valido: e !== '' && t !== '' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData().catch(() => undefined);
  const { e, t } = linkParts(new URL(request.url), form);
  if (!e || !t) return data({ ok: false }, { status: 400 });
  try {
    const response = await fetch(`${getApiBaseUrl()}/correo-masivo/baja`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ e, t }),
    });
    return data({ ok: response.ok }, { status: response.ok ? 200 : 400 });
  } catch {
    return data({ ok: false }, { status: 503 });
  }
}

export default function Unsubscribe() {
  const { e, t, valido } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  if (result?.ok) {
    return (
      <LegalPage title="Listo, te diste de baja">
        <p>No te vamos a mandar más novedades de Wapsell a este correo.</p>
        <p>
          Los correos de tu cuenta (por ejemplo, para recuperar la contraseña) te siguen llegando.
        </p>
      </LegalPage>
    );
  }
  return (
    <LegalPage title="Darme de baja">
      {valido ? (
        <>
          <p>¿Querés dejar de recibir las novedades de Wapsell?</p>
          {result ? (
            <p role="alert">
              No pudimos darte de baja: el enlace no es válido o hubo un problema. Probá de nuevo o
              escribinos a <a href="mailto:admin@wapsell.com">admin@wapsell.com</a>.
            </p>
          ) : null}
          <Form method="post">
            <input type="hidden" name="e" value={e} />
            <input type="hidden" name="t" value={t} />
            <button
              type="submit"
              className="rounded-xl border border-[color:var(--border-default)] px-4 py-2 font-semibold"
              disabled={busy}
            >
              Darme de baja
            </button>
          </Form>
        </>
      ) : (
        <p>
          Este enlace está incompleto. Usá el enlace «Darme de baja» del correo, o escribinos a{' '}
          <a href="mailto:admin@wapsell.com">admin@wapsell.com</a>.
        </p>
      )}
    </LegalPage>
  );
}
