import type { LoaderFunctionArgs } from 'react-router';
import { platformRequest } from '~/services/platform.server';
import { requireAuth } from '~/services/auth.server';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 4 — download one BPMN 2.0 version as a .bpmn file (opens in
 * any BPMN modeler). A resource route: no page.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Response('Versión no encontrada', { status: 404 });
  const version = await platformRequest<{ version: number; tipo: string; bpmnXml: string; proceso: { codigo: string } }>(
    token,
    `/desarrollo/versiones/${id}`,
  );
  const file = `${version.proceso.codigo}-v${version.version}-${version.tipo === 'ASIS' ? 'AS-IS' : 'TO-BE'}.bpmn`.replace(/[^\w.-]/g, '_');
  return new Response(version.bpmnXml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
