import { PERMISSIONS } from './canonical-permissions';
import { evaluate } from './authorization-engine';
import { ORDER_STATUS_CHANGE } from './canonical-permission.decorator';

describe('canonical authorization engine (#161, single decider)', () => {
  const active = true;

  it('allows by role through the approved matrix', () => {
    expect(evaluate({ declared: 'SALES_CREATE', legacyRole: 'OWNER', active })).toMatchObject({
      decision: 'ALLOW',
      canonicalRole: 'OWNER',
      reason: 'ROLE_HAS_PERMISSION',
      required: ['SALES_CREATE'],
    });
    expect(
      evaluate({ declared: 'CASH_EXPENSE', legacyRole: 'ASISTENTE_LOCAL', active }),
    ).toMatchObject({ decision: 'ALLOW', canonicalRole: 'VENDEDOR' });
  });

  it('denies what the role does not hold', () => {
    expect(
      evaluate({ declared: 'PRICING_CHANGE', legacyRole: 'ASISTENTE_LOCAL', active }),
    ).toMatchObject({ decision: 'DENY', reason: 'ROLE_LACKS_PERMISSION' });
  });

  it('requires all the declared permissions', () => {
    expect(
      evaluate({
        declared: ['SALES_CREATE', 'PRICING_CHANGE'],
        legacyRole: 'ASISTENTE_LOCAL',
        active,
      }).decision,
    ).toBe('DENY');
    expect(
      evaluate({ declared: ['SALES_CREATE', 'PRICING_CHANGE'], legacyRole: 'OWNER', active })
        .decision,
    ).toBe('ALLOW');
  });

  it('resolves body-dependent declarations (#168)', () => {
    const vendedor = (estado: string) =>
      evaluate({
        declared: ORDER_STATUS_CHANGE,
        legacyRole: 'ASISTENTE_LOCAL',
        active,
        request: { body: { estado } },
      });
    expect(vendedor('CONFIRMADO')).toMatchObject({
      decision: 'ALLOW',
      required: ['ORDER_CONFIRM'],
    });
    expect(vendedor('CANCELADO')).toMatchObject({ decision: 'DENY', required: ['ORDER_CANCEL'] });
  });

  it('fails closed for undeclared endpoints, unknown permissions, unknown and non-Membership roles and inactive principals', () => {
    expect(evaluate({ declared: undefined, legacyRole: 'OWNER', active }).reason).toBe(
      'UNDECLARED',
    );
    expect(
      evaluate({ declared: 'ventas.crear' as never, legacyRole: 'OWNER', active }).reason,
    ).toBe('UNKNOWN_CODE');
    expect(evaluate({ declared: [], legacyRole: 'OWNER', active }).reason).toBe('UNKNOWN_CODE');
    expect(evaluate({ declared: 'SALES_CREATE', legacyRole: 'SUPERUSER', active }).reason).toBe(
      'UNKNOWN_ROLE',
    );
    expect(evaluate({ declared: 'SALES_CREATE', legacyRole: undefined, active }).reason).toBe(
      'UNKNOWN_ROLE',
    );
    expect(evaluate({ declared: 'SALES_CREATE', legacyRole: 'PROVEEDOR', active }).reason).toBe(
      'NOT_A_MEMBERSHIP_ROLE',
    );
    expect(evaluate({ declared: 'SALES_CREATE', legacyRole: 'OWNER', active: false }).reason).toBe(
      'INACTIVE',
    );
    for (const input of [
      { declared: undefined, legacyRole: 'OWNER', active },
      { declared: 'nope' as never, legacyRole: 'OWNER', active },
      { declared: 'SALES_CREATE' as const, legacyRole: 'SUPERUSER', active },
      { declared: 'SALES_CREATE' as const, legacyRole: 'REPARTIDOR', active },
      { declared: 'SALES_CREATE' as const, legacyRole: 'OWNER', active: false },
    ]) {
      expect(evaluate(input).decision).toBe('DENY');
    }
  });

  it('allows self-service to an active principal only', () => {
    expect(evaluate({ declared: 'AUTHENTICATED', legacyRole: 'PROVEEDOR', active })).toMatchObject({
      decision: 'ALLOW',
      reason: 'SELF_SERVICE',
    });
    expect(
      evaluate({ declared: 'AUTHENTICATED', legacyRole: 'OWNER', active: false }).decision,
    ).toBe('DENY');
  });

  it('does not decide customer, provider-webhook or platform policies', () => {
    expect(evaluate({ declared: 'CUSTOMER_POLICY', legacyRole: null, active })).toMatchObject({
      decision: 'NOT_APPLICABLE',
      reason: 'CUSTOMER_POLICY',
    });
    expect(evaluate({ declared: 'PROVIDER_WEBHOOK', legacyRole: null, active }).reason).toBe(
      'PROVIDER_WEBHOOK',
    );
    expect(
      evaluate({ declared: 'PLATFORM_BUSINESSES_VIEW', legacyRole: 'OWNER', active }).reason,
    ).toBe('PLATFORM_POLICY');
  });

  it('lets the Owner pass every Business permission of the catalogue', () => {
    const denied = PERMISSIONS.filter(
      (declared) => evaluate({ declared, legacyRole: 'OWNER', active }).decision !== 'ALLOW',
    );
    expect(denied).toEqual([]);
  });
});
