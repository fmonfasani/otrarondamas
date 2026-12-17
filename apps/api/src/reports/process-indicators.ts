/**
 * D-SAL-14 (SSD-SAL-001 §37.3, B + C): process indicators and alerts of the sale process, never
 * about people (antecedent D-CASH-20). They say how the process went (voids, manual discounts,
 * balances left owing, by hour), not who did it.
 *
 * C: `assertNoPersonDimension` is the technical lock: a report that carries a key naming a person
 * dimension (seller, cashier, user, actor) is refused before it leaves the API, so a ranking of
 * people cannot be added by accident. Its test keeps the rule.
 */

const TZ = 'America/Argentina/Buenos_Aires';

/** Keys that would group or name people. Matched anywhere in the report, at any depth. */
const PERSON_KEY = /(usuario|vendedor|cajero|empleado|actor|operador|seller|cashier|user)/i;

/** Throws when the value carries a person dimension; returns it untouched otherwise. */
export function assertNoPersonDimension<T>(value: T, path = 'reporte'): T {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPersonDimension(v, `${path}[${i}]`));
  } else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [key, v] of Object.entries(value)) {
      if (PERSON_KEY.test(key)) {
        throw new Error(`D-SAL-14: el reporte no puede agrupar por personas (${path}.${key}).`);
      }
      assertNoPersonDimension(v, `${path}.${key}`);
    }
  }
  return value;
}

/** Hour of the day (0-23) of an instant, in Argentina. */
export const hourOf = (d: Date) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(d),
  );

export interface ProcessFacts {
  /** Counter sales recognized in the period (voided ones included). */
  ventas: number;
  anuladas: number;
  /** Counter sale lines with a manual discount, and how many needed someone to authorize. */
  descuentosManuales: number;
  descuentosAutorizados: number;
  /** Live counter sales of the period still owing, and those older than `staleDays`. */
  conSaldo: number;
  conSaldoViejo: number;
}

export interface ProcessAlert {
  codigo: 'ANULACIONES_ALTAS' | 'DESCUENTOS_AUTORIZADOS_ALTOS' | 'SALDOS_VIEJOS';
  mensaje: string;
}

export const STALE_DAYS = 7;
const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

/**
 * Alerts about the process, in words, with no names. Thresholds are deliberately simple and
 * need a minimum volume so one bad afternoon does not raise them.
 */
export function processAlerts(f: ProcessFacts): ProcessAlert[] {
  const alerts: ProcessAlert[] = [];
  if (f.anuladas >= 3 && pct(f.anuladas, f.ventas) > 5)
    alerts.push({
      codigo: 'ANULACIONES_ALTAS',
      mensaje: `Se anuló el ${Math.round(pct(f.anuladas, f.ventas))} % de las ventas del período (${f.anuladas} de ${f.ventas}).`,
    });
  if (f.descuentosAutorizados >= 3 && pct(f.descuentosAutorizados, f.ventas) > 10)
    alerts.push({
      codigo: 'DESCUENTOS_AUTORIZADOS_ALTOS',
      mensaje: `${f.descuentosAutorizados} descuentos pasaron el tope y necesitaron autorización: revisá si el tope está bien puesto.`,
    });
  if (f.conSaldoViejo > 0)
    alerts.push({
      codigo: 'SALDOS_VIEJOS',
      mensaje: `${f.conSaldoViejo} ${f.conSaldoViejo === 1 ? 'venta tiene' : 'ventas tienen'} saldo sin cobrar hace más de ${STALE_DAYS} días.`,
    });
  return alerts;
}
