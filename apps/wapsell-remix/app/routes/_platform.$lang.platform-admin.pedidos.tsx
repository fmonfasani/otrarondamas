import { redirect, type LoaderFunctionArgs } from 'react-router';

/**
 * The Owners' requests («Pedidos») now live in Gestión de Desarrollo as CLIENTE tickets
 * (GESTION-DESARROLLO-SPEC v0.1, D-GD-2): old links land there.
 */
export function loader({ params }: LoaderFunctionArgs) {
  return redirect(`/${params.lang ?? 'es'}/platform-admin/desarrollo?origen=CLIENTE`);
}
