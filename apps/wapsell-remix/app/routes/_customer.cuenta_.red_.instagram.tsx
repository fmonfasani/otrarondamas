import { redirect, type LoaderFunctionArgs } from 'react-router';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { browserProof } from '~/services/outside-signin.server';

const SHOWCASE = '/cuenta/red/vidriera';
const proof = browserProof('__wapsell_instagram', '/cuenta/red');

/** The API's answers that have their own words in the showcase (INSTAGRAM_SAYS); the rest: «fallo». */
const RESULT: Record<string, string> = { INSTAGRAM_EN_USO: 'en-uso', ESPERA: 'espera' };

/**
 * «Conectar mi Instagram» — /cuenta/red/instagram (OR-B4-061).
 *   nothing          → Instagram's own screen, where the person accepts.
 *   ?code=…&state=…  → they accepted: the API connects it to their showcase.
 *   ?error=…         → they did not.
 * It works by its address even while the button is hidden, so Meta's review can try it.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(`/es/auth/login?redirectTo=${encodeURIComponent(SHOWCASE)}`);
  const back = (result: string, headers?: Headers) =>
    redirect(`${SHOWCASE}?instagram=${result}`, { headers });
  const params = new URL(request.url).searchParams;
  const code = params.get('code');

  if (!code && !params.has('error')) {
    const { value, headers } = await proof.issue();
    const way = await redApi<{ url: string }>(`/creador/instagram/enlace?state=${value}`, {
      jwt: buyer.jwt,
    });
    return way.ok ? redirect(way.data.url, { headers }) : back('fallo');
  }

  const { ok, headers } = await proof.check(request, params.get('state'));
  if (!code) return back('cancelado', headers);
  if (!ok) return back('fallo', headers);
  const connected = await redApi('/creador/instagram', {
    method: 'POST',
    jwt: buyer.jwt,
    body: { code },
  });
  return back(connected.ok ? 'listo' : (RESULT[connected.code ?? ''] ?? 'fallo'), headers);
}
