import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime } from '~/utils/format';
import { FileClock, MailPlus, UserX, Users } from 'lucide-react';
import { KpiCards, PageHeader } from '~/components/panel/PageParts';
import { initials } from '~/components/panel/AppShell';
import {
  currentChoice,
  invitationRoleLabel,
  ROLE_LABELS,
  memberRoleLabel,
  profileEnd,
  profileOptionsFor,
  riskNote,
  roleChoice,
  roleGroups,
  storedRoleOptions,
  STATUS_INFO,
  canChangeStatus,
  canRemove,
  dossierInfo,
  formatCuil,
  handOverTargets,
  identityInfo,
  invitationActions,
  invitationState,
  roleOptionsFor,
  grantableRoles,
  canDelegateRoles,
  teamOrder,
  looksLikeEmail,
  missingSentence,
  type Invitation,
  type RoleOption,
  type StoredRole,
  type TeamMember,
} from '~/utils/team';

export const meta: MetaFunction = () => [{ title: 'Equipo · Wapsell' }];
export const handle = { pageHeader: true };

/** The cards: active people, dossiers waiting for approval, pending invitations and suspended access. */
export function teamKpis(
  team: ReadonlyArray<{ status: string; estadoLegajo: string | null }>,
  invitations: number,
) {
  return {
    active: team.filter((m) => m.status === 'ACTIVE').length,
    pendingDossiers: team.filter((m) => m.estadoLegajo === 'PENDIENTE').length,
    invitations,
    suspended: team.filter((m) => m.status === 'SUSPENDED').length,
  };
}

