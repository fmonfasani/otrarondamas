import { movementOrigins, type OriginLookups } from './movement-origins';

const RETURN = { id: 'dev-1', ventaId: 'venta-2', numeroDevolucion: 4 };
const SUPPLIER_PAYMENT = { id: 'pp-1', numeroFactura: 'A-0001-00000123' };

function lookups(): jest.Mocked<OriginLookups> {
  return {
    payments: jest.fn().mockResolvedValue([
      { id: 'pago-1', ventaId: 'venta-1' },
      { id: 'pago-x', ventaId: null },
    ]),
    returns: jest.fn().mockResolvedValue([RETURN]),
    supplierPayments: jest.fn().mockResolvedValue([SUPPLIER_PAYMENT]),
    sales: jest.fn().mockResolvedValue([
      { id: 'venta-1', canal: 'presencial', numero: 12 },
      { id: 'venta-2', canal: 'online', numero: 13 },
      { id: 'venta-3', canal: 'presencial', numero: null },
    ]),
  };
}

function move(id: string, tipo: string, referenciaId: string | null) {
  return { id, tipo, referenciaId };
}

describe('movementOrigins', () => {
  it('gives each automatic movement its sale, return or supplier invoice', async () => {
    const reader = lookups();
    const origins = await movementOrigins(
      [
        move('m-1', 'Venta', 'pago-1'),
        move('m-2', 'Devolucion', 'dev-1'),
        move('m-3', 'Devolucion', 'venta-3'),
        move('m-4', 'PagoProveedor', 'pp-1'),
        move('m-5', 'Gasto', null),
      ],
      reader,
    );

    expect(origins.get('m-1')).toEqual({
      canal: 'presencial',
      ventaId: 'venta-1',
      ventaNumero: 12,
      devolucionNumero: null,
      facturaProveedor: null,
    });
    expect(origins.get('m-2')).toMatchObject({
      canal: 'online',
      ventaNumero: 13,
      devolucionNumero: 4,
    });
    // A voided sale's refund points to the sale itself.
    expect(origins.get('m-3')).toMatchObject({ canal: 'presencial', ventaId: 'venta-3' });
    expect(origins.get('m-4')).toMatchObject({ canal: null, facturaProveedor: 'A-0001-00000123' });
    expect(origins.has('m-5')).toBe(false);

    expect(reader.payments).toHaveBeenCalledWith(['pago-1']);
    expect(reader.returns).toHaveBeenCalledWith(['dev-1', 'venta-3']);
    expect(reader.sales).toHaveBeenCalledWith(['venta-3', 'venta-1', 'venta-2']);
  });

  it('leaves out movements whose reference is gone or has no sale', async () => {
    const origins = await movementOrigins(
      [move('m-1', 'Venta', 'pago-x'), move('m-2', 'Venta', 'pago-borrado')],
      lookups(),
    );
    expect(origins.size).toBe(0);
  });

  it('asks nothing for a shift with only manual movements', async () => {
    const reader = lookups();
    const origins = await movementOrigins([move('m-1', 'Ingreso', null)], reader);
    expect(origins.size).toBe(0);
    expect(reader.payments).not.toHaveBeenCalled();
    expect(reader.sales).not.toHaveBeenCalled();
  });
});
