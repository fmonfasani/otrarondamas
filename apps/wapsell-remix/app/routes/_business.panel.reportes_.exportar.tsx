import type { LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { periodFrom, summaryCsv, type ReportSummary } from '~/utils/reports';

/**
 * SSD-RPT-001 D-RPT-04 A — the period's summary as CSV, for whoever sees Reportes (the API
 * checks REPORTS_VIEW). Same period as the screen: ?periodo= or ?desde=&hasta=.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const period = periodFrom(new URL(request.url).searchParams);
  try {
    const report = await apiRequest<ReportSummary>(
      token,
      `/reportes/resumen?desde=${encodeURIComponent(period.desde)}&hasta=${encodeURIComponent(period.hasta)}`,
    );
    return new Response(summaryCsv(report), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="reporte-${period.desde}-a-${period.hasta}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof ApiError) return new Response(error.message, { status: error.status });
    throw error;
  }
}