/**
 * Equipo — who works in the Business: invite with a role, see pending invitations,
 * approve dossiers (RF-17) and suspend/reactivate access. Viewing needs USERS_VIEW and
 * managing USERS_MANAGE (Owner and Admin); the API enforces both.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const team = await apiRequest<TeamMember[]>(token, '/memberships');
    const [invitations, storedRoles] = await Promise.all([
      settle(apiRequest<Invitation[]>(token, '/invitaciones')),
      // OR-B4-084: only what this person may give.
      settle(apiRequest<StoredRole[]>(token, '/memberships/roles-asignables')),
    ]);
    return data({
      team,
      invitations: invitations ?? [],
      storedRoles: storedRoleOptions(storedRoles ?? []),
      canManage: invitations !== null,
      denied: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return data({
        team: [] as TeamMember[],
        invitations: [] as Invitation[],
        storedRoles: [] as RoleOption[],
        canManage: false,
        denied: true,
      });
    }
    throw error;
  }
}

type ActionData =
  | {
      ok: true;
      intent: 'invite' | 'resend-invite';
      message: string;
      link: string;
      emailSent: boolean;
    }
  | { ok: boolean; intent: string; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent'));
  const id = (name: string) => encodeURIComponent(String(form.get(name) ?? ''));
  try {
    if (intent === 'invite') {
      const email = String(form.get('email') ?? '')
        .trim()
        .toLowerCase();
      const choice = roleChoice(String(form.get('rol') ?? ''));
      if (!looksLikeEmail(email))
        return data<ActionData>(
          { ok: false, intent, message: 'Revisá el email.' },
          { status: 400 },
        );
      if (!choice) {
        return data<ActionData>({ ok: false, intent, message: 'Elegí un rol.' }, { status: 400 });
      }
      const result = await apiRequest<{ linkActivacion: string; emailEnviado: boolean }>(
        token,
        '/invitaciones',
        {
          method: 'POST',
          body: JSON.stringify({ email, ...choice }),
        },
      );
      return data<ActionData>({
        ok: true,
        intent: 'invite',
        message: result.emailEnviado
          ? `Le mandamos la invitación a ${email}.`
          : `Invitación creada, pero no pudimos mandar el email. Copiá el link y mandáselo a ${email}.`,
        link: result.linkActivacion,
        emailSent: result.emailEnviado,
      });
    }
    if (intent === 'approve') {
      const result = await apiRequest<{ aprobado?: boolean; faltantes?: string[] }>(
        token,
        `/legajo/${id('usuarioId')}/aprobar`,
        {
          method: 'PATCH',
        },
      );
      if (result.aprobado === false) {
        return data<ActionData>({
          ok: false,
          intent,
          message: missingSentence(result.faltantes ?? []),
        });
      }
      return data<ActionData>({
        ok: true,
        intent,
        message: 'Legajo aprobado. Ya puede operar (tiene que volver a ingresar).',
      });
    }
    if (intent === 'suspend' || intent === 'reactivate') {
      await apiRequest(token, `/memberships/${id('membershipId')}/${intent}`, { method: 'PATCH' });
      return data<ActionData>({
        ok: true,
        intent,
        message: intent === 'suspend' ? 'Acceso suspendido.' : 'Acceso reactivado.',
      });
    }
    if (intent === 'delegate') {
      // OR-B4-060 C2 — only the Owner lets an Administrador assign (lesser) roles.
      const asignaRoles = String(form.get('asignaRoles')) === 'true';
      await apiRequest(token, `/memberships/${id('membershipId')}/asigna-roles`, {
        method: 'PATCH',
        body: JSON.stringify({ asignaRoles }),
      });
      return data<ActionData>({
        ok: true,
        intent,
        message: asignaRoles
          ? 'Listo: ahora puede asignar roles menores e invitar.'
          : 'Listo: ya no puede asignar roles ni invitar.',
      });
    }
    if (intent === 'role') {
      // OR-B4-060 — change a person's role; it applies on their next request.
      const choice = roleChoice(String(form.get('rol') ?? ''));
      if (!choice) {
        return data<ActionData>({ ok: false, intent, message: 'Elegí un rol.' }, { status: 400 });
      }
      await apiRequest(token, `/memberships/${id('membershipId')}/rol`, {
        method: 'PATCH',
        body: JSON.stringify({ ...choice, ...optionalText(form, 'motivo') }),
      });
      return data<ActionData>({
        ok: true,
        intent,
        message: `Listo: ahora ${'rol' in choice ? `es ${ROLE_LABELS[choice.rol]}` : 'tiene el rol que elegiste'}. Ya puede hacer lo de su nuevo rol.`,
      });
    }
    if (intent === 'add-profile') {
      // OR-B4-088 — a profile besides the main role; the permissions add up.
      const choice = roleChoice(String(form.get('rol') ?? ''));
      if (!choice) {
        return data<ActionData>({ ok: false, intent, message: 'Elegí un perfil.' }, { status: 400 });
      }
      const added = await apiRequest<{ nombre: string; hasta: string | null }>(
        token,
        `/memberships/${id('membershipId')}/perfiles`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...choice,
            ...optionalText(form, 'motivo'),
            ...optionalText(form, 'hasta'),
          }),
        },
      );
      const end = profileEnd(added);
      return data<ActionData>({
        ok: true,
        intent,
        message: `Listo: sumamos «${added.nombre}»${end ? ` hasta el ${end}` : ''}. Ya puede usarlo.`,
      });
    }
    if (intent === 'remove-profile') {
      await apiRequest(
        token,
        `/memberships/${id('membershipId')}/perfiles/${id('perfilId')}/baja`,
        { method: 'POST' },
      );
      return data<ActionData>({
        ok: true,
        intent,
        message: 'Perfil quitado: ya no puede hacer lo que le sumaba.',
      });
    }
    if (intent === 'handover') {
      // OR-B4-060 — their chats and the deliveries not yet on the way go to someone else.
      const to = String(form.get('aMembershipId') ?? '');
      if (!to) {
        return data<ActionData>(
          { ok: false, intent, message: 'Elegí a quién le pasás el trabajo.' },
          { status: 400 },
        );
      }
      const moved = await apiRequest<{ chats: number; entregas: number }>(
        token,
        `/memberships/${id('membershipId')}/traspaso`,
        { method: 'POST', body: JSON.stringify({ aMembershipId: to }) },
      );
      return data<ActionData>({ ok: true, intent, message: handOverSentence(moved) });
    }
    if (intent === 'reject') {
      // OR-B4-060 — the dossier goes back to the person with a reason.
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 5) {
        return data<ActionData>(
          { ok: false, intent, message: 'Escribí qué tiene que corregir (al menos 5 letras).' },
          { status: 400 },
        );
      }
      await apiRequest(token, `/legajo/${id('usuarioId')}/rechazar`, {
        method: 'PATCH',
        body: JSON.stringify({ motivo }),
      });
      return data<ActionData>({
        ok: true,
        intent,
        message:
          'Legajo rechazado. La persona ve el motivo en Mi legajo; cuando lo corrija vuelve a revisión.',
      });
    }
    if (intent === 'remove') {
      // OR-B4-060 — removal for good (logical); pending work goes to someone else first.
      const to = String(form.get('aMembershipId') ?? '');
      const done = await apiRequest<{ chats: number; entregas: number }>(
        token,
        `/memberships/${id('membershipId')}/baja`,
        { method: 'POST', body: JSON.stringify(to ? { aMembershipId: to } : {}) },
      );
      const moved = done.chats || done.entregas ? ` ${handOverSentence(done)}` : '';
      return data<ActionData>({
        ok: true,
        intent,
        message: `Dado de baja: ya no puede entrar. Su historial queda guardado.${moved}`,
      });
    }
    if (intent === 'cancel-invite') {
      await apiRequest(token, `/invitaciones/${id('invitationId')}/anular`, { method: 'POST' });
      return data<ActionData>({
        ok: true,
        intent,
        message: 'Invitación anulada: el link ya no sirve.',
      });
    }
    if (intent === 'resend-invite') {
      const result = await apiRequest<{ linkActivacion: string; emailEnviado: boolean }>(
        token,
        `/invitaciones/${id('invitationId')}/reenviar`,
        { method: 'POST' },
      );
      return data<ActionData>({
        ok: true,
        intent: 'resend-invite',
        message: result.emailEnviado
          ? 'Invitación reenviada con un link nuevo (vence en 7 días). El link anterior ya no sirve.'
          : 'Generamos un link nuevo, pero no pudimos mandar el email. Copialo y mandáselo.',
        link: result.linkActivacion,
        emailSent: result.emailEnviado,
      });
    }
    if (intent === 'mfa-reset') {
      // OR-B4-044 — the Owner resets a teammate's second factor (lost phone).
      const done = await apiRequest<{ reseteado: boolean }>(
        token,
        `/auth/mfa/equipo/${id('membershipId')}/resetear`,
        { method: 'PATCH' },
      );
      return data<ActionData>({
        ok: true,
        intent,
        message: done.reseteado
          ? 'Verificación reseteada: la próxima vez que ingrese la configura de nuevo.'
          : 'No tenía la verificación activada; no hubo nada que resetear.',
      });
    }
    return data<ActionData>({ ok: false, intent, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError)
      return data<ActionData>(
        { ok: false, intent, message: error.message },
        { status: error.status },
      );
    throw error;
  }
}

/** A field of the form when it was filled in. */
function optionalText(form: FormData, name: string) {
  const value = String(form.get(name) ?? '').trim();
  return value ? { [name]: value } : {};
}

