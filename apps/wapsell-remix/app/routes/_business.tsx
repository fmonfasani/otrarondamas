import { data, redirect, type LinksFunction, type LoaderFunctionArgs } from 'react-router';
import { Outlet, useLoaderData, useParams } from 'react-router';
import { useEffect } from 'react';
import { AppShell, type ShellUser } from '~/components/panel/AppShell';
import { LiveContext, useLiveSource } from '~/hooks/useLiveUpdates';
import { useUnreadAlerts } from '~/hooks/useUnreadAlerts';
import { requireAuth, getCurrentUser, sessionDossierState } from '~/services/auth.server';
import { ensurePushSubscription, TEAM_PUSH_SETTINGS } from '~/utils/push';
import { AlertsOffer } from '~/components/alerts/AlertsOffer';
import { dossierStanding } from '~/utils/team';
import { byPermission } from '~/utils/viewer';
import { playChime, unlockSound } from '~/utils/chime';
import { mergeRouteHeaders } from '~/utils/route-headers.server';
import { apiRequest, settle } from '~/services/api.server';
import { ALL_BRANCHES, branchChoice, everyBranch, saveBranchChoice } from '~/services/branch.server';
import { selectableBranches, type BranchOption } from '~/utils/branches';
import panelStyles from '../styles/panel.css?url';

export const headers = mergeRouteHeaders;
export const links: LinksFunction = () => [{ rel: 'stylesheet', href: panelStyles }];

/**
 * Business panel layout. Requires a staff session (anonymous visitors go to the login
 * page and come back). This layout is NOT a security boundary: the API authorizes every
 * call with the role matrix.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const user = await getCurrentUser(token);
  if (!user) throw new Response('No pudimos verificar tu sesión.', { status: 401 });
  // ADR-IDN-014: the internal Wapsell business has no business panel — its accounts administer
  // the platform.
  if (user.empresaInterna) throw redirect('/es/platform-admin');
  // OR-B4-075: a new Business enters its card first; until then the panel only opens «Tu plan».
  // The API keeps the store closed meanwhile; this only spares the team screens it cannot use yet.
  // OR-B4-076: only a Business that never had a card nor a gratificación (`bloquea`).
  if (user.planImpago?.bloquea && !new URL(request.url).pathname.endsWith('/panel/plan')) {
    throw redirect('/panel/plan');
  }
  const shellUser: ShellUser = {
    nombre: user.nombre ?? user.email,
    empresaNombre: user.empresaNombre ?? '',
    rol: user.rol ?? '',
    rolNegocio: user.rolNegocio ?? null,
    perfiles: user.perfiles,
    // Only asked with a stored role or added profiles (utils/viewer): the fixed ones go by name.
    permisosRol: byPermission(user) ? (user.permisosRol ?? []) : undefined,
    foto: user.foto ?? null,
    dossier: dossierStanding(user.rol ?? '', user.estadoLegajo, sessionDossierState(token)),
    suspension: user.suspension ?? null,
    planImpago: user.planImpago ?? null,
  };
  // SSD-SUC-001: the branches they work in, for the selector of the header.
  const [context, choice] = await Promise.all([
    settle(apiRequest<{ sucursales: BranchOption[]; hayVarias?: boolean }>(token, '/sucursales/mi-contexto', { headers: everyBranch() })),
    branchChoice(request),
  ]);
  const branches = context?.sucursales ?? [];
  const branch = choice && choice !== ALL_BRANCHES ? choice : null;
  // The saved branch is no longer theirs (it closed, or the Owner changed where they work): start again.
  if (context && branch && !selectableBranches(branches).some((option) => option.id === branch)) {
    const { pathname, search } = new URL(request.url);
    throw redirect(`${pathname}${search}`, { headers: { 'Set-Cookie': await saveBranchChoice(null) } });
  }
  return data({ user: shellUser, branches, branch, severalBranches: context?.hayVarias ?? false });
}

export default function BusinessLayout() {
  const { user, branches, branch, severalBranches } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  // E1/E2: one live stream per tab for the whole panel — the menu's unread count and the
  // Mensajes screen share it.
  const live = useLiveSource('/panel/mensajes/eventos');
  const unread = useUnreadAlerts(live);
  // E3: a browser that already allowed notifications keeps its push subscription current.
  useEffect(() => {
    void ensurePushSubscription();
  }, []);
  // Fase 3: a new paid order rings on any panel page. Browsers allow sound only after a click.
  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound, { once: true });
    const off = live.subscribe('pedido', (data) => {
      if (data?.nuevo === true) playChime();
    });
    return () => {
      document.removeEventListener('pointerdown', unlockSound);
      off();
    };
  }, [live]);
  return (
    <LiveContext.Provider value={live}>
      <AppShell user={user} lang={lang} unread={unread.total} branches={branches} branch={branch} severalBranches={severalBranches}>
        {/* Owner 2026-12-28: offered the first time; after that, from Mensajes. */}
        <AlertsOffer
          quiet
          settingsUrl={TEAM_PUSH_SETTINGS}
          text="Activá los avisos para enterarte al instante cuando un cliente te escribe, aunque Wapsell esté cerrado."
        />
        <Outlet />
      </AppShell>
    </LiveContext.Provider>
  );
}
