import { json, type LoaderFunctionArgs, type MetaFunction } from '@remix-run/node';
import { useLoaderData } from '@remix-run/react';
import { requireAuth } from '~/services/auth.server';
import { apiRequest } from '~/services/api.server';
import { SectionTabs } from '~/components/panel/PageParts';
import { LEVEL_LABELS, areaCount, areaLevel, type RoleCatalog } from '~/utils/roles';

export const meta: MetaFunction = () => [{ title: 'Roles y permisos · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * Roles y permisos — OR-B4-060 stage B: what each role can do, by area and level. Read-only;
 * the data is the same matrix the API decides with. Creating and editing roles is stage C.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const catalog = await apiRequest<RoleCatalog>(token, '/memberships/roles');
  return json({ catalog });
}

export default function RolesPage() {
  const { catalog } = useLoaderData<typeof loader>();
  const { roles, areas } = catalog;
  return (
    <>
      <SectionTabs />
      <p className="ws-notice">
        Esto es lo que hoy puede hacer cada rol. Por ahora no se puede cambiar: crear y editar roles
        y perfiles llega en la próxima etapa. Borrar nunca elimina: deja el registro anulado.
      </p>

      <section className="ws-card" aria-labelledby="roles-summary">
        <h2 id="roles-summary" className="ws-card__title">
          Resumen por área
        </h2>
        <div className="ws-table-wrap">
          <table className="ws-table ws-table--roles">
            <thead>
              <tr>
                <th>Área</th>
                {roles.map((r) => (
                  <th key={r.rol}>{r.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {areas.map((area) => (
                <tr key={area.id}>
                  <th scope="row">{area.nombre}</th>
                  {roles.map((r) => {
                    const level = areaLevel(area, r.rol);
                    const count = areaCount(area, r.rol);
                    return (
                      <td key={r.rol} data-label={r.nombre}>
                        {level ? (
                          <>
                            <span className={`ws-level ws-level--${level.toLowerCase()}`}>
                              {LEVEL_LABELS[level]}
                            </span>{' '}
                            <small className="ws-meta">
                              {count.tiene} de {count.de}
                            </small>
                          </>
                        ) : (
                          <span className="ws-meta">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {areas.map((area) => (
        <section key={area.id} className="ws-card" aria-labelledby={`area-${area.id}`}>
          <h2 id={`area-${area.id}`} className="ws-card__title">
            {area.nombre}
          </h2>
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--roles">
              <thead>
                <tr>
                  <th>Permiso</th>
                  <th>Nivel</th>
                  {roles.map((r) => (
                    <th key={r.rol}>{r.nombre}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {area.permisos.map((p) => (
                  <tr key={p.codigo}>
                    <th scope="row">
                      {p.nombre}
                      {p.sensible && <small className="ws-meta"> · sensible</small>}
                    </th>
                    <td data-label="Nivel">
                      <span className={`ws-level ws-level--${p.nivel.toLowerCase()}`}>
                        {LEVEL_LABELS[p.nivel]}
                      </span>
                    </td>
                    {roles.map((r) => (
                      <td key={r.rol} data-label={r.nombre}>
                        {p.roles.includes(r.rol) ? (
                          <span aria-label="Sí">✓</span>
                        ) : (
                          <span className="ws-meta" aria-label="No">
                            —
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {catalog.proximasPlantillas.length > 0 && (
        <p className="ws-meta">
          Próximas plantillas (llegan con la edición de roles):{' '}
          {catalog.proximasPlantillas.join(', ')}.
        </p>
      )}
    </>
  );
}
