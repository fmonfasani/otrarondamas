import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { CompradorService, DELETED_CUSTOMER } from '../../src/auth/comprador/comprador.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ProfilePhotoService } from '../../src/profile-photo/profile-photo.service';
import { deleteMessagingOf } from './helpers/store-catalog.fixture';

/**
 * Google Play account deletion (Owner, 2026-12-08: anonymize). The buyer account and its
 * personal data go away; the business keeps its orders under «Cliente eliminado».
 */
describe('P30 — borrar la cuenta del comprador', () => {
  let prisma: PrismaService;
  let buyers: CompradorService;
  let token: string;
  let company: string;
  let buyer: string;
  let customer: string;
  let delivered: string;
  let open: string;
  let message: string;
  const password = randomBytes(9).toString('base64url');
  const photos = mkdtempSync(path.join(tmpdir(), 'p30-'));
  const photo = path.join(photos, 'perfiles', 'ana.jpg');

  beforeAll(async () => {
    process.env.CATALOG_STORAGE_DIR = photos;
    mkdirSync(path.dirname(photo));
    writeFileSync(photo, 'foto');
    prisma = new PrismaService();
    await prisma.$connect();
    const jwt = new JwtService({ secret: 'p30-secret' });
    // Deleting needs the database, the session and the photos; the rest is unused.
    buyers = new CompradorService(
      prisma,
      jwt,
      null as never,
      null as never,
      null as never,
      new ProfilePhotoService(),
    );
    const suffix = Date.now();
    company = (
      await prisma.empresa.create({
        data: { nombre: `P30 ${suffix}`, slug: `p30-${suffix}`, configuracion: {} },
      })
    ).id;
    buyer = (
      await prisma.comprador.create({
        data: {
          email: `p30-${suffix}@example.test`,
          nombre: 'Ana Pérez',
          passwordHash: await bcrypt.hash(password, 4),
          facebookId: `p30-${suffix}`,
          fotoKey: 'perfiles/ana.jpg',
          emailVerificadoAt: new Date(),
        },
      })
    ).id;
    token = await jwt.signAsync({ sub: buyer, typ: 'comprador' });
    customer = (
      await prisma.cliente.create({
        data: {
          businessId: company,
          compradorId: buyer,
          nombre: 'Ana Pérez',
          email: `p30-${suffix}@example.test`,
          telefono: '341 555-0101',
          direccion: 'Av. Pellegrini 1234',
          cuit: '20-12345678-3',
        },
      })
    ).id;
    const place = {
      businessId: company,
      clienteId: customer,
      canalOrigen: 'web',
      total: 100,
      direccionEntrega: 'Av. Pellegrini 1234',
      indicacionesEntrega: 'Timbre 4B',
      latEntrega: -32.9,
      lngEntrega: -60.6,
    };
    delivered = (await prisma.pedido.create({ data: { ...place, estado: 'ENTREGADO' } })).id;
    open = (await prisma.pedido.create({ data: { ...place, estado: 'CONFIRMADO' } })).id;
    const conversation = await prisma.conversation.create({
      data: { businessId: company, type: 'DIRECT' },
    });
    message = (
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          businessId: company,
          authorCustomerId: customer,
          sequence: 1,
          clientMessageId: `p30-${suffix}`,
          type: 'TEXT',
          content: 'Mi dirección es Av. Pellegrini 1234',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await deleteMessagingOf(prisma, [company]);
    await prisma.pedido.deleteMany({ where: { businessId: company } });
    await prisma.cliente.deleteMany({ where: { businessId: company } });
    await prisma.comprador.deleteMany({ where: { id: buyer } });
    await prisma.empresa.deleteMany({ where: { id: company } });
    await prisma.$disconnect();
    delete process.env.CATALOG_STORAGE_DIR;
    rmSync(photos, { recursive: true, force: true });
  });

  it('asks for the word and the password, and waits for open orders', async () => {
    await expect(buyers.deleteAccount(token, { confirmacion: 'si', password })).rejects.toThrow(
      'ELIMINAR',
    );
    await expect(
      buyers.deleteAccount(token, { confirmacion: 'ELIMINAR', password: 'otra' }),
    ).rejects.toThrow('contraseña');
    await expect(
      buyers.deleteAccount(token, { confirmacion: 'ELIMINAR', password }),
    ).rejects.toThrow('pedidos en curso');
    expect(await prisma.comprador.count({ where: { id: buyer } })).toBe(1);
    expect(existsSync(photo)).toBe(true);
  });

  it('deletes the account and anonymizes; the business keeps the order', async () => {
    await prisma.pedido.update({ where: { id: open }, data: { estado: 'CANCELADO' } });
    await expect(
      buyers.deleteAccount(token, { confirmacion: 'ELIMINAR', password }),
    ).resolves.toEqual({ eliminada: true });

    expect(await prisma.comprador.count({ where: { id: buyer } })).toBe(0);
    expect(existsSync(photo)).toBe(false);
    expect(await prisma.cliente.findUniqueOrThrow({ where: { id: customer } })).toMatchObject({
      nombre: DELETED_CUSTOMER,
      email: null,
      telefono: null,
      direccion: null,
      passwordHash: null,
      activo: false,
      compradorId: null,
      cuit: '20-12345678-3',
    });
    expect(await prisma.pedido.findUniqueOrThrow({ where: { id: delivered } })).toMatchObject({
      estado: 'ENTREGADO',
      direccionEntrega: null,
      indicacionesEntrega: null,
      latEntrega: null,
      lngEntrega: null,
    });
    const chat = await prisma.message.findUniqueOrThrow({ where: { id: message } });
    expect(chat.content).toBeNull();
    expect(chat.deletedAt).not.toBeNull();
    // The session dies with the account.
    await expect(buyers.fromSession(token)).rejects.toThrow('Sesión inválida');
  });
});
