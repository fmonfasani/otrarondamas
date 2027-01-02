import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, settle } from '~/services/api.server';
import { PageHeader } from '~/components/panel/PageParts';
import {
  LEVEL_LABELS,
  areaCount,
  areaLevel,
  profilesByFamily,
  withStoredRoles,
  type Level,
  type RoleCatalog,
} from '~/utils/roles';
import type { StoredRole } from '~/utils/team';

export const meta: MetaFunction = () => [{ title: 'Roles y permisos · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * Roles y permisos — OR-B4-060 stage B: what each role can do, by area and level. Read-only;
 * the data is the same matrix the API decides with. Creating and editing roles is stage C.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [catalog, stored] = await Promise.all([
    apiRequest<RoleCatalog>(token, '/memberships/roles'),
    // OR-B4-084: the roles this person may give, next to the fixed ones.
    settle(apiRequest<StoredRole[]>(token, '/memberships/roles-asignables')),
  ]);
  return data({
    catalog: withStoredRoles(catalog, stored ?? []),
    profiles: profilesByFamily(catalog, stored ?? []),
  });
}

type Catalog = RoleCatalog;
type Role = Catalog['roles'][number];

function LevelChip({ level }: { level: Level }) {
  return <span className={`ws-level ws-level--${level.toLowerCase()}`}>{LEVEL_LABELS[level]}</span>;
}

/** One card with a table: a first column, optional extra columns, then one column per role. */
function RoleTable<T extends { key: string; label: React.ReactNode }>(props: {
  id: string;
  title: string;
  first: string;
  extra?: { head: string; cell: (row: T) => React.ReactNode };
  rows: T[];
  roles: Role[];
  cell: (row: T, role: Role) => React.ReactNode;
}) {
  const { id, title, first, extra, rows, roles, cell } = props;
  return (
    <section className="ws-card" aria-labelledby={id}>
      <h2 id={id} className="ws-card__title">
        {title}
      </h2>
      <div className="ws-table-wrap">
        <table className="ws-table ws-table--roles">
          <thead>
            <tr>
              <th>{first}</th>
              {extra && <th>{extra.head}</th>}
              {roles.map((r) => (
                <th key={r.rol}>{r.nombre}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {extra && <td data-label={extra.head}>{extra.cell(row)}</td>}
                {roles.map((r) => (
                  <td key={r.rol} data-label={r.nombre}>
                    {cell(row, r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const NONE = <span className="ws-meta">—</span>;

export default function RolesPage() {
  const { catalog, profiles } = useLoaderData<typeof loader>();
  const { roles, areas } = catalog;
  return (
    <>
      <PageHeader eyebrow="Colaboradores" title="Roles y permisos" />
      <p className="ws-meta">
        ¿Necesitás que un rol haga otra cosa, o un rol nuevo?{' '}
        <Link className="ws-link" to="/panel/pedidos-wapsell">
          Pedíselo a Wapsell
        </Link>
        .
      </p>
      <p className="ws-notice">
        Esto es lo que hoy puede hacer cada rol. Los das desde Equipo; si necesitás cambiar uno, lo
        arma Wapsell. Borrar nunca elimina: deja el registro anulado.
      </p>

      <RoleTable
        id="roles-summary"
        title="Resumen por área"
        first="Área"
        roles={roles}
        rows={areas.map((area) => ({ key: area.id, label: area.nombre, area }))}
        cell={({ area }, r) => {
          const level = areaLevel(area, r.rol);
          if (!level) return NONE;
          const count = areaCount(area, r.rol);
          return (
            <>
              <LevelChip level={level} />{' '}
              <small className="ws-meta">
                {count.tiene} de {count.de}
              </small>
            </>
          );
        }}
      />

      {profiles.length > 0 && (
        <section className="ws-card" aria-labelledby="profiles-title">
          <h2 id="profiles-title" className="ws-card__title">
            Perfiles listos para usar
          </h2>
          <p className="ws-meta">
            Vienen con tu plan. Los das desde Equipo, igual que los demás roles.
          </p>
          {profiles.map((group) => (
            <div key={group.familia}>
              <h3>{group.familia}</h3>
              {group.perfiles.map((p) => (
                <details key={p.codigo}>
                  <summary>
                    <strong>{p.nombre}</strong> <span className="ws-meta">{p.descripcion}</span>
                  </summary>
                  <ul>
                    {p.areas.map((area) => (
                      <li key={area.nombre}>
                        <strong>{area.nombre}:</strong> {area.permisos.join(', ')}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          ))}
        </section>
      )}

      {areas.map((area) => (
        <RoleTable
          key={area.id}
          id={`area-${area.id}`}
          title={area.nombre}
          first="Permiso"
          roles={roles}
          extra={{ head: 'Nivel', cell: ({ p }) => <LevelChip level={p.nivel} /> }}
          rows={area.permisos.map((p) => ({
            key: p.codigo,
            p,
            label: (
              <>
                {p.nombre}
                {p.sensible && <small className="ws-meta"> · sensible</small>}
              </>
            ),
          }))}
          cell={({ p }, r) => (p.roles.includes(r.rol) ? <span aria-label="Sí">✓</span> : NONE)}
        />
      ))}

      {catalog.proximasPlantillas.length > 0 && (
        <p className="ws-meta">
          Plantillas nuevas, disponibles con el encendido de los roles nuevos:{' '}
          {catalog.proximasPlantillas.join(', ')}.
        </p>
      )}
    </>
  );
}
