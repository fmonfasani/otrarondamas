import { ApiError, apiRequest } from './api.server';
import { auditQuery, type AuditList } from '~/utils/audit';

/**
 * One page of the audit trail for a screen (Auditoría, Mercadería → Actividad): the list, or the
 * reason it cannot be shown (a wrong filter, or a role without the permission).
 */
export async function loadAuditPage(
  token: string,
  search: URLSearchParams,
  options: { extra?: Record<string, string>; forbidden: string; headers?: Record<string, string> },
): Promise<{ list: AuditList | null; error: string | null }> {
  const page = Math.max(1, Number(search.get('page')) || 1);
  try {
    const list = await apiRequest<AuditList>(token, `/auditoria?${auditQuery(search, { ...options.extra, page: String(page) })}`, {
      headers: options.headers,
    });
    return { list, error: null };
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return { list: null, error: error.message };
    if (error instanceof ApiError && error.status === 403) return { list: null, error: options.forbidden };
    throw error;
  }
}
