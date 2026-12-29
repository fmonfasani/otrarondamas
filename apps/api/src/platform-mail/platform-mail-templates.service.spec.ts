import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PlatformMailTemplatesService } from './platform-mail-templates.service';
import type { PrismaService } from '../prisma/prisma.service';

function fakePrisma() {
  return {
    correoPlataformaPlantilla: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(({ data }) => ({ id: 't-1', nombre: data.nombre })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    usuario: { findUnique: jest.fn().mockResolvedValue({ businessId: 'w' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
}

const make = (prisma: object) =>
  new PlatformMailTemplatesService(prisma as unknown as PrismaService);

describe('SSD-MAIL-001 v0.7 — templates, each administrator their own (D-MAIL-07 A)', () => {
  it("lists, reads, changes and deletes only the administrator's own", async () => {
    const prisma = fakePrisma();
    const service = make(prisma);
    await service.list('u-1');
    await expect(service.get('u-1', 't-9')).rejects.toBeInstanceOf(NotFoundException);
    await service.update('u-1', 't-1', { nombre: 'Bienvenida', html: '<p>Hola</p>' });
    await service.remove('u-1', 't-1');
    const t = prisma.correoPlataformaPlantilla;
    expect(t.findMany.mock.calls[0][0].where).toEqual({ usuarioId: 'u-1' });
    expect(t.findFirst.mock.calls[0][0].where).toEqual({ id: 't-9', usuarioId: 'u-1' });
    expect(t.updateMany.mock.calls[0][0].where).toEqual({ id: 't-1', usuarioId: 'u-1' });
    expect(t.deleteMany.mock.calls[0][0].where).toEqual({ id: 't-1', usuarioId: 'u-1' });
  });

  it("another administrator's template is not changed nor deleted", async () => {
    const prisma = fakePrisma();
    prisma.correoPlataformaPlantilla.updateMany.mockResolvedValue({ count: 0 });
    prisma.correoPlataformaPlantilla.deleteMany.mockResolvedValue({ count: 0 });
    const service = make(prisma);
    const input = { nombre: 'X', html: '<p>Hola</p>' };
    await expect(service.update('u-2', 't-1', input)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('u-2', 't-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('keeps the body sanitized like a mail, and audits with ids only', async () => {
    const prisma = fakePrisma();
    await make(prisma).create('u-1', {
      nombre: '  Bienvenida   cliente ',
      asunto: ' Hola ',
      html: '<p onclick="x()">Hola <script>alert(1)</script><b>vos</b></p>',
    });
    const { data } = prisma.correoPlataformaPlantilla.create.mock.calls[0][0];
    expect(data).toEqual({
      usuarioId: 'u-1',
      nombre: 'Bienvenida cliente',
      asunto: 'Hola',
      html: '<p>Hola <b>vos</b></p>',
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toEqual({
      businessId: 'w',
      usuarioId: 'u-1',
      accion: 'PLATFORM_MAIL_TEMPLATE_CREATE',
      entidadAfectada: 'CorreoPlataformaPlantilla',
      entidadId: 't-1',
    });
  });

  it('needs a name and a text, and has a limit', async () => {
    const prisma = fakePrisma();
    const service = make(prisma);
    await expect(service.create('u-1', { nombre: ' ', html: '<p>x</p>' })).rejects.toThrow(
      /nombre/,
    );
    await expect(service.create('u-1', { nombre: 'A', html: '<p> </p>' })).rejects.toThrow(/texto/);
    prisma.correoPlataformaPlantilla.count.mockResolvedValue(100);
    await expect(service.create('u-1', { nombre: 'A', html: '<p>x</p>' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('says when the name is already used', async () => {
    const prisma = fakePrisma();
    prisma.correoPlataformaPlantilla.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(
      make(prisma).create('u-1', { nombre: 'A', html: '<p>x</p>' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
