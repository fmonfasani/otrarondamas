import type { LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';
import { exportQuery } from '~/utils/stock-export';

/** SSD-PINV-001 INV-V07 — the filtered stock in Excel (the API checks, hides the cost and records it). */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return proxyFile(token, `/inventario/stock/exportar?${exportQuery(new URL(request.url).searchParams)}`);
}
