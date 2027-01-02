import 'reflect-metadata';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOfferDto } from './dto/create-offer.dto';
import { OffersController } from './offers.controller';

/**
 * Matriz de procesos — M42 Ofertas (sin SPEC; los procesos salen de offers.controller.ts).
 * P-OFF-01 Crear una oferta y P-OFF-02 Terminarla, una variante por cada rechazo del código.
 */

const BUSINESS = 'b-test-ofertas';
const USER = { id: 'u-owner' } as never;
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const FAM = '33333333-3333-4333-8333-333333333333';
const OFERTA = '44444444-4444-4444-8444-444444444444';

type Producto = { id: string; nombre: string; precioMinorista: Prisma.Decimal };
const producto = (id: string, nombre: string, precio: number): Producto => ({
  id,
  nombre,
  precioMinorista: new Prisma.Decimal(precio),
});

function setup(
  opts: {
    productos?: Producto[];
    familia?: { id: string; nombre: string } | null;
    oferta?: object | null;
  } = {},
) {
  const productos = opts.productos ?? [producto(P1, 'Yerba', 3000), producto(P2, 'Azúcar', 1500)];
  const tx = {
    oferta: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: OFERTA,
        ...data,
        descuentoPorcentaje:
          data.descuentoPorcentaje == null
            ? null
            : new Prisma.Decimal(data.descuentoPorcentaje as number),
        precioOferta:
          data.precioOferta == null ? null : new Prisma.Decimal(data.precioOferta as number),
      })),
      findFirst: jest.fn(async () => opts.oferta ?? null),
      update: jest.fn(async ({ data }: { data: object }) => ({ ...(opts.oferta ?? {}), ...data })),
    },
    ofertaProducto: { createMany: jest.fn(async () => ({ count: 0 })) },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const db = {
    familia: { findFirst: jest.fn(async () => (opts.familia === undefined ? null : opts.familia)) },
    producto: {
      findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        productos.filter((p) => where.id.in.includes(p.id)),
      ),
    },
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  const context = {
    resolveForAuthenticatedUser: jest.fn(async () => ({ businessId: BUSINESS })),
    resolveCompanyId: jest.fn(async (id: string) => id),
  };
  const controller = new OffersController(
    { forCompany: () => db } as never,
    context as never,
    {} as never,
  );
  return { controller, db, tx };
}

const dto = (extra: Partial<CreateOfferDto> = {}): CreateOfferDto =>
  ({
    nombre: 'Semana de la yerba',
    tipo: 'PORCENTAJE',
    descuentoPorcentaje: 10,
    desde: '2099-01-01',
    hasta: '2099-01-07',
    productoIds: [P1],
    ...extra,
  }) as CreateOfferDto;

