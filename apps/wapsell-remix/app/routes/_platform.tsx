import { platformRequest } from '~/services/platform.server';
import { PLATFORM_MFA_TEXT, PLATFORM_RESERVED_TEXT } from '~/utils/platform';
import { Form, Outlet, isRouteErrorResponse, useRouteError } from 'react-router';
import { data, type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';


/**
 * Wapsell platform administration area (OR-B4-020). Signed-in only, and only for the
 * platform administrators the API recognises (PLATFORM_ADMIN_EMAILS); a Business role,
 * even Owner, is not enough.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  await platformRequest(token, '/overview');
  return data({ authorized: true });
}

export default function PlatformAdminLayout() {
  return (
    <div data-area="platform-admin">
      <Outlet />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const denied = isRouteErrorResponse(error) && error.status === 403;
  const missing = isRouteErrorResponse(error) && error.status === 404;
  // Without the second factor, the panel would send an internal account straight back here: the
  // way out is to sign in again with the code.
  const needsCode = denied && error.data === PLATFORM_MFA_TEXT;
  return (
    <main className="flex min-h-screen items-center justify-center bg-[color:var(--background-default)] p-6 text-[color:var(--text-primary)]">
      <div className="max-w-md rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--text-secondary)]">Wapsell · Plataforma</p>
        <h1 className="mt-3 text-xl font-semibold">
          {denied ? 'Sección reservada' : missing ? 'No encontrado' : 'No pudimos cargar la plataforma'}
        </h1>
        <p className="mt-2 text-sm text-[color:var(--text-secondary)]">
          {denied
            ? isRouteErrorResponse(error) && error.data === PLATFORM_MFA_TEXT
              ? PLATFORM_MFA_TEXT
              : PLATFORM_RESERVED_TEXT
            : missing
              ? 'Ese negocio no existe.'
              : 'Probá de nuevo en unos minutos.'}
        </p>
        {needsCode ? (
          <Form method="post" action="/logout" className="mt-6">
            <button type="submit" className="text-sm font-medium text-[color:var(--action-primary-strong)] underline">
              Cerrar sesión y entrar con tu código
            </button>
          </Form>
        ) : (
          <a href="/panel" className="mt-6 inline-block text-sm font-medium text-[color:var(--action-primary-strong)] underline">
            Ir a mi panel
          </a>
        )}
      </div>
    </main>
  );
}