/** What a hand-over moved, in words. */
export function handOverSentence(moved: { chats: number; entregas: number }) {
  const parts: string[] = [];
  if (moved.chats) parts.push(`${moved.chats} ${moved.chats === 1 ? 'chat' : 'chats'}`);
  if (moved.entregas) {
    parts.push(`${moved.entregas} ${moved.entregas === 1 ? 'entrega' : 'entregas'}`);
  }
  if (parts.length === 0) return 'No tenía chats ni entregas pendientes para pasar.';
  return `Listo: pasamos ${parts.join(' y ')}. Las entregas que ya están en camino siguen con quien las lleva.`;
}

export default function Equipo() {
  const { team, invitations, storedRoles, canManage, denied } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const viewer = team.find((m) => m.isViewer);
  const viewerRole = viewer?.role ?? null;
  // OR-B4-060 C2: an Administrador assigns roles only when the Owner let them.
  const viewerAssigns = viewerRole === 'OWNER' || Boolean(viewer?.asignaRoles);

  if (denied) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Colaboradores" title="Equipo" />
        <p className="ws-alert" role="alert">
          Solo el Owner y los administradores ven el equipo.
        </p>
      </div>
    );
  }
  const kpis = teamKpis(
    team,
    canManage ? invitations.filter((i) => invitationState(i).label === 'Pendiente').length : 0,
  );
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Colaboradores"
        title="Equipo"
        lead="Invitá a quienes trabajan con vos, elegí qué puede hacer cada uno y aprobá sus legajos."
      />
      <KpiCards
        label="Tu equipo"
        items={[
          { icon: Users, tone: 'blue', value: kpis.active, label: 'Personas activas' },
          {
            icon: FileClock,
            tone: 'yellow',
            value: kpis.pendingDossiers,
            label: 'Legajos por aprobar',
          },
          {
            icon: MailPlus,
            tone: 'green',
            value: kpis.invitations,
            label: 'Invitaciones pendientes',
          },
          { icon: UserX, tone: 'red', value: kpis.suspended, label: 'Suspendidos' },
        ]}
      />
      {result && (
        <div className={result.ok ? 'ws-notice' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          <p>{result.message}</p>
          {'link' in result && !result.emailSent && <CopyLink link={result.link} />}
        </div>
      )}
      <div className="ws-team">
        {canManage && <InviteCard roles={[...grantableRoles(viewerRole, viewerAssigns), ...storedRoles]} />}
        <TeamTable
          team={team}
          canManage={canManage}
          viewerRole={viewerRole}
          viewerAssigns={viewerAssigns}
          storedRoles={storedRoles}
        />
        {canManage && invitations.length > 0 && <InvitationsCard invitations={invitations} />}
      </div>
    </div>
  );
}