describe('M42 Ofertas — P-OFF-01 Crear una oferta', () => {
  it('[UC-OFF-01.V0] por productos con porcentaje: crea, enlaza los productos y audita', async () => {
    const { controller, tx } = setup();
    const offer = await controller.create(dto({ productoIds: [P1, P2, P1] }), USER);
    expect(offer).toMatchObject({
      businessId: BUSINESS,
      tipo: 'PORCENTAJE',
      descuentoPorcentaje: expect.anything(),
      precioOferta: null,
      soloTienda: false,
      familiaId: null,
    });
    expect(tx.ofertaProducto.createMany).toHaveBeenCalledWith({
      data: [
        { businessId: BUSINESS, ofertaId: OFERTA, productoId: P1 },
        { businessId: BUSINESS, ofertaId: OFERTA, productoId: P2 },
      ],
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accion: 'OFERTA_CREADA', businessId: BUSINESS }),
      }),
    );
  });

  it('[UC-OFF-01.V0] por categoría con porcentaje: sin productos enlazados', async () => {
    const { controller, tx } = setup({ familia: { id: FAM, nombre: 'Almacén' } });
    await expect(
      controller.create(dto({ productoIds: undefined, familiaId: FAM }), USER),
    ).resolves.toMatchObject({ familiaId: FAM });
    expect(tx.ofertaProducto.createMany).not.toHaveBeenCalled();
  });

  it('[UC-OFF-01.V0] por productos con precio de oferta menor al de lista', async () => {
    const { controller } = setup();
    await expect(
      controller.create(
        dto({ tipo: 'PRECIO', descuentoPorcentaje: undefined, precioOferta: 2500 }),
        USER,
      ),
    ).resolves.toMatchObject({ tipo: 'PRECIO', descuentoPorcentaje: null });
  });

  it.each([
    ['ni productos ni categoría', { productoIds: undefined }],
    ['productos y categoría a la vez', { familiaId: FAM }],
  ])('[UC-OFF-01.V1] %s → 400', async (_n, extra) => {
    const { controller, tx } = setup();
    await expect(controller.create(dto(extra), USER)).rejects.toThrow(
      'Elegí los productos o una categoría.',
    );
    expect(tx.oferta.create).not.toHaveBeenCalled();
  });

  it('[UC-OFF-01.V2] porcentaje sin descuento → 400', async () => {
    const call = () => setup().controller.create(dto({ descuentoPorcentaje: undefined }), USER);
    await expect(call()).rejects.toThrow(BadRequestException);
    await expect(call()).rejects.toThrow('Indicá el porcentaje de descuento.');
  });

  it('[UC-OFF-01.V3] precio sin precio de oferta → 400', async () => {
    await expect(
      setup().controller.create(dto({ tipo: 'PRECIO', descuentoPorcentaje: undefined }), USER),
    ).rejects.toThrow('Indicá el precio de oferta.');
  });

  it('[UC-OFF-01.V4] categoría con precio → 400', async () => {
    await expect(
      setup().controller.create(
        dto({ tipo: 'PRECIO', precioOferta: 10, productoIds: undefined, familiaId: FAM }),
        USER,
      ),
    ).rejects.toThrow(/va con porcentaje, no con un precio/);
  });

  it('[UC-OFF-01.V5] termina antes de empezar → 400', async () => {
    await expect(
      setup().controller.create(dto({ desde: '2099-02-01', hasta: '2099-01-01' }), USER),
    ).rejects.toThrow('La oferta termina antes de empezar.');
  });

  it('[UC-OFF-01.V6] días que ya pasaron → 400', async () => {
    await expect(
      setup().controller.create(dto({ desde: '2020-01-01', hasta: '2020-01-02' }), USER),
    ).rejects.toThrow(/ya habría terminado/);
  });

  it('[UC-OFF-01.V7] categoría de otro negocio o inexistente → 404', async () => {
    await expect(
      setup({ familia: null }).controller.create(
        dto({ productoIds: undefined, familiaId: FAM }),
        USER,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('[UC-OFF-01.V8] un producto inexistente, inactivo o de otro negocio → 404', async () => {
    const { controller, tx } = setup({ productos: [producto(P1, 'Yerba', 3000)] });
    await expect(controller.create(dto({ productoIds: [P1, P2] }), USER)).rejects.toThrow(
      'Algún producto no existe o está inactivo.',
    );
    expect(tx.oferta.create).not.toHaveBeenCalled();
  });

  it('[UC-OFF-01.V9] precio de oferta igual o mayor al de lista → 400 y nombra los productos', async () => {
    const { controller } = setup();
    await expect(
      controller.create(
        dto({
          tipo: 'PRECIO',
          descuentoPorcentaje: undefined,
          precioOferta: 1500,
          productoIds: [P1, P2],
        }),
        USER,
      ),
    ).rejects.toThrow('El precio de oferta tiene que ser menor que el precio de «Azúcar».');
  });

  it('[UC-OFF-01] DTO (fuera del código del controlador): descuento entre 1 y 99, días AAAA-MM-DD', async () => {
    const errors = async (body: object) =>
      (await validate(plainToInstance(CreateOfferDto, { ...dto(), ...body }))).map(
        (e) => e.property,
      );
    expect(await errors({})).toEqual([]);
    expect(await errors({ descuentoPorcentaje: 0 })).toEqual(['descuentoPorcentaje']);
    expect(await errors({ descuentoPorcentaje: 100 })).toEqual(['descuentoPorcentaje']);
    expect(await errors({ desde: '01/01/2099' })).toEqual(['desde']);
    expect(await errors({ productoIds: ['no-es-uuid'] })).toEqual(['productoIds']);
    expect(await errors({ tipo: 'DOSXUNO' })).toEqual(['tipo']);
  });
});

describe('M42 Ofertas — P-OFF-02 Terminar una oferta', () => {
  const vigente = {
    id: OFERTA,
    nombre: 'Semana',
    desde: new Date('2020-01-01'),
    hasta: new Date('2099-01-01'),
    terminadaEn: null,
  };

  it('[UC-OFF-02.V0] termina una oferta vigente ahora y lo audita', async () => {
    const { controller, tx } = setup({ oferta: vigente });
    const ended = await controller.end(OFERTA, USER);
    expect(ended).toMatchObject({ estado: 'terminada', terminadaEn: expect.any(Date) });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accion: 'OFERTA_TERMINADA' }) }),
    );
  });

  it('[UC-OFF-02.V1] oferta de otro negocio o inexistente → 404', async () => {
    await expect(setup({ oferta: null }).controller.end(OFERTA, USER)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('[UC-OFF-02.V2] ya terminada → 409, sin tocarla', async () => {
    const { controller, tx } = setup({
      oferta: { ...vigente, terminadaEn: new Date('2026-01-01') },
    });
    await expect(controller.end(OFERTA, USER)).rejects.toThrow(ConflictException);
    expect(tx.oferta.update).not.toHaveBeenCalled();
  });

  it('[UC-OFF-02.V2] una oferta que ya venció por fecha también cuenta como terminada → 409', async () => {
    const { controller } = setup({ oferta: { ...vigente, hasta: new Date('2021-01-01') } });
    await expect(controller.end(OFERTA, USER)).rejects.toThrow('Esa oferta ya terminó.');
  });
});
