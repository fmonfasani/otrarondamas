import { ApiError, apiRequest } from './api.server';
import { PLATFORM_MFA_TEXT, PLATFORM_RESERVED_TEXT } from '~/utils/platform';

const MFA_HINT = /verificación en dos pasos|MFA/;

/** Platform data, or a clear refusal for anyone who is not a platform administrator. */
export async function platformRequest<T>(token: string, path: string): Promise<T> {
  try {
    return await apiRequest<T>(token, `/platform-admin${path}`);
  } catch (error) {
    // SPEC-PLT-001 D-PLT-01 A: an administrator whose session skipped MFA is told why.
    if (error instanceof ApiError && error.status === 403 && MFA_HINT.test(error.message)) {
      throw new Response(PLATFORM_MFA_TEXT, { status: 403 });
    }
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      throw new Response(PLATFORM_RESERVED_TEXT, { status: 403 });
    }
    if (error instanceof ApiError && error.status === 404)
      throw new Response('Negocio no encontrado', { status: 404 });
    throw error;
  }
}