function CopyLink({ link }: Readonly<{ link: string }>) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ws-copy">
      <input
        readOnly
        value={link}
        aria-label="Link de invitación"
        onFocus={(event) => event.currentTarget.select()}
      />
      <button
        type="button"
        className="ws-button ws-button--outline ws-button--auto"
        onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}
      >
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

/** The options of a role select; the ready-made profiles go grouped by area (OR-B4-087). */
function RoleChoices({ roles }: Readonly<{ roles: readonly RoleOption[] }>) {
  const { plain, groups } = roleGroups(roles);
  const option = (r: RoleOption) => (
    <option key={r.value} value={r.value}>
      {r.label}
    </option>
  );
  return (
    <>
      {plain.map(option)}
      {groups.map((g) => (
        <optgroup key={g.familia} label={g.familia}>
          {g.options.map(option)}
        </optgroup>
      ))}
    </>
  );
}

function InviteCard({
  roles,
}: Readonly<{ roles: readonly RoleOption[] }>) {
  const navigation = useNavigation();
  const [rol, setRol] = useState<string>(
    roles.some((r) => r.value === 'VENDEDOR') ? 'VENDEDOR' : (roles[0]?.value ?? ''),
  );
  const busy = navigation.state !== 'idle' && navigation.formData?.get('intent') === 'invite';
  const help = roles.find((r) => r.value === rol)?.help;
  if (roles.length === 0) {
    return (
      <section className="ws-card" aria-labelledby="invite-title">
        <h2 id="invite-title" className="ws-card__title">
          Invitar a alguien
        </h2>
        <p className="ws-notice">
          Invitar es darle un rol a alguien. El Owner todavía no te habilitó para asignar roles.
        </p>
      </section>
    );
  }
  return (
    <section className="ws-card" aria-labelledby="invite-title">
      <h2 id="invite-title" className="ws-card__title">
        Invitar a alguien
      </h2>
      <Form method="post" className="ws-team__invite">
        <input type="hidden" name="intent" value="invite" />
        <label className="ws-field">
          <span className="ws-field__label">Email</span>
          <span className="ws-field__control">
            <input
              name="email"
              type="email"
              required
              placeholder="nombre@ejemplo.com"
              autoComplete="off"
            />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Rol</span>
          <span className="ws-field__control">
            <select name="rol" value={rol} onChange={(event) => setRol(event.target.value)}>
              <RoleChoices roles={roles} />
            </select>
          </span>
          <small className="ws-meta">{help}</small>
        </label>
        <button
          className="ws-button ws-button--primary ws-button--auto"
          type="submit"
          disabled={busy}
        >
          {busy ? 'Invitando…' : 'Mandar invitación'}
        </button>
      </Form>
      <p className="ws-meta">
        La invitación vence en 7 días. Antes de operar, la persona completa su legajo y vos lo
        aprobás.
      </p>
    </section>
  );
}

