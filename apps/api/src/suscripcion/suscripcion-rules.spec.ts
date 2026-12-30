import {
  addMonths,
  GRACE_DAYS,
  monthlyAmount,
  monthlyPrice,
  owesPlan,
  planChangeAt,
  paidUntilAfter,
  pauseAt,
  pausesNow,
  planNotice,
  shouldPause,
  stateForPreapproval,
  unpaidSince,
  validPayerEmail,
} from './suscripcion-rules';

const at = (iso: string) => new Date(iso);

describe('OR-B4-074 subscription rules', () => {
  it('prices come from the plans; Holding has none', () => {
    expect(monthlyPrice('NEGOCIO')).toBe(39_000);
    expect(monthlyPrice('CADENA')).toBe(89_000);
    expect(monthlyPrice('HOLDING')).toBeNull();
  });

  it('maps Mercado Pago preapproval states', () => {
    expect(stateForPreapproval('authorized', 'PENDIENTE')).toBe('ACTIVA');
    // A card authorized again does not pay what is missing.
    expect(stateForPreapproval('authorized', 'EN_MORA')).toBe('EN_MORA');
    expect(stateForPreapproval('cancelled', 'ACTIVA')).toBe('CANCELADA');
    expect(stateForPreapproval('paused', 'ACTIVA')).toBe('CANCELADA');
    expect(stateForPreapproval('pending', 'PENDIENTE')).toBe('PENDIENTE');
  });

  it('adds calendar months, the 31st falling on the last day', () => {
    expect(addMonths(at('2027-01-31T12:00:00Z'), 1).toISOString()).toBe('2027-02-28T12:00:00.000Z');
    expect(addMonths(at('2027-01-15T12:00:00Z'), 12).toISOString()).toBe(
      '2028-01-15T12:00:00.000Z',
    );
  });

  it('a payment adds after what was paid, or after now when that is past', () => {
    const now = at('2027-03-10T00:00:00Z');
    expect(paidUntilAfter(at('2027-03-20T00:00:00Z'), 1, now).toISOString()).toBe(
      '2027-04-20T00:00:00.000Z',
    );
    expect(paidUntilAfter(at('2027-02-01T00:00:00Z'), 1, now).toISOString()).toBe(
      '2027-04-10T00:00:00.000Z',
    );
    expect(paidUntilAfter(null, 3, now).toISOString()).toBe('2027-06-10T00:00:00.000Z');
  });

  it(`pauses ${GRACE_DAYS} days after the payment went missing, never before`, () => {
    const failed = at('2027-03-01T10:00:00Z');
    const mora = { estado: 'EN_MORA' as const, enMoraDesde: failed, pagadoHasta: null };
    expect(pauseAt(failed).toISOString()).toBe('2027-03-08T10:00:00.000Z');
    expect(shouldPause(mora, at('2027-03-08T09:59:00Z'))).toBe(false);
    expect(shouldPause(mora, at('2027-03-08T10:00:00Z'))).toBe(true);
  });

  it('a paid month that ended without any charge counts from its end', () => {
    const sub = {
      estado: 'ACTIVA' as const,
      enMoraDesde: null,
      pagadoHasta: at('2027-03-01T00:00:00Z'),
    };
    expect(unpaidSince(sub, at('2027-02-20T00:00:00Z'))).toBeNull();
    expect(unpaidSince(sub, at('2027-03-02T00:00:00Z'))).toEqual(at('2027-03-01T00:00:00Z'));
    expect(shouldPause(sub, at('2027-03-08T00:00:00Z'))).toBe(true);
    // Pending or cancelled subscriptions never pause a store.
    expect(shouldPause({ ...sub, estado: 'PENDIENTE' }, at('2027-06-01T00:00:00Z'))).toBe(false);
    expect(shouldPause({ ...sub, estado: 'CANCELADA' }, at('2027-06-01T00:00:00Z'))).toBe(false);
  });

  it('checks the payer email', () => {
    expect(validPayerEmail('dueno@example.test')).toBe(true);
    expect(validPayerEmail('no es un email')).toBe(false);
    expect(validPayerEmail(undefined)).toBe(false);
  });
});

