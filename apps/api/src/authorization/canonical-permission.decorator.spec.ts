import {
  CANONICAL_PERMISSION_KEY,
  CanonicalPermission,
  byBodyValue,
  plusWhenBodyHas,
  readCanonicalRequirement,
  resolveRequirement,
} from './canonical-permission.decorator';
import { evaluate } from './authorization-engine';

describe('@CanonicalPermission (#161 stage 3, #168)', () => {
  describe('resolveRequirement', () => {
    it('normalises static declarations', () => {
      expect(resolveRequirement('ORDER_CANCEL', {})).toEqual(['ORDER_CANCEL']);
      expect(resolveRequirement(['CATALOG_MANAGE', 'PRICING_CHANGE'], {})).toEqual([
        'CATALOG_MANAGE',
        'PRICING_CHANGE',
      ]);
      expect(resolveRequirement('CUSTOMER_POLICY', {})).toBe('CUSTOMER_POLICY');
    });

    it('splits the Order state change into ORDER_CONFIRM / ORDER_CANCEL (#168)', () => {
      const orderStatus = byBodyValue(
        'estado',
        { CONFIRMADO: 'ORDER_CONFIRM', CANCELADO: 'ORDER_CANCEL' },
        'ORDERS_MANAGE',
      );
      expect(orderStatus({ body: { estado: 'CONFIRMADO' } })).toEqual(['ORDER_CONFIRM']);
      expect(orderStatus({ body: { estado: 'CANCELADO' } })).toEqual(['ORDER_CANCEL']);
      expect(orderStatus({ body: { estado: 'otro' } })).toEqual(['ORDERS_MANAGE']);
      expect(orderStatus({ body: { estado: 'constructor' } })).toEqual(['ORDERS_MANAGE']);
      expect(orderStatus({})).toEqual(['ORDERS_MANAGE']);
      expect(orderStatus({ body: 'not-an-object' })).toEqual(['ORDERS_MANAGE']);
    });

    it('adds PRICING_CHANGE only when a product update touches a price', () => {
      const productUpdate = plusWhenBodyHas(
        'CATALOG_MANAGE',
        ['precioMinorista', 'precioMayorista', 'descuentoPorcentaje'],
        'PRICING_CHANGE',
      );
      expect(productUpdate({ body: { nombre: 'x' } })).toEqual(['CATALOG_MANAGE']);
      expect(productUpdate({ body: { precioMinorista: 10 } })).toEqual([
        'CATALOG_MANAGE',
        'PRICING_CHANGE',
      ]);
    });
  });

  describe('readCanonicalRequirement', () => {
    class Controller {
      @CanonicalPermission('ORDERS_VIEW')
      list() {
        return undefined;
      }
      plain() {
        return undefined;
      }
    }

    it('reads the handler declaration and tolerates missing or invalid targets', () => {
      expect(
        readCanonicalRequirement({
          getHandler: () => Controller.prototype.list,
          getClass: () => Controller,
        }),
      ).toBe('ORDERS_VIEW');
      expect(
        readCanonicalRequirement({
          getHandler: () => Controller.prototype.plain,
          getClass: () => Controller,
        }),
      ).toBeUndefined();
      expect(
        readCanonicalRequirement({ getHandler: () => undefined, getClass: () => undefined }),
      ).toBeUndefined();
      expect(
        readCanonicalRequirement({
          getHandler: () => {
            throw new Error('boom');
          },
          getClass: () => Controller,
        }),
      ).toBeUndefined();
      expect(Reflect.getMetadata(CANONICAL_PERMISSION_KEY, Controller.prototype.list)).toBe(
        'ORDERS_VIEW',
      );
    });
  });

  describe('engine with a declaration', () => {
    const active = true;

    it('requires ALL declared permissions', () => {
      const declared = ['CATALOG_MANAGE', 'PRICING_CHANGE'] as const;
      expect(evaluate({ legacyRole: 'OWNER', active, declared }).decision).toBe('ALLOW');
      // A role without PRICING_CHANGE is denied even though it holds CATALOG_MANAGE.
      expect(evaluate({ legacyRole: 'ASISTENTE_LOCAL', active, declared })).toMatchObject({
        decision: 'DENY',
        reason: 'ROLE_LACKS_PERMISSION',
      });
    });

    it('resolves body-dependent declarations', () => {
      const confirm = byBodyValue('estado', { CONFIRMADO: 'ORDER_CONFIRM' }, 'ORDERS_MANAGE');
      const cancel = 'ORDER_CANCEL' as const;
      // Vendedor (ASISTENTE_LOCAL): confirms orders, does not cancel them (OR-B4-024).
      expect(
        evaluate({
          legacyRole: 'ASISTENTE_LOCAL',
          active,
          declared: confirm,
          request: { body: { estado: 'CONFIRMADO' } },
        }).decision,
      ).toBe('ALLOW');
      expect(
        evaluate({
          legacyRole: 'ASISTENTE_LOCAL',
          active,
          declared: cancel,
        }).decision,
      ).toBe('DENY');
    });

    it('handles policy markers and fails closed when nothing is declared (AUTH-10)', () => {
      const base = { legacyRole: 'ASISTENTE_LOCAL', active, declared: undefined };
      expect(evaluate({ ...base, declared: 'AUTHENTICATED' })).toMatchObject({
        decision: 'ALLOW',
        reason: 'SELF_SERVICE',
      });
      expect(evaluate({ ...base, active: false, declared: 'AUTHENTICATED' }).decision).toBe('DENY');
      expect(evaluate({ ...base, declared: 'PROVIDER_WEBHOOK' })).toMatchObject({
        decision: 'NOT_APPLICABLE',
        reason: 'PROVIDER_WEBHOOK',
      });
      expect(evaluate({ ...base, declared: 'PLATFORM_BUSINESSES_VIEW' })).toMatchObject({
        decision: 'NOT_APPLICABLE',
        reason: 'PLATFORM_POLICY',
      });
      expect(evaluate({ ...base, declared: 'CUSTOMER_POLICY' }).decision).toBe('NOT_APPLICABLE');
      expect(evaluate(base)).toMatchObject({ decision: 'DENY', reason: 'UNDECLARED' });
      expect(evaluate({ ...base, declared: 'CUSTOMERS_VIEW' }).decision).toBe('ALLOW');
      expect(evaluate({ ...base, legacyRole: 'OWNER', declared: 'USERS_VIEW' }).decision).toBe(
        'ALLOW',
      );
    });

    it('fails closed on a declaration that is not a catalogue permission', () => {
      expect(
        evaluate({
          legacyRole: 'OWNER',
          active,
          declared: 'ventas.crear' as never,
        }),
      ).toMatchObject({ decision: 'DENY', reason: 'UNKNOWN_CODE' });
    });
  });
});