function TeamTable({
  team,
  canManage,
  viewerRole,
  viewerAssigns,
  storedRoles,
}: Readonly<{
  team: TeamMember[];
  canManage: boolean;
  viewerRole: string | null;
  viewerAssigns: boolean;
  storedRoles: readonly RoleOption[];
}>) {
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  return (
    <section className="ws-card" aria-labelledby="team-title">
      <h2 id="team-title" className="ws-card__title">
        {team.length} {team.length === 1 ? 'persona' : 'personas'}
      </h2>
      <div className="ws-table-wrap">
        <table className="ws-table ws-table--list ws-table--team">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Rol</th>
              <th>Estado</th>
              {canManage && <th aria-label="Acciones" />}
            </tr>
          </thead>
          <tbody>
            {teamOrder(team).map((member) => {
              const status = STATUS_INFO[member.status] ?? { label: member.status, tone: 'muted' };
              const dossier = dossierInfo(member.estadoLegajo);
              return (
                <tr key={member.membershipId}>
                  <td>
                    <span className="ws-person">
                      <span className="ws-person__avatar" aria-hidden="true">
                        {initials(member.nombre)}
                      </span>
                      <span className="ws-person__text">
                        <b>{member.isViewer ? `${member.nombre} (vos)` : member.nombre}</b>
                        <small>{member.email}</small>
                      </span>
                    </span>
                  </td>
                  <td>
                    {memberRoleLabel(member)}
                    {(member.perfiles ?? []).map((p) => (
                      <small key={p.id} className="ws-meta">
                        + {p.nombre}
                        {p.hasta ? ` (hasta el ${profileEnd(p)})` : ''}
                      </small>
                    ))}
                  </td>
                  <td>
                    <span className="ws-team__chips">
                      <span className={`ws-chip ws-chip--${status.tone}`}>{status.label}</span>
                      {member.role !== 'OWNER' && (
                        <span className={`ws-chip ws-chip--${dossier.tone}`}>{dossier.label}</span>
                      )}
                      {member.role !== 'OWNER' && identityInfo(member.identidad?.estado) && (
                        <span
                          className={`ws-chip ws-chip--${identityInfo(member.identidad?.estado)?.tone}`}
                        >
                          {identityInfo(member.identidad?.estado)?.label}
                        </span>
                      )}
                    </span>
                    {member.estadoLegajo === 'RECHAZADO' && member.rechazoMotivo && (
                      <small className="ws-meta">Rechazado: {member.rechazoMotivo}</small>
                    )}
                    {member.role !== 'OWNER' && member.identidad?.estado === 'VERIFICADA' && (
                      <small className="ws-meta">
                        ARCA: {member.identidad.nombreArca} · CUIL{' '}
                        {formatCuil(member.identidad.cuil)}
                      </small>
                    )}
                    {member.role !== 'OWNER' &&
                      member.identidad?.motivo &&
                      member.identidad.estado !== 'PENDIENTE' &&
                      member.identidad.estado !== 'VERIFICADA' && (
                        <small className="ws-meta">
                          {member.identidad.motivo}
                          {member.identidad.nombreArca
                            ? ` En ARCA figura: ${member.identidad.nombreArca}.`
                            : ''}
                        </small>
                      )}
                  </td>
                  {canManage && (
                    <td className="ws-team__actions">
                      {member.estadoLegajo === 'PENDIENTE' && member.usuarioId && (
                        <Form method="post">
                          <input type="hidden" name="intent" value="approve" />
                          <input type="hidden" name="usuarioId" value={member.usuarioId} />
                          <button
                            className="ws-button ws-button--outline ws-button--auto"
                            type="submit"
                            disabled={busy}
                          >
                            Aprobar legajo
                          </button>
                        </Form>
                      )}
                      <MemberTools
                        member={member}
                        team={team}
                        viewerRole={viewerRole}
                        viewerAssigns={viewerAssigns}
                        storedRoles={storedRoles}
                        busy={busy}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * OR-B4-060: change the role and hand over the pending work, folded under «Más acciones» so the
 * row stays short.
 */
function MemberTools({
  member,
  team,
  viewerRole,
  viewerAssigns,
  storedRoles,
  busy,
}: Readonly<{
  member: TeamMember;
  team: TeamMember[];
  viewerRole: string | null;
  viewerAssigns: boolean;
  storedRoles: readonly RoleOption[];
  busy: boolean;
}>) {
  const fixedRoles = roleOptionsFor(member, viewerRole, viewerAssigns);
  const roles = fixedRoles.length > 0 ? [...fixedRoles, ...storedRoles] : [];
  const addable = profileOptionsFor(member, viewerRole, viewerAssigns, storedRoles);
  const added = fixedRoles.length > 0 ? (member.perfiles ?? []) : [];
  const canDelegate = canDelegateRoles(member, viewerRole);
  const targets = handOverTargets(team, member);
  const canHandOver = !member.isViewer && canChangeStatus(member, viewerRole) && targets.length > 0;
  const canSuspend = canChangeStatus(member, viewerRole);
  const canResetMfa = viewerRole === 'OWNER' && member.role !== 'OWNER' && !member.isViewer;
  const canReject =
    member.estadoLegajo === 'PENDIENTE' && Boolean(member.usuarioId) && member.role !== 'OWNER';
  const removable = canRemove(member, viewerRole);
  if (member.status === 'INACTIVE') return null;
  if (
    roles.length === 0 &&
    !canDelegate &&
    !canHandOver &&
    !canSuspend &&
    !canResetMfa &&
    !canReject &&
    !removable
  ) {
    return null;
  }
  return (
    <details className="ws-team__more">
      <summary className="ws-button ws-button--outline ws-button--auto">Más acciones</summary>
      <div className="ws-team__more-body">
        {canDelegate && (
          <Form method="post" className="ws-team__inline">
            <input type="hidden" name="intent" value="delegate" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <input type="hidden" name="asignaRoles" value={member.asignaRoles ? 'false' : 'true'} />
            <p className="ws-meta ws-team__grow">
              {member.asignaRoles
                ? 'Puede asignar roles menores al suyo e invitar.'
                : 'No puede asignar roles ni invitar.'}
            </p>
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              {member.asignaRoles ? 'Quitar: asignar roles' : 'Permitir asignar roles'}
            </button>
          </Form>
        )}
        {canSuspend && (
          <Form
            method="post"
            onSubmit={(event) => {
              if (
                member.status === 'ACTIVE' &&
                !window.confirm(
                  `¿Suspender a ${member.nombre}? No va a poder ingresar hasta que lo reactives.`,
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input
              type="hidden"
              name="intent"
              value={member.status === 'ACTIVE' ? 'suspend' : 'reactivate'}
            />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              {member.status === 'ACTIVE' ? 'Suspender' : 'Reactivar'}
            </button>
          </Form>
        )}
        {canResetMfa && (
          <Form
            method="post"
            onSubmit={(event) => {
              if (
                !window.confirm(
                  `¿Resetear la verificación en dos pasos de ${member.nombre}? Va a entrar solo con su contraseña hasta que la active de nuevo.`,
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="intent" value="mfa-reset" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Resetear verificación
            </button>
          </Form>
        )}
        {roles.length > 0 && (
          <Form
            method="post"
            className="ws-team__inline"
            onSubmit={(event) => {
              const chosen = new FormData(event.currentTarget).get('rol');
              const label = roles.find((r) => r.value === String(chosen))?.label ?? chosen;
              if (!window.confirm(`¿Cambiar el rol de ${member.nombre} a ${label}?`)) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="intent" value="role" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <label>
              <span>Rol</span>
              <select name="rol" defaultValue={currentChoice(member)}>
                <RoleChoices roles={roles} />
              </select>
            </label>
            {added.length > 0 && viewerRole === 'OWNER' && <ReasonField />}
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Cambiar rol
            </button>
          </Form>
        )}
        {added.map((profile) => (
          <Form key={profile.id} method="post" className="ws-team__inline">
            <input type="hidden" name="intent" value="remove-profile" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <input type="hidden" name="perfilId" value={profile.id} />
            <p className="ws-meta ws-team__grow">
              También es {profile.nombre}
              {profile.hasta ? `, hasta el ${profileEnd(profile)}` : ''}.
            </p>
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
              aria-label={`Quitar el perfil ${profile.nombre} a ${member.nombre}`}
            >
              Quitar perfil
            </button>
          </Form>
        ))}
        {addable.length > 0 && (
          <Form method="post" className="ws-team__inline">
            <input type="hidden" name="intent" value="add-profile" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <label>
              <span>Sumarle un perfil</span>
              <select name="rol" defaultValue="" required>
                <option value="" disabled>
                  Elegí un perfil
                </option>
                <RoleChoices roles={addable} />
              </select>
            </label>
            {viewerRole === 'OWNER' && (
              <>
                <label>
                  <span>Hasta (opcional)</span>
                  <input type="date" name="hasta" />
                </label>
                <ReasonField />
              </>
            )}
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Sumar perfil
            </button>
          </Form>
        )}
        {riskNote(member) && <p className="ws-meta">{riskNote(member)}</p>}
        {canHandOver && (
          <Form
            method="post"
            className="ws-team__inline"
            onSubmit={(event) => {
              if (
                !window.confirm(
                  `¿Pasar los chats y las entregas pendientes de ${member.nombre} a la persona elegida?`,
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="intent" value="handover" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <label>
              <span>Pasar su trabajo a</span>
              <select name="aMembershipId" defaultValue="" required>
                <option value="" disabled>
                  Elegí a alguien
                </option>
                {targets.map((t) => (
                  <option key={t.membershipId} value={t.membershipId}>
                    {t.isViewer ? `${t.nombre} (vos)` : t.nombre} · {memberRoleLabel(t)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Pasar chats y entregas
            </button>
          </Form>
        )}
        {canReject && (
          <Form method="post" className="ws-team__inline">
            <input type="hidden" name="intent" value="reject" />
            <input type="hidden" name="usuarioId" value={member.usuarioId ?? ''} />
            <label className="ws-team__grow">
              <span>Qué tiene que corregir</span>
              <input
                name="motivo"
                required
                minLength={5}
                maxLength={500}
                placeholder="Ej.: la foto del DNI no se lee"
              />
            </label>
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Rechazar legajo
            </button>
          </Form>
        )}
        {removable && (
          <Form
            method="post"
            className="ws-team__inline ws-team__danger"
            onSubmit={(event) => {
              if (
                !window.confirm(
                  `¿Dar de baja a ${member.nombre}? Deja de poder entrar y no se puede reactivar. Su historial queda guardado.`,
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="intent" value="remove" />
            <input type="hidden" name="membershipId" value={member.membershipId} />
            {targets.length > 0 && (
              <label>
                <span>Si tiene trabajo pendiente, pasárselo a</span>
                <select name="aMembershipId" defaultValue="">
                  <option value="">Nadie (no tiene pendientes)</option>
                  {targets.map((t) => (
                    <option key={t.membershipId} value={t.membershipId}>
                      {t.isViewer ? `${t.nombre} (vos)` : t.nombre} ·{' '}
                      {memberRoleLabel(t)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Dar de baja
            </button>
          </Form>
        )}
      </div>
    </details>
  );
}

/** OR-B4-088 D-PRO-04: the API asks for it only when the sum is a risky combination. */
function ReasonField() {
  return (
    <label className="ws-team__grow">
      <span>Motivo (si la combinación es riesgosa)</span>
      <input name="motivo" minLength={5} maxLength={500} placeholder="Ej.: somos dos en el local" />
    </label>
  );
}

function InvitationsCard({ invitations }: Readonly<{ invitations: Invitation[] }>) {
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  return (
    <section className="ws-card" aria-labelledby="invitations-title">
      <h2 id="invitations-title" className="ws-card__title">
        Invitaciones
      </h2>
      <ul className="ws-payments">
        {invitations.map((invitation) => {
          const state = invitationState(invitation);
          return (
            <li key={invitation.id}>
              <span>
                <b>{invitation.email}</b>
                <small>
                  {invitationRoleLabel(invitation)} · enviada{' '}
                  {formatDateTime(invitation.createdAt)}
                </small>
              </span>
              <span className="ws-team__invite-actions">
                <span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span>
                <InvitationButtons invitation={invitation} busy={busy} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function InvitationButtons({
  invitation,
  busy,
}: Readonly<{ invitation: Invitation; busy: boolean }>) {
  const can = invitationActions(invitation);
  return (
    <>
      {can.resend && (
        <Form method="post">
          <input type="hidden" name="intent" value="resend-invite" />
          <input type="hidden" name="invitationId" value={invitation.id} />
          <button
            className="ws-button ws-button--outline ws-button--auto"
            type="submit"
            disabled={busy}
          >
            Reenviar
          </button>
        </Form>
      )}
      {can.cancel && (
        <Form
          method="post"
          onSubmit={(event) => {
            if (
              !window.confirm(
                `¿Anular la invitación a ${invitation.email}? El link deja de servir.`,
              )
            ) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="intent" value="cancel-invite" />
          <input type="hidden" name="invitationId" value={invitation.id} />
          <button
            className="ws-button ws-button--outline ws-button--auto"
            type="submit"
            disabled={busy}
          >
            Anular
          </button>
        </Form>
      )}
    </>
  );
}
