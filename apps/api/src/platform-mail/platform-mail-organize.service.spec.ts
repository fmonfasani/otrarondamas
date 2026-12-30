import { PlatformMailOrganizeService } from './platform-mail-organize.service';
import type { PrismaService } from '../prisma/prisma.service';

function fakePrisma() {
  const prisma = {
    correoPlataformaEtiqueta: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'e-1', nombre: 'Proveedores', color: 'azul' }),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    correoPlataformaMensaje: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    correoPlataformaMensajeEtiqueta: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    correoPlataformaAdjunto: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    correoPlataformaFiltro: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'f-1' }),
    },
    correoPlataformaBuzon: { findFirst: jest.fn().mockResolvedValue(null) },
    usuario: { findUnique: jest.fn().mockResolvedValue({ businessId: 'biz-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn().mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return prisma;
}

const service = (prisma: ReturnType<typeof fakePrisma>) =>
  new PlatformMailOrganizeService(prisma as unknown as PrismaService);

describe('SSD-MAIL-001 v0.10 — etiquetas (D-MAIL-17 A)', () => {
  it('crea una etiqueta del administrador; un color desconocido queda gris', async () => {
    const prisma = fakePrisma();
    await service(prisma).createLabel('u-1', { nombre: '  Proveedores ', color: 'fucsia' });
    expect(prisma.correoPlataformaEtiqueta.create.mock.calls[0][0].data).toEqual({
      usuarioId: 'u-1',
      nombre: 'Proveedores',
      color: 'gris',
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data.accion).toBe('PLATFORM_MAIL_LABEL_CREATE');
  });

  it('no deja poner en un hilo la etiqueta de otro administrador', async () => {
    const prisma = fakePrisma();
    prisma.correoPlataformaMensaje.findFirst.mockResolvedValue({ buzonId: 'b-1', hiloId: 'h-1' });
    prisma.correoPlataformaEtiqueta.findMany.mockResolvedValue([]);
    await expect(service(prisma).setThreadLabels('u-1', 'm-1', ['e-ajena'])).rejects.toThrow(
      'Esa etiqueta no existe.',
    );
    expect(prisma.correoPlataformaEtiqueta.findMany.mock.calls[0][0].where).toEqual({
      id: { in: ['e-ajena'] },
      usuarioId: 'u-1',
    });
    expect(prisma.correoPlataformaMensajeEtiqueta.createMany).not.toHaveBeenCalled();
  });

  it('las etiquetas de un hilo quedan en todos sus correos', async () => {
    const prisma = fakePrisma();
    prisma.correoPlataformaMensaje.findFirst.mockResolvedValue({ buzonId: 'b-1', hiloId: 'h-1' });
    prisma.correoPlataformaEtiqueta.findMany.mockResolvedValue([{ id: 'e-1' }]);
    prisma.correoPlataformaMensaje.findMany.mockResolvedValue([{ id: 'm-1' }, { id: 'm-2' }]);
    await service(prisma).setThreadLabels('u-1', 'm-1', ['e-1', 'e-1']);
    expect(prisma.correoPlataformaMensajeEtiqueta.createMany.mock.calls[0][0].data).toEqual([
      { mensajeId: 'm-1', etiquetaId: 'e-1' },
      { mensajeId: 'm-2', etiquetaId: 'e-1' },
    ]);
  });
});

describe('SSD-MAIL-001 v0.10 — filtros (D-MAIL-18)', () => {
  it('un filtro tiene que hacer algo', async () => {
    const prisma = fakePrisma();
    await expect(
      service(prisma).createFilter('u-1', { campo: 'DE', contiene: 'x@y.com' }),
    ).rejects.toThrow('Elegí qué hace el filtro.');
    expect(prisma.correoPlataformaFiltro.create).not.toHaveBeenCalled();
  });

  it('no acepta el buzón de otro administrador', async () => {
    const prisma = fakePrisma();
    await expect(
      service(prisma).createFilter('u-1', {
        campo: 'ASUNTO',
        contiene: 'oferta',
        papelera: true,
        buzonId: 'b-ajeno',
      }),
    ).rejects.toThrow('Ese buzón no existe.');
    expect(prisma.correoPlataformaBuzon.findFirst.mock.calls[0][0].where).toEqual({
      id: 'b-ajeno',
      usuarioId: 'u-1',
    });
  });
});

describe('SSD-MAIL-001 v0.10 — Papelera (D-MAIL-16 A)', () => {
  it('borra para siempre lo que lleva más de 30 días, con sus adjuntos', async () => {
    const prisma = fakePrisma();
    prisma.correoPlataformaMensaje.findMany.mockResolvedValue([{ id: 'm-1' }]);
    const now = new Date('2027-02-10T00:00:00Z');
    await expect(service(prisma).purgeOld(now)).resolves.toBe(1);
    expect(prisma.correoPlataformaMensaje.findMany.mock.calls[0][0].where).toEqual({
      eliminadoEn: { lt: new Date('2027-01-11T00:00:00Z') },
    });
    expect(prisma.correoPlataformaAdjunto.deleteMany).toHaveBeenCalledWith({
      where: { mensajeId: { in: ['m-1'] } },
    });
    expect(prisma.correoPlataformaMensaje.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['m-1'] } },
    });
  });

  it('solo borra para siempre un hilo propio que está en la Papelera', async () => {
    const prisma = fakePrisma();
    await expect(service(prisma).purgeThread('u-1', 'm-1')).rejects.toThrow(
      'Ese correo no está en la Papelera.',
    );
    expect(prisma.correoPlataformaMensaje.findFirst.mock.calls[0][0].where).toEqual({
      id: 'm-1',
      Buzon: { usuarioId: 'u-1' },
      eliminadoEn: { not: null },
    });
    expect(prisma.correoPlataformaMensaje.deleteMany).not.toHaveBeenCalled();
  });
});
