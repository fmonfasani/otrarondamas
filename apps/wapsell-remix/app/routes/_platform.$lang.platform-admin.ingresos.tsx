import { type LoaderFunctionArgs, type MetaFunction, useLoaderData } from 'react-router';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatMoney } from '~/utils/format';
import { monthLabel, numberText, type PlatformRevenue } from '~/utils/platform';
import { percentText } from '~/utils/profitability';

export const meta: MetaFunction = () => [{ title: 'Ingresos · Plataforma · Wapsell' }];

/** SSD-RNT-001 — what Wapsell charges for its plans: recurring revenue, growth and losses. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return platformRequest<PlatformRevenue>(token, '/revenue?months=12');
}

const businesses = (n: number) => `${numberText(n)} ${n === 1 ? 'negocio' : 'negocios'}`;

export default function PlatformIncome() {
  const r = useLoaderData<typeof loader>();
  const columns = ['Mes', 'MRR', 'Pagan', 'Cobrado', 'Nuevo', 'Expansión', 'Contracción', 'Perdido', 'Bajas', 'NRR'];
  return (
    <PlatformShell
      title="Ingresos"
      subtitle="Lo que Wapsell cobra por sus planes, IVA incluido. Solo cuenta lo que Mercado Pago ya aprobó."
    >
      {r.pagan === 0 && (
        <p className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 text-sm">
          Todavía ningún negocio paga su plan. Los números aparecen con el primer cobro aprobado.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="MRR (ingreso por mes)" value={formatMoney(r.mrr)} detail={`${businesses(r.pagan)} de ${numberText(r.negocios)} pagan`} />
        <MetricCard label="ARR (el MRR por 12)" value={formatMoney(r.arr)} detail="Si nada cambia en un año" />
        <MetricCard label="ARPA (promedio por negocio)" value={r.arpa === null ? '—' : formatMoney(r.arpa)} detail="Por mes, entre los que pagan" />
        <MetricCard label="En riesgo" value={formatMoney(r.enRiesgo.mrr)} detail={`${businesses(r.enRiesgo.negocios)} con un pago fallido`} />
        <MetricCard label="En días gratis" value={formatMoney(r.enPrueba.mrr)} detail={`${businesses(r.enPrueba.negocios)} con tarjeta; todavía no es MRR`} />
        <MetricCard label="Bonificado por mes" value={formatMoney(r.bonificado.monto)} detail={`${businesses(r.bonificado.negocios)} con gratificación, a precio de lista`} />
      </div>
      <section className="overflow-hidden rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-[color:var(--background-default)] text-xs uppercase tracking-wide text-[color:var(--text-secondary)]">
              <tr>
                {columns.map((name, i) => (
                  <th key={name} className={`px-4 py-3 font-medium ${i ? 'text-right' : ''}`}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--border-default)]">
              {[...r.meses].reverse().map((m) => (
                <tr key={m.mes}>
                  <td className="px-4 py-3 capitalize">{monthLabel(m.mes)}</td>
                  {[
                    formatMoney(m.mrr),
                    numberText(m.pagan),
                    formatMoney(m.cobrado),
                    formatMoney(m.nuevo),
                    formatMoney(m.expansion),
                    formatMoney(m.contraccion),
                    formatMoney(m.perdido),
                    m.churn === null ? '—' : `${numberText(m.bajas)} (${percentText(m.churn)})`,
                    percentText(m.nrr),
                  ].map((value, i) => (
                    <td key={columns[i + 1]} className="px-4 py-3 text-right tabular-nums">{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-3 text-xs text-[color:var(--text-secondary)]">
          Bajas: negocios que pagaban al empezar el mes y ya no (cancelaron, o pasaron los 7 días sin pagar). NRR: lo que
          pagan hoy los que ya pagaban, sobre lo que pagaban. El CAC, el LTV y el ROIC no están: Wapsell todavía no guarda sus costos.
        </p>
      </section>
    </PlatformShell>
  );
}
