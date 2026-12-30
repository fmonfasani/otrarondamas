import type { ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { ArrowDownCircle, ArrowUpCircle, Banknote, ListChecks, ShoppingBag, Wallet } from 'lucide-react';
import { KpiCards, StatusPill, type Kpi } from '~/components/panel/PageParts';
import {
  BILL_DENOMINATIONS,
  canReverse,
  MOVEMENT_TYPES,
  movementTypeLabel,
  originChannel,
  originDocument,
  OUTFLOWS,
  type CashActionData,
  type CashStatus,
  type Movement,
  type MovementOrigin,
  type ShiftRow,
  type ShiftSales,
  type StaffUser,
} from '~/utils/cash';
import { formatDateTime, formatMoney } from '~/utils/format';

/**
 * Caja module parts (marco estándar de las vistas del panel): each tab composes these and posts
 * its forms to its own route (cashAction).
 */

/** The answer of the last form, with the count's figures once it is stored (D-CASH-17: not before). */
export function CashResult({ result }: Readonly<{ result?: CashActionData }>) {
  if (!result) return null;
  return (
    <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
      {result.message}
      {result.count &&
        ` Esperado ${formatMoney(result.count.efectivoEsperado)}, contado ${formatMoney(result.count.efectivoContado)}, diferencia ${formatMoney(result.count.diferencia)}.`}
      {result.requiereAutorizacion && ' La diferencia supera el límite: hace falta una autorización para cerrar la caja.'}
    </p>
  );
}

/** Alerts about the shifts (never about people, D-CASH-20). */
export function CashAlerts({ status }: Readonly<{ status: CashStatus }>) {
  return (
    <>
      {(status.alertas ?? []).map((alert) => (
        <output key={alert.codigo} className="ws-alert">
          {alert.mensaje}
        </output>
      ))}
    </>
  );
}

/** The shift's KPIs. D-CASH-17 (Owner, 2026-12-15): blind count, the expected cash shows only after counting. */
export function ShiftKpis({
  opening,
  totals,
  movements,
  ventas,
}: Readonly<{
  opening: NonNullable<CashStatus['aperturaVigente']>;
  totals: { inflow: number; outflow: number };
  movements: number;
  /** Owner, 2026-12-17: the shift's sales, in-person and online (shown when the API sends them). */
  ventas?: ShiftSales | null;
}>) {
  const sales: Kpi[] = ventas
    ? [{ icon: ShoppingBag, tone: 'blue', value: formatMoney(ventas.total), label: 'Ventas del turno', note: salesNote(ventas) }]
    : [];
  return (
    <KpiCards
      label="El turno"
      items={[
        { icon: Wallet, tone: 'blue', value: formatMoney(opening.montoInicial), label: 'Monto inicial' },
        ...sales,
        { icon: ArrowDownCircle, tone: 'green', value: formatMoney(totals.inflow), label: 'Ingresos', note: 'ventas en efectivo e ingresos' },
        { icon: ArrowUpCircle, tone: 'red', value: formatMoney(totals.outflow), label: 'Egresos', note: 'gastos, retiros, devoluciones y pagos en efectivo' },
        { icon: Banknote, tone: 'yellow', value: '—', label: 'Efectivo esperado', note: 'se ve después de contar' },
        { icon: ListChecks, tone: 'neutral', value: movements, label: 'Movimientos' },
      ]}
    />
  );
}

/** «3 ventas: 2 presencial, 1 online»; every payment method, not only cash. */
export function salesNote(ventas: ShiftSales): string {
  if (ventas.cantidad === 0) return 'sin ventas todavía, presencial ni online';
  const count = ventas.cantidad === 1 ? '1 venta' : `${ventas.cantidad} ventas`;
  const split = ventas.canales.map((canal) => `${canal.cantidad} ${canal.canal}`).join(', ');
  return split ? `${count}: ${split}` : count;
}

/** The current shift at a glance: state, when it opened, who opened it and the initial cash (no expected cash). */
export function ShiftStatusCard({
  status,
  owner,
}: Readonly<{ status: CashStatus; owner: string | null }>) {
  const opening = status.aperturaVigente;
  if (!opening) return null;
  const counted = status.caja.estado === 'EN_ARQUEO';
  return (
    <section className="ws-card ws-cash-shift" aria-labelledby="shift-title">
      <div className="ws-cash-shift__main">
        <h2 id="shift-title" className="ws-card__title">{counted ? 'Caja en arqueo' : 'Caja abierta'}</h2>
        <p className="ws-page__lead">
          Apertura: {formatDateTime(opening.fechaApertura)}
          {owner ? ` · Abrió: ${owner}` : ''}
        </p>
      </div>
      <dl className="ws-cash-shift__figures">
        <div>
          <dt>Monto inicial</dt>
          <dd>{formatMoney(opening.montoInicial)}</dd>
        </div>
      </dl>
    </section>
  );
}

/** The shift's net and the next step: count it while open, close it once counted. */
export function ShiftSummaryCard({
  stateKey,
  totals,
}: Readonly<{ stateKey: 'open' | 'counted' | 'closed'; totals: { inflow: number; outflow: number } }>) {
  return (
    <section className="ws-card" aria-labelledby="summary-title">
      <div className="ws-card__head">
        <h2 id="summary-title" className="ws-card__title">Resumen del turno</h2>
        {stateKey === 'open' ? (
          <Link to="/panel/caja/arqueo" className="ws-button ws-button--primary ws-button--auto">Hacer arqueo</Link>
        ) : null}
        {stateKey === 'counted' ? (
          <Link to="/panel/caja/arqueo" className="ws-button ws-button--primary ws-button--auto">Cerrar caja</Link>
        ) : null}
      </div>
      <dl className="ws-cash-summary">
        <div>
          <dt>Ingresos</dt>
          <dd>{formatMoney(totals.inflow)}</dd>
        </div>
        <div>
          <dt>Egresos</dt>
          <dd>{formatMoney(totals.outflow)}</dd>
        </div>
        <div className="ws-cash-summary__net">
          <dt>Neto del turno</dt>
          <dd>{formatMoney(totals.inflow - totals.outflow)}</dd>
        </div>
      </dl>
    </section>
  );
}

/** The document a movement came from; a sale links to its detail. */
export function MovementDocument({ origen }: Readonly<{ origen?: MovementOrigin | null }>) {
  const label = originDocument(origen);
  if (!label) return <>—</>;
  if (!origen?.ventaId) return <>{label}</>;
  return <Link to={`/panel/ventas/${origen.ventaId}`}>{label}</Link>;
}

/** The shift's movements; with `canAct`, the manual ones can be reversed (D-CASH-08). */
export function MovementsTable({
  movements,
  all,
  canAct,
  busy,
  showUser = false,
}: Readonly<{
  movements: ReadonlyArray<Movement>;
  all: ReadonlyArray<Movement>;
  canAct: boolean;
  busy: boolean;
  /** Movimientos tab: who registered each movement, its channel and its document. */
  showUser?: boolean;
}>) {
  if (movements.length === 0) {
    return all.length > 0 ? (
      <div className="ws-empty"><b>Ningún movimiento coincide con los filtros.</b> Probá con otro tipo o persona.</div>
    ) : (
      <div className="ws-empty">
        <b>Sin movimientos todavía.</b> Las ventas en efectivo y los movimientos manuales aparecen acá.
      </div>
    );
  }
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th>Hora</th>
            <th>Tipo</th>
            <th>Descripción</th>
            {showUser ? <th>Canal</th> : null}
            {showUser ? <th>Comprobante</th> : null}
            {showUser ? <th>Registró</th> : null}
            <th className="is-num">Monto</th>
            {canAct ? <th><span className="ws-sr-only">Acciones</span></th> : null}
          </tr>
        </thead>
        <tbody>
          {movements.map((movement) => {
            const out = OUTFLOWS.has(movement.tipo);
            return (
              <tr key={movement.id}>
                <td>{formatDateTime(movement.createdAt)}</td>
                <td>
                  <StatusPill tone={out ? 'danger' : 'success'}>{movementTypeLabel(movement.tipo)}</StatusPill>
                </td>
                <td>{movement.descripcion ?? '—'}</td>
                {showUser ? <td>{originChannel(movement.origen)}</td> : null}
                {showUser ? (
                  <td>
                    <MovementDocument origen={movement.origen} />
                  </td>
                ) : null}
                {showUser ? <td>{movement.Usuario?.nombre ?? '—'}</td> : null}
                <td className="is-num ws-table__strong">
                  {out ? '−' : '+'}
                  {formatMoney(movement.monto)}
                </td>
                {canAct ? (
                  <td>
                    {canReverse(movement, all) && (
                      <details>
                        <summary>Revertir</summary>
                        <Form method="post" className="ws-form">
                          <input type="hidden" name="intent" value="reverse" />
                          <input type="hidden" name="movimientoId" value={movement.id} />
                          <label className="ws-field">
                            <span className="ws-field__label">Motivo</span>
                            <span className="ws-field__control"><input name="motivo" required minLength={3} maxLength={200} /></span>
                          </label>
                          <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Revertir movimiento</button>
                        </Form>
                      </details>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A manual movement (VAL-CASH-05: the description is required in Gasto, Egreso and Retiro).
 * `idempotencyKey` comes with the page (BR-CASH-031): sending the same form again does not record
 * the movement twice.
 */
export function MovementForm({
  formKey,
  idempotencyKey,
  busy,
}: Readonly<{ formKey: number; idempotencyKey: string; busy: boolean }>) {
  return (
    <section className="ws-card" aria-labelledby="movement-title">
      <h2 id="movement-title" className="ws-card__title">Registrar movimiento</h2>
      {/* Re-keyed after each new movement so the fields start empty again. */}
      <Form key={formKey} method="post" className="ws-form">
        <input type="hidden" name="intent" value="movement" />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <label className="ws-field">
          <span className="ws-field__label">Tipo</span>
          <span className="ws-field__control">
            <select name="tipo" defaultValue="Gasto">
              {MOVEMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Monto</span>
          <span className="ws-field__control"><input name="monto" inputMode="decimal" required /></span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Descripción (obligatoria en Gasto, Egreso y Retiro)</span>
          <span className="ws-field__control"><input name="descripcion" maxLength={200} /></span>
        </label>
        <button className="ws-button ws-button--primary" disabled={busy}>Registrar</button>
      </Form>
    </section>
  );
}

/** The shift count, blind (D-CASH-17), with someone receiving it and their PIN, or alone (BR-CASH-041). */
export function CountForm({ candidates, alone, busy }: Readonly<{ candidates: StaffUser[]; alone: boolean; busy: boolean }>) {
  return (
    <section className="ws-card" aria-labelledby="count-title">
      <h2 id="count-title" className="ws-card__title">Arqueo y cambio de turno</h2>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="count" />
        {alone ? (
          <>
            <input type="hidden" name="sinRelevo" value="true" />
            <p className="ws-page__lead">
              No hay otra persona del equipo que pueda recibir la caja, así que contás y cerrás vos. El arqueo queda marcado «sin relevo».
            </p>
          </>
        ) : (
          <label className="ws-field">
            <span className="ws-field__label">Recibe el turno</span>
            <span className="ws-field__control">
              <select name="usuarioEntranteId" required>
                {candidates.map((user) => (
                  <option key={user.id} value={user.id} disabled={user.tienePin === false}>
                    {user.nombre}{user.tienePin === false ? ' (sin PIN de caja)' : ''}
                  </option>
                ))}
              </select>
            </span>
          </label>
        )}
        <label className="ws-field">
          <span className="ws-field__label">Efectivo contado</span>
          <span className="ws-field__control"><input name="efectivoContado" inputMode="decimal" /></span>
        </label>
        {alone ? (
          <label className="ws-field">
            <span className="ws-field__label">Motivo de la diferencia</span>
            <span className="ws-field__control"><input name="motivoSinRelevo" maxLength={200} /></span>
            <span className="ws-field__hint">Obligatorio si la diferencia supera el tope de la caja.</span>
          </label>
        ) : (
          <label className="ws-field">
            <span className="ws-field__label">PIN de quien recibe (lo escribe esa persona)</span>
            <span className="ws-field__control">
              <input name="pinEntrante" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required autoComplete="off" />
            </span>
          </label>
        )}
        <details>
          <summary>Contar por billete (opcional)</summary>
          <p className="ws-field__hint">Si completás los billetes podés dejar vacío el total: se calcula solo.</p>
          {BILL_DENOMINATIONS.map((value) => (
            <label key={value} className="ws-field">
              <span className="ws-field__label">Billetes de {formatMoney(value)}</span>
              <span className="ws-field__control"><input name={`billete_${value}`} inputMode="numeric" /></span>
            </label>
          ))}
        </details>
        <p className="ws-field__hint">Contá el efectivo sin mirar el esperado: lo vas a ver después de registrar el arqueo.</p>
        <button className="ws-button ws-button--outline" disabled={busy}>Registrar arqueo</button>
      </Form>
    </section>
  );
}

/** D-CASH-04: another person with permission authorizes or rejects a difference over the threshold. */
export function AuthorizeCard({ countId, busy }: Readonly<{ countId: string; busy: boolean }>) {
  return (
    <section className="ws-card" aria-labelledby="authorize-title">
      <h2 id="authorize-title" className="ws-card__title">Autorizar o rechazar la diferencia</h2>
      <p className="ws-page__lead">
        La diferencia supera el tope del negocio. Otra persona con permiso (no quien contó) la autoriza o la rechaza con su propio email y contraseña. Si la rechaza, hay que volver a contar.
      </p>
      <Form method="post" className="ws-form" autoComplete="off">
        <input type="hidden" name="intent" value="authorize" />
        <input type="hidden" name="arqueoId" value={countId} />
        <label className="ws-field">
          <span className="ws-field__label">Email de quien autoriza</span>
          <span className="ws-field__control"><input name="email" type="email" required autoComplete="off" /></span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Contraseña de quien autoriza</span>
          <span className="ws-field__control"><input name="password" type="password" required autoComplete="new-password" /></span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Motivo (obligatorio para rechazar)</span>
          <span className="ws-field__control"><input name="motivo" maxLength={200} /></span>
        </label>
        <div className="ws-row">
          <button name="decision" value="authorize" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Autorizar</button>
          <button name="decision" value="reject" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Rechazar</button>
        </div>
      </Form>
    </section>
  );
}

/** Closing, once the shift is counted (and its difference authorized, when it needs it). */
export function CloseCard({ busy }: Readonly<{ busy: boolean }>) {
  return (
    <section className="ws-card" aria-labelledby="close-title">
      <h2 id="close-title" className="ws-card__title">Cerrar caja</h2>
      <p className="ws-page__lead">Cerrá la caja para terminar el día. Después se puede volver a abrir con un monto inicial nuevo.</p>
      <Form method="post">
        <input type="hidden" name="intent" value="close" />
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Cerrar caja</button>
      </Form>
    </section>
  );
}

/** Opening, with the fixed fund suggested. */
/**
 * BR-CASH-043 / D-CASH-25: the amount starts from the last closing; changing it asks for a reason,
 * without blocking the opening.
 */
export function OpenCard({
  fondoFijo,
  busy,
  montoSugerido,
}: Readonly<{ fondoFijo: string; busy: boolean; montoSugerido?: number | null }>) {
  const suggested = typeof montoSugerido === 'number' && Number.isFinite(montoSugerido) ? montoSugerido : null;
  return (
    <section className="ws-card" aria-labelledby="open-title">
      <h2 id="open-title" className="ws-card__title">Abrir caja</h2>
      {suggested === null ? null : (
        <p className="ws-field__hint">
          El último cierre dejó {formatMoney(suggested)}. Si abrís con otro monto, escribí el motivo.
        </p>
      )}
      <Form method="post" className="ws-form ws-form--inline">
        <input type="hidden" name="intent" value="open" />
        {suggested === null ? null : <input type="hidden" name="montoSugerido" value={String(suggested)} />}
        <label className="ws-field">
          <span className="ws-field__label">Monto inicial</span>
          <span className="ws-field__control">
            <input
              name="montoInicial"
              inputMode="decimal"
              required
              defaultValue={suggested === null ? undefined : String(suggested).replace('.', ',')}
              placeholder={String(Number(fondoFijo) || '')}
            />
          </span>
        </label>
        {suggested === null ? null : (
          <label className="ws-field">
            <span className="ws-field__label">Motivo si cambiás el monto</span>
            <span className="ws-field__control">
              <input name="motivoMontoInicial" maxLength={200} placeholder="Ej.: retiré cambio para el banco" />
            </span>
          </label>
        )}
        <button className="ws-button ws-button--primary" disabled={busy}>Abrir caja</button>
      </Form>
    </section>
  );
}

/** D-CASH-15: the shifts the person may see (the API filters by role), each one linking to its detail. */
export function ShiftsTable({
  shifts,
  filtered = false,
}: Readonly<{ shifts: ReadonlyArray<ShiftRow>; filtered?: boolean }>) {
  if (shifts.length === 0) {
    return filtered ? (
      <div className="ws-empty"><b>No hay turnos abiertos en esos días.</b> Probá con otras fechas.</div>
    ) : (
      <div className="ws-empty"><b>Todavía no hay turnos para mostrar.</b></div>
    );
  }
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th>Día</th>
            <th>Apertura</th>
            <th>Cierre</th>
            <th>Abrió</th>
            <th className="is-num">Inicial</th>
            <th className="is-num">Contado</th>
            <th className="is-num">Diferencia</th>
            <th className="is-num">Movimientos</th>
          </tr>
        </thead>
        <tbody>
          {shifts.map((shift) => (
            <tr key={shift.id}>
              <td>{shift.diaNegocio ?? '—'}</td>
              <td><Link className="ws-link" to={`/panel/caja/turnos/${shift.id}`}>{formatDateTime(shift.fechaApertura)}</Link></td>
              <td>{shift.fechaCierre ? formatDateTime(shift.fechaCierre) : <StatusPill tone="success">En curso</StatusPill>}</td>
              <td>{shift.abiertoPor ?? '—'}</td>
              <td className="is-num">{formatMoney(shift.montoInicial)}</td>
              <td className="is-num">{shift.ultimoArqueo ? formatMoney(shift.ultimoArqueo.efectivoContado) : '—'}</td>
              <td className="is-num">
                {shift.ultimoArqueo ? formatMoney(shift.ultimoArqueo.diferencia) : '—'}
                {shift.ultimoArqueo?.sinRelevo ? <> <StatusPill tone="secondary">Sin relevo</StatusPill></> : null}
              </td>
              <td className="is-num">{shift.movimientos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Threshold, fixed fund and when the business day starts (D-CASH-02, D-CASH-21). */
export function CashSettings({ status, busy }: Readonly<{ status: CashStatus; busy: boolean }>) {
  return (
    <details className="ws-card">
      <summary className="ws-card__title">Configuración de caja</summary>
      <p className="ws-page__lead">
        Tope de diferencia: si al contar la caja la diferencia supera este monto, alguien con permiso tiene que autorizarla o rechazarla. Fondo fijo: el monto que se sugiere al abrir la caja.
        Esta configuración la cambian el dueño y el administrador.
      </p>
      <Form method="post" className="ws-form ws-form--inline">
        <input type="hidden" name="intent" value="settings" />
        <label className="ws-field">
          <span className="ws-field__label">Tope en pesos</span>
          <span className="ws-field__control">
            <input name="umbralDiferencia" inputMode="decimal" required defaultValue={String(Number(status.caja.umbralDiferencia ?? 5000))} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Fondo fijo (monto sugerido al abrir)</span>
          <span className="ws-field__control">
            <input name="fondoFijo" inputMode="decimal" required defaultValue={String(Number(status.caja.fondoFijo) || 0)} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">El día del negocio empieza a las</span>
          <span className="ws-field__control">
            <select name="inicioDiaHora" defaultValue={String(status.caja.inicioDiaHora ?? 0)}>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
              ))}
            </select>
          </span>
        </label>
        <button className="ws-button ws-button--outline" disabled={busy}>Guardar</button>
      </Form>
    </details>
  );
}

/** Shown on a tab that needs the register in another state. */
export function CashNotice({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="ws-empty">{children}</div>;
}
