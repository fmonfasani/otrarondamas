import { Form } from 'react-router';
import { InstagramCard, type InstagramAccount } from './InstagramCard';

/** What the showcase says when the person comes back from Instagram (?instagram=…). */
export const INSTAGRAM_SAYS: Record<string, { ok: boolean; message: string }> = {
  listo: { ok: true, message: 'Listo, conectamos tu Instagram.' },
  cancelado: {
    ok: false,
    message: 'No conectamos tu Instagram porque no le diste permiso a Wapsell.',
  },
  'en-uso': { ok: false, message: 'Ese Instagram ya está conectado a otra cuenta de Wapsell.' },
  espera: { ok: false, message: 'Probaste muchas veces. Esperá una hora.' },
  fallo: {
    ok: false,
    message:
      'No pudimos conectar tu Instagram. Revisá que tu cuenta sea profesional y probá de nuevo.',
  },
};

/** It leaves for Instagram, so it is a plain link and not a page of the app. */
function ConnectLink({ children }: Readonly<{ children: string }>) {
  return (
    <a className="ws-button ws-button--primary" href="/cuenta/red/instagram">
      {children}
    </a>
  );
}

/**
 * «Mi Instagram» in the creator's showcase (OR-B4-061): connect a professional account, so the
 * followers are the real ones, read it again, or disconnect it. `editable` is false while Wapsell
 * has the showcase suspended: then it can only be disconnected.
 */
export function MyInstagram({
  account,
  available,
  editable,
  busy,
}: Readonly<{
  account: (InstagramAccount & { vencido: boolean }) | null;
  available: boolean;
  editable: boolean;
  busy: boolean;
}>) {
  if (!account && !(available && editable)) return null;
  const updated = account !== null && editable && !account.vencido;
  return (
    <section aria-labelledby="t-instagram" className="ws-form">
      <h2 id="t-instagram">Mi Instagram</h2>
      {account ? (
        <>
          {account.vencido && editable && (
            <>
              <p className="ws-alert">
                Instagram nos pide que lo conectes de nuevo. Mientras tanto se ven los últimos
                datos.
              </p>
              <ConnectLink>Conectar de nuevo</ConnectLink>
            </>
          )}
          <InstagramCard account={account} photo="/cuenta/red/instagram/foto" />
          <Form method="post" className="ws-row">
            {updated && (
              <button
                className="ws-button ws-button--secondary"
                name="intent"
                value="instagram-actualizar"
                disabled={busy}
              >
                Actualizar ahora
              </button>
            )}
            <button
              className="ws-button ws-button--secondary"
              name="intent"
              value="instagram-desconectar"
              disabled={busy}
            >
              Desconectar
            </button>
          </Form>
          <p className="ws-switch-account">
            {updated && 'Lo actualizamos todos los días. '}Si lo desconectás, borramos todo lo que
            trajo.
          </p>
        </>
      ) : (
        <>
          <p>
            Conectalo y tu vidriera muestra tus seguidores reales, sin que los escribas. También
            traemos tu usuario, nombre, foto, biografía, web y cuántas publicaciones y seguidos
            tenés. No leemos tus mensajes ni publicamos nada.
          </p>
          <ConnectLink>Conectar mi Instagram</ConnectLink>
          <p className="ws-switch-account">
            Tiene que ser una cuenta profesional, de creador o de empresa. Si la tuya es personal,
            la cambiás gratis en la app de Instagram.
          </p>
        </>
      )}
    </section>
  );
}
