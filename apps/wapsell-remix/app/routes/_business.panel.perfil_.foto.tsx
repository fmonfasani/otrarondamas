import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Mi perfil — your profile photo (Owner, 2026-12-11). */
export async function loader({ request }: LoaderFunctionArgs) {
  return proxyFile(await requireAuth(request), '/auth/me/foto');
}
