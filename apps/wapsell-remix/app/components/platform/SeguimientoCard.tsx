import { Link, useParams } from 'react-router';
import { Card, EstadoPill, TonePill } from '~/components/platform/DevParts';
import {
  DEPENDENCIA_TIPOS,
  criticidadTone,
  decisionCode,
  decisionEstadoOf,
  elementoPath,
  riesgoCode,
  type DevSeguimiento,
} from '~/utils/desarrollo';

/** What touches one ticket or project: its decisions, open risks and blockers, and dependencies. */
export function SeguimientoCard({ seguimiento }: Readonly<{ seguimiento: DevSeguimiento }>) {
  const { lang = 'es' } = useParams();
  const riesgos = seguimiento.riesgos.filter((r) => r.estado !== 'CERRADO');
  const empty =
    seguimiento.decisiones.length === 0 && riesgos.length === 0 && seguimiento.dependencias.length === 0;
  return (
    <Card title="Seguimiento">
      {empty && (
        <p className="text-sm text-[color:var(--text-secondary)]">
          Sin decisiones, riesgos ni dependencias. Se registran en{' '}
          <Link className="underline" to={`/${lang}/platform-admin/desarrollo/seguimiento`}>Seguimiento</Link>.
        </p>
      )}
      <ul className="grid gap-2 text-sm">
        {riesgos.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <TonePill tone={criticidadTone(r.criticidad)}>{r.criticidad}</TonePill>
            <b>{riesgoCode(r.numero, r.tipo)}</b> {r.descripcion}
          </li>
        ))}
        {seguimiento.decisiones.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2">
            <EstadoPill estado={d.estado} of={decisionEstadoOf} />
            <b>{decisionCode(d.numero)}</b> {d.titulo}
          </li>
        ))}
        {seguimiento.dependencias.map((d) => (
          <li key={d.id} className={d.estado === 'RESUELTA' ? 'text-[color:var(--text-secondary)] line-through' : ''}>
            <Link className="underline" to={elementoPath(lang, d.tipoOrigen, d.origenId)}>{d.origen}</Link>
            {' '}{DEPENDENCIA_TIPOS.find(([v]) => v === d.tipo)?.[1] ?? d.tipo}{' '}
            <Link className="underline" to={elementoPath(lang, d.tipoDestino, d.destinoId)}>{d.destino}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
