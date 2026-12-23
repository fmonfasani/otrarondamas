import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useNavigation } from 'react-router';
import { Camera, ChevronRight, ShoppingBag } from 'lucide-react';
import { Logo } from '~/components/brand/Logo';
import { getBuyer } from '~/services/buyer-session.server';
import { START_PLACES, isStartChoice, returnPlaceCookie, returnPlaceOf, startChoiceCookie, startChoiceOf } from '~/utils/entrada';

export const meta: MetaFunction = () => [{ title: 'Wapsell' }];

/**
 * Where the App Cliente opens (Owner, 2026-12-23): «crear cuenta» or «ya tengo cuenta» first; once
 * inside, two cards, buy or create content. It asks once: the choice is remembered in this browser
 * and the app then opens there. «Mirar sin cuenta» lets anyone look before signing up. Whoever was
 * asked to sign in on their way somewhere, like paying their cart, goes on to it (OR-B4-063).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const cookies = request.headers.get('Cookie');
  const place = buyer ? returnPlaceOf(cookies) : null;
  if (place) return redirect(place, { headers: { 'Set-Cookie': returnPlaceCookie(null) } });
  const choice = startChoiceOf(cookies);
  // Looking is for whoever has no account; with one, they still get to choose.
  if (choice && (choice === 'mirar') === !buyer) return redirect(START_PLACES[choice]);
  return data({ nombre: buyer ? buyer.nombre.split(' ')[0] : null });
}

export async function action({ request }: ActionFunctionArgs) {
  const choice = (await request.formData()).get('elegir');
  if (!isStartChoice(choice)) return redirect('/inicio');
  if (choice !== 'mirar' && !(await getBuyer(request))) return redirect('/es/auth/login?redirectTo=%2Finicio');
  return redirect(START_PLACES[choice], { headers: { 'Set-Cookie': startChoiceCookie(choice) } });
}

const CARDS = [
  { id: 'comprar', icon: ShoppingBag, title: 'Comprar en Wapsell', text: 'Productos y ofertas de los negocios de tu barrio.' },
  { id: 'creador', icon: Camera, title: 'Crear contenido', text: 'Mostrá lo que hacés y trabajá con negocios. También podés comprar.' },
] as const;

export default function Inicio() {
  const { nombre } = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  return (
    <main className="ws-inicio">
      <Logo variant="dark" href="/inicio" />
      {nombre === null ? (
        <>
          <div>
            <h1>Comprar en Wapsell</h1>
            <p>Nunca fue tan fácil comprar.</p>
          </div>
          <div className="ws-inicio__actions">
            <Link className="ws-button ws-button--primary" to="/registro">
              Crear cuenta
            </Link>
            <Link className="ws-button ws-button--outline" to="/es/auth/login?redirectTo=%2Finicio">
              Ya tengo cuenta
            </Link>
            <Form method="post">
              <button className="ws-link-button" name="elegir" value="mirar" disabled={busy}>
                Mirar sin cuenta
              </button>
            </Form>
          </div>
        </>
      ) : (
        <>
          <div>
            <h1>Hola, {nombre}. ¿Qué querés hacer?</h1>
            <p>Desde tu cuenta podés pasar de una cosa a la otra.</p>
          </div>
          <Form method="post" className="ws-inicio__actions">
            {CARDS.map(({ id, icon: Icon, title, text }) => (
              <button key={id} className="ws-inicio__card" name="elegir" value={id} disabled={busy}>
                <span className="ws-inicio__icon" aria-hidden="true">
                  <Icon size={24} />
                </span>
                <span>
                  <b>{title}</b>
                  <small>{text}</small>
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            ))}
          </Form>
        </>
      )}
    </main>
  );
}
