import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ArrowLeft, Ban } from 'lucide-react';
import { UnblockButton } from '~/components/customer/Blocks';
import { asBuyer, asCustomer, blockCall, type Blocker } from '~/services/blocks.server';
import { getBuyer } from '~/services/buyer-session.server';
import { signInAgain, whoIsIn, withCookie } from '~/services/store-entry.server';
import { blockHref, blockPlace, blockTargetOf, isBuyerPlace } from '~/utils/bloqueos';
import { loginTo } from '~/utils/explorer';
import { placeOf } from '~/utils/request-place';
import reportStyles from '../styles/report.css?url';

export const links = () => [{ rel: 'stylesheet', href: reportStyles }];
export const meta: MetaFunction = () => [{ title: 'Bloquear · Wapsell' }, { name: 'robots', content: 'noindex' }];

const PRIVATE = { 'Cache-Control': 'private, no-store' };

function wanted(request: Request) {
  const target = blockTargetOf(new URL(request.url).searchParams);
  if (!target) throw new Response('No encontrado', { status: 404 });
  return target;
}

/** Who blocks: a customer of that store, or a Wapsell account. Without either, they sign in and come back. */
async function blockerOf(request: Request, { tienda, desde }: ReturnType<typeof wanted>): Promise<Blocker & { cookie: string | null; wapsell: boolean }> {
  const { customer, buyer, cookie } = isBuyerPlace(desde)
    ? { customer: null, buyer: await getBuyer(request), cookie: null }
    : await whoIsIn(request, tienda);
  if (customer) return { ...asCustomer(customer, tienda), cookie, wapsell: (await getBuyer(request)) !== null };
  if (buyer) return { ...asBuyer(buyer, tienda), cookie: null, wapsell: true };
  throw redirect(loginTo(placeOf(request)));
}

/**
 * OR-B4-065 «Bloquear» (Owner, 2026-12-23) — /bloquear?tienda=…: what happens, and one button. The
 * same address undoes it. The store never hears of it. A plain page, so it works from any screen
 * and without JavaScript.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const target = wanted(request);
  const blocker = await blockerOf(request, target);
  const status = await blockCall(blocker);
  if (!status.ok && status.status === 401) throw await signInAgain(request);
  if (!status.ok) throw new Response('No pudimos abrir esta página.', { status: status.status });
  return data({ ...status.data, target, wapsell: blocker.wapsell }, { headers: { ...PRIVATE, ...withCookie(blocker.cookie)?.headers } });
}

export async function action({ request }: ActionFunctionArgs) {
  const target = wanted(request);
  const blocker = await blockerOf(request, target);
  const undo = (await request.formData()).get('intent') === 'desbloquear';
  const result = await blockCall(blocker, undo ? 'DELETE' : 'PUT');
  if (!result.ok && result.status === 401) return signInAgain(request);
  if (!result.ok) return data({ message: result.message }, { status: result.status });
  // Blocked: this same page says it. Undone: back to where they were.
  return redirect(undo ? blockPlace(target).href : blockHref(target), withCookie(blocker.cookie));
}

const orders = (count: number) => (count === 1 ? 'un pedido en curso' : `${count} pedidos en curso`);

export default function BlockPage() {
  const { tienda, bloqueada, pedidosEnCurso, target, wapsell } = useLoaderData<typeof loader>();
  const answer = useActionData<typeof action>();
  const sending = useNavigation().state !== 'idle';
  const { href, back } = blockPlace(target);
  const problem =
    answer && 'message' in answer ? (
      <p className="wr__error" role="alert">
        {answer.message}
      </p>
    ) : null;

  if (bloqueada) {
    return (
      <main className="wc-page wr">
        <section className="wc-empty">
          <Ban size={36} aria-hidden="true" />
          <h1>Bloqueaste a {tienda.nombre}</h1>
          <p>
            No te puede escribir y no te mostramos sus productos.
            {pedidosEnCurso > 0 ? ` Tenés ${orders(pedidosEnCurso)}: esos avisos te siguen llegando.` : ''}
          </p>
          {problem}
          <div className="wc-actions">
            {wapsell ? (
              <Link className="wc-button" to="/explorar">
                Seguir mirando
              </Link>
            ) : (
              <Link className="wc-button" to={href}>
                {back}
              </Link>
            )}
            <UnblockButton tienda={target.tienda} desde={target.desde} className="wc-button wc-button--ghost" />
          </div>
          {wapsell ? (
            <Link className="wr__back" to="/cuenta/bloqueadas">
              Ver tiendas bloqueadas
            </Link>
          ) : null}
        </section>
      </main>
    );
  }

  return (
    <main className="wc-page wr">
      <Link className="wr__back" to={href}>
        <ArrowLeft size={18} aria-hidden="true" /> {back}
      </Link>
      <h1 className="wc-page__title">¿Bloquear a {tienda.nombre}?</h1>
      <ul className="wr__what">
        <li>No te va a poder escribir. Lo que te escriba mientras esté bloqueada no lo vas a ver, tampoco después.</li>
        <li>{wapsell ? 'Sus productos dejan de aparecerte en Wapsell.' : 'Su tienda deja de mostrarte los productos.'}</li>
        <li>La tienda no se entera.</li>
        <li>Podés desbloquearla cuando quieras{wapsell ? ', desde tu cuenta' : ''}.</li>
      </ul>
      {pedidosEnCurso > 0 ? (
        <p className="wr__warn">
          <b>Tenés {orders(pedidosEnCurso)}.</b> Te van a seguir llegando sus avisos, pero la tienda no te va a poder escribir.
        </p>
      ) : null}
      {problem}
      <Form method="post" className="wr__actions">
        <button type="submit" className="wc-button" disabled={sending}>
          {sending ? 'Bloqueando…' : 'Bloquear'}
        </button>
        <Link className="wc-button wc-button--ghost" to={href}>
          Cancelar
        </Link>
      </Form>
    </main>
  );
}
