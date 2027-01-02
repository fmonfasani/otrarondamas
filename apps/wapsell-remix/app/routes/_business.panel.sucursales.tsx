import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { Plus } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { PageHeader, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { BRANCH_STATES, branchUsage, cannotOpenReason, type Branch, type BranchList, type BranchPerson } from '~/utils/branches';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Sucursales · Wapsell' }];

/** SSD-SUC-001 stage E1 (SUC-V01, V02, V03 and V05): branches, points of sale and who works where. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [list, people] = await Promise.all([
    apiRequest<BranchList>(token, '/sucursales'),
    // The Owner's alone: for anybody else the API refuses and the card is not drawn.
    settle(apiRequest<{ personas: BranchPerson[] }>(token, '/sucursales/personas')),
  ]);
  const asked = new URL(request.url).searchParams.get('sucursal');
  const selected = list.sucursales.find((branch) => branch.id === asked) ?? list.sucursales[0] ?? null;
  return data({ list, people: people?.personas ?? null, selected });
}

type ActionData = { ok: boolean; message: string; form: string };
const DONE: Record<string, string> = {
  crear: 'Abriste la sucursal.',
  editar: 'Guardamos los datos.',
  desactivar: 'Desactivaste la sucursal. Su historial queda.',
  reactivar: 'La sucursal está activa.',
  tienda: 'Los pedidos de la tienda online van a esta sucursal.',
  'crear-punto': 'Agregaste el punto de venta.',
  'punto-estado': 'Guardamos el punto de venta.',
  persona: 'Guardamos dónde trabaja. Rige desde ahora.',
};

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const intent = text('intent');
  const branch = `/sucursales/${encodeURIComponent(text('id'))}`;
  const details = {
    nombre: text('nombre'),
    direccion: text('direccion'),
    telefono: text('telefono'),
    email: text('email'),
    responsableId: text('responsableId'),
  };
  const calls: Record<string, [path: string, method: string, body?: unknown]> = {
    crear: ['/sucursales', 'POST', { codigo: text('codigo'), ...details }],
    editar: [branch, 'PATCH', details],
    desactivar: [`${branch}/desactivar`, 'POST'],
    reactivar: [`${branch}/reactivar`, 'POST'],
    tienda: [`${branch}/tienda-online`, 'POST'],
    'crear-punto': [`${branch}/puntos-de-venta`, 'POST', { codigo: text('codigo'), nombre: text('nombre') }],
    'punto-estado': [
      `${branch}/puntos-de-venta/${encodeURIComponent(text('punto'))}`,
      'PATCH',
      { activo: text('activo') === 'true' },
    ],
    persona: [
      `/sucursales/personas/${encodeURIComponent(text('membershipId'))}`,
      'PUT',
      { todas: form.get('todas') === 'on', sucursalIds: form.getAll('sucursalIds').map(String) },
    ],
  };
  const call = Object.hasOwn(calls, intent) ? calls[intent] : undefined;
  if (!call) return data<ActionData>({ ok: false, message: 'No entendimos qué querías hacer.', form: intent }, { status: 400 });
  // Which card answers: each person has their own.
  const where = intent === 'persona' ? `persona-${text('membershipId')}` : intent;
  try {
    const [path, method, body] = call;
    await apiRequest(token, path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    return data<ActionData>({ ok: true, message: DONE[intent], form: where });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message, form: where }, { status: error.status });
    throw error;
  }
}

function Field({
  label,
  name,
  value,
  required,
  type = 'text',
  maxLength,
  hint,
}: Readonly<{ label: string; name: string; value?: string | null; required?: boolean; type?: string; maxLength: number; hint?: string }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">
        <input name={name} type={type} defaultValue={value ?? ''} required={required} maxLength={maxLength} />
      </span>
      {hint ? <span className="ws-field__hint">{hint}</span> : null}
    </label>
  );
}

function DetailFields({ branch, people }: Readonly<{ branch?: Branch; people: BranchPerson[] | null }>) {
  return (
    <>
      <Field label="Nombre" name="nombre" value={branch?.nombre} required maxLength={60} />
      <Field label="Dirección (opcional)" name="direccion" value={branch?.direccion} maxLength={200} />
      <Field label="Teléfono (opcional)" name="telefono" value={branch?.telefono} maxLength={40} />
      <Field label="Email (opcional)" name="email" type="email" value={branch?.email} maxLength={200} />
      <label className="ws-field">
        <span className="ws-field__label">Responsable (opcional)</span>
        <span className="ws-field__control">
          <select name="responsableId" defaultValue={branch?.responsable?.id ?? ''}>
            <option value="">Sin responsable</option>
            {(people ?? [])
              .filter((person) => person.usuarioId)
              .map((person) => (
                <option key={person.membershipId} value={person.usuarioId ?? ''}>
                  {person.nombre}
                </option>
              ))}
          </select>
        </span>
      </label>
    </>
  );
}

function StateButton({
  id,
  intent,
  busy,
  confirm,
  children,
}: Readonly<{ id: string; intent: string; busy: boolean; confirm?: string; children: string }>) {
  return (
    <Form
      method="post"
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="id" value={id} />
      <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>
        {children}
      </button>
    </Form>
  );
}

export default function BranchesPage() {
  const { list, people, selected } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const owner = layout?.user.rol === 'OWNER';
  const busy = useNavigation().state !== 'idle';
  const blocked = cannotOpenReason(list);
  const several = list.sucursales.length > 1;
  const note = (...forms: string[]) =>
    result && forms.includes(result.form) ? <ResultNote ok={result.ok} message={result.message} /> : null;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Sucursales"
        lead="Tus locales, sus puntos de venta y quién trabaja en cada uno."
      />
      <div className="ws-workspace">
        <div className="ws-stack">
          <section className="ws-card ws-card--table" aria-labelledby="branches-title">
            <h2 id="branches-title" className="ws-card__title">{branchUsage(list.plan)}</h2>
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Sucursal</th>
                    <th>Responsable</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {list.sucursales.map((branch) => (
                    <tr key={branch.id} aria-current={branch.id === selected?.id ? 'true' : undefined}>
                      <td>{branch.codigo}</td>
                      <td>
                        <Link className="ws-link" to={`?sucursal=${branch.id}`} preventScrollReset>
                          {branch.nombre}
                        </Link>
                        {branch.principal ? <small> · Principal</small> : null}
                        {several && branch.atiendeTienda ? <small> · Tienda online</small> : null}
                      </td>
                      <td>{branch.responsable?.nombre ?? '—'}</td>
                      <td>
                        <StatusPill tone={BRANCH_STATES[branch.estado].tone}>{BRANCH_STATES[branch.estado].label}</StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {owner && several && people ? (
            <section className="ws-card" aria-labelledby="people-title">
              <h2 id="people-title" className="ws-card__title">Dónde trabaja cada persona</h2>
              <p className="ws-field__hint">
                Cada persona ve y usa solo las ventas, los pedidos y las compras de sus sucursales. Con «Todas» también entra a las que abras después.
              </p>
              {people.map((person) => (
                <Form
                  method="post"
                  key={`${person.membershipId}-${person.todas}-${person.sucursalIds.join()}`}
                  className="ws-branch-person"
                >
                  <input type="hidden" name="intent" value="persona" />
                  <input type="hidden" name="membershipId" value={person.membershipId} />
                  <fieldset disabled={person.fijo || busy}>
                    <legend>{person.nombre}</legend>
                    <label className="ws-branch-person__option">
                      <input type="checkbox" name="todas" defaultChecked={person.todas} /> Todas
                    </label>
                    {list.sucursales
                      .filter((branch) => branch.estado !== 'INACTIVA' || person.sucursalIds.includes(branch.id))
                      .map((branch) => (
                        <label key={branch.id} className="ws-branch-person__option">
                          <input
                            type="checkbox"
                            name="sucursalIds"
                            value={branch.id}
                            defaultChecked={person.sucursalIds.includes(branch.id)}
                          />{' '}
                          {branch.nombre}
                        </label>
                      ))}
                    {person.fijo ? (
                      <span className="ws-field__hint">El Owner trabaja siempre en todas.</span>
                    ) : (
                      <button className="ws-button ws-button--outline ws-button--auto" type="submit">Guardar</button>
                    )}
                  </fieldset>
                  {note(`persona-${person.membershipId}`)}
                </Form>
              ))}
            </section>
          ) : null}
        </div>

        <aside className="ws-stack">
          {selected ? (
            <section className="ws-card" aria-labelledby="branch-title" key={selected.id}>
              <h2 id="branch-title" className="ws-card__title">{selected.nombre}</h2>
              {selected.estado === 'SOLO_LECTURA' ? (
                <p className="ws-field__hint">Quedó en solo lectura por el límite de tu plan: se puede mirar, no vender ni comprar.</p>
              ) : null}
              {owner ? (
                <Form method="post" className="ws-form">
                  <input type="hidden" name="intent" value="editar" />
                  <input type="hidden" name="id" value={selected.id} />
                  <DetailFields branch={selected} people={people} />
                  <button className="ws-button ws-button--primary" type="submit" disabled={busy}>Guardar datos</button>
                </Form>
              ) : (
                <p>{[selected.direccion, selected.telefono, selected.email].filter(Boolean).join(' · ') || 'Sin datos de contacto.'}</p>
              )}
              {note('editar', 'desactivar', 'reactivar', 'tienda')}
              {owner && several ? (
                <div className="ws-branch-actions">
                  {selected.estado === 'ACTIVA' && !selected.atiendeTienda ? (
                    <StateButton id={selected.id} intent="tienda" busy={busy}>Que atienda la tienda online</StateButton>
                  ) : null}
                  {selected.estado !== 'ACTIVA' ? (
                    <StateButton id={selected.id} intent="reactivar" busy={busy}>Activar</StateButton>
                  ) : null}
                  {selected.estado !== 'INACTIVA' && !selected.principal ? (
                    <StateButton
                      id={selected.id}
                      intent="desactivar"
                      busy={busy}
                      confirm={`¿Desactivar «${selected.nombre}»? No se va a poder vender desde ahí. Su historial queda.`}
                    >
                      Desactivar
                    </StateButton>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {selected ? (
            <section className="ws-card" aria-labelledby="points-title">
              <h2 id="points-title" className="ws-card__title">Puntos de venta de {selected.nombre}</h2>
              <ul className="ws-branch-points">
                {selected.puntosDeVenta.map((point) => (
                  <li key={point.id}>
                    <span>{point.codigo} · {point.nombre}</span>
                    {point.activo ? null : <StatusPill tone="muted">Desactivado</StatusPill>}
                    {owner ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="punto-estado" />
                        <input type="hidden" name="id" value={selected.id} />
                        <input type="hidden" name="punto" value={point.id} />
                        <input type="hidden" name="activo" value={String(!point.activo)} />
                        <button
                          className="ws-link"
                          type="submit"
                          disabled={busy}
                          aria-label={`${point.activo ? 'Desactivar' : 'Activar'} ${point.nombre}`}
                        >
                          {point.activo ? 'Desactivar' : 'Activar'}
                        </button>
                      </Form>
                    ) : null}
                  </li>
                ))}
              </ul>
              {owner && selected.estado === 'ACTIVA' ? (
                <Form method="post" className="ws-form ws-form--inline" key={selected.puntosDeVenta.length}>
                  <input type="hidden" name="intent" value="crear-punto" />
                  <input type="hidden" name="id" value={selected.id} />
                  <Field label="Código" name="codigo" required maxLength={10} />
                  <Field label="Nombre" name="nombre" required maxLength={60} />
                  <button className="ws-button ws-button--outline" type="submit" disabled={busy}>Agregar</button>
                </Form>
              ) : null}
              {note('crear-punto', 'punto-estado')}
            </section>
          ) : null}

          {owner ? (
            <section className="ws-card" aria-labelledby="new-title">
              <h2 id="new-title" className="ws-card__title">Abrir una sucursal</h2>
              {blocked ? (
                <>
                  <p>{blocked}</p>
                  {list.habilitada ? (
                    <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/plan">Ver tu plan</Link>
                  ) : null}
                </>
              ) : (
                <Form method="post" className="ws-form" key={list.sucursales.length}>
                  <input type="hidden" name="intent" value="crear" />
                  <Field
                    label="Código"
                    name="codigo"
                    required
                    maxLength={10}
                    hint="Corto y sin espacios, por ejemplo 02 o CENTRO. No se cambia después."
                  />
                  <DetailFields people={people} />
                  <button className="ws-button ws-button--primary" type="submit" disabled={busy}>
                    <Plus size={16} aria-hidden="true" /> Abrir sucursal
                  </button>
                </Form>
              )}
              {note('crear')}
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
