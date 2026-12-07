import { ApiError, apiRequest } from './api.server';

/** Platform data, or a clear refusal for anyone who is not a platform administrator. */
export async function platformRequest<T>(token: string, path: string): Promise<T> {
  try {
    return await apiRequest<T>(token, `/platform-admin${path}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      throw new Response('Esta sección es solo para el equipo administrador de Wapsell.', {
        status: 403,
      });
    }
    if (error instanceof ApiError && error.status === 404)
      throw new Response('Negocio no encontrado', { status: 404 });
    throw error;
  }
}