describe('OR-B4-075 who pays, the card first and an ended debit', () => {
  const now = at('2027-02-10T00:00:00Z');
  const base = { cobroPlanDesde: at('2027-01-01T00:00:00Z'), pausadaPorPagoAt: null, owes: true };
  const env = { ...process.env };
  beforeEach(() => {
    process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN = 'token-wapsell';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('a Business from before never pays: nothing to warn, nothing to pause', () => {
    const notice = planNotice({ ...base, cobroPlanDesde: null, paying: null, ended: null }, now);
    expect(notice).toBeNull();
    expect(pausesNow(notice, now)).toBe(false);
  });

  it('any subscription not paid pauses the store, also of a Business that does not have to pay', () => {
    const free = { ...base, cobroPlanDesde: null };
    const inArrears = {
      estado: 'EN_MORA' as const,
      enMoraDesde: at('2027-02-01T00:00:00Z'),
      pagadoHasta: at('2027-02-01T00:00:00Z'),
    };
    const notice = planNotice({ ...free, paying: inArrears, ended: null }, now);
    expect(notice).toEqual({ motivo: 'MORA', pausada: false, pausaEl: at('2027-02-08T00:00:00Z') });
    expect(pausesNow(notice, now)).toBe(true);
    // Mercado Pago ended it unpaid: still due.
    const endedUnpaid = { ...inArrears, estado: 'CANCELADA' as const };
    expect(planNotice({ ...free, paying: null, ended: endedUnpaid }, now)?.motivo).toBe('MORA');
    // Ended after paying: it goes back to not paying, nothing is due.
    const endedPaid = {
      estado: 'CANCELADA' as const,
      enMoraDesde: null,
      pagadoHasta: at('2027-02-05T00:00:00Z'),
    };
    expect(planNotice({ ...free, paying: null, ended: endedPaid }, now)).toBeNull();
  });

  it('a new Business with no card pauses as soon as it can', () => {
    const notice = planNotice({ ...base, paying: null, ended: null }, now);
    expect(notice).toEqual({ motivo: 'SIN_TARJETA', pausada: false, pausaEl: null });
    expect(pausesNow(notice, now)).toBe(true);
    expect(
      pausesNow(
        planNotice({ ...base, pausadaPorPagoAt: now, paying: null, ended: null }, now),
        now,
      ),
    ).toBe(false);
  });

  it('until Wapsell takes plan payments, a missing card stops nothing', () => {
    delete process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN;
    expect(planNotice({ ...base, paying: null, ended: null }, now)).toBeNull();
  });

  it('a paying card within its paid days warns nothing', () => {
    const paying = {
      estado: 'ACTIVA' as const,
      enMoraDesde: null,
      pagadoHasta: at('2027-02-24T00:00:00Z'),
    };
    expect(planNotice({ ...base, paying, ended: null }, now)).toBeNull();
  });

  it('an ended debit lasts to its last paid day, or the grace of the debit it missed', () => {
    const paid = {
      estado: 'CANCELADA' as const,
      enMoraDesde: null,
      pagadoHasta: at('2027-03-01T00:00:00Z'),
    };
    const notice = planNotice({ ...base, paying: null, ended: paid }, now);
    expect(notice).toEqual({ motivo: 'BAJA', pausada: false, pausaEl: at('2027-03-01T00:00:00Z') });
    expect(pausesNow(notice, now)).toBe(false);
    expect(pausesNow(notice, at('2027-03-01T00:00:00Z'))).toBe(true);
    const missed = {
      estado: 'CANCELADA' as const,
      enMoraDesde: at('2027-02-05T00:00:00Z'),
      pagadoHasta: at('2027-02-05T00:00:00Z'),
    };
    expect(planNotice({ ...base, paying: null, ended: missed }, now)?.pausaEl).toEqual(
      at('2027-02-12T00:00:00Z'),
    );
  });
});

describe('OR-B4-076 gratificaciones and plan changes', () => {
  const now = at('2027-02-10T15:00:00Z');
  const env = { ...process.env };
  beforeEach(() => {
    process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN = 'token-wapsell';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('the share comes off the plan price; Holding is never debited here', () => {
    const price = monthlyPrice('NEGOCIO')!;
    expect(monthlyAmount('NEGOCIO', 0)).toBe(price);
    expect(monthlyAmount('NEGOCIO', 100)).toBe(0);
    expect(monthlyAmount('NEGOCIO', 50)).toBe(Math.round(price / 2));
    expect(monthlyAmount('HOLDING', 0)).toBeNull();
    expect(owesPlan('NEGOCIO', 100)).toBe(false);
    expect(owesPlan('NEGOCIO', 30)).toBe(true);
    expect(owesPlan('HOLDING', 0)).toBe(false);
  });

  it('a new plan applies on the next debit, or the 1st of next month (Argentina) with none', () => {
    const debit = at('2027-02-20T12:00:00Z');
    expect(planChangeAt(debit, now)).toEqual(debit);
    expect(planChangeAt(null, now)).toEqual(at('2027-03-01T03:00:00Z'));
    expect(planChangeAt(at('2027-02-01T00:00:00Z'), now)).toEqual(at('2027-03-01T03:00:00Z'));
    // 31 December late at night in Argentina is still December there.
    expect(planChangeAt(null, at('2027-01-01T02:00:00Z'))).toEqual(at('2027-01-01T03:00:00Z'));
  });

  it('a Business that owes nothing is never asked for a card nor paused for it', () => {
    const notice = planNotice(
      {
        cobroPlanDesde: at('2027-01-01T00:00:00Z'),
        pausadaPorPagoAt: null,
        owes: false,
        paying: null,
        ended: null,
      },
      now,
    );
    expect(notice).toBeNull();
  });

  it('a lowered gratificación gives days for the card before pausing', () => {
    const notice = planNotice(
      {
        cobroPlanDesde: at('2027-02-17T00:00:00Z'),
        pausadaPorPagoAt: null,
        owes: true,
        paying: null,
        ended: null,
      },
      now,
    );
    expect(notice).toEqual({
      motivo: 'SIN_TARJETA',
      pausada: false,
      pausaEl: at('2027-02-17T00:00:00Z'),
    });
    expect(pausesNow(notice, now)).toBe(false);
    expect(pausesNow(notice, at('2027-02-17T00:00:00Z'))).toBe(true);
  });
});
