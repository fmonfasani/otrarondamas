import { createHash, randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';
import type { EmailService } from '../../src/email/email.service';
import {
  BUYER_RESET,
  PASSWORD_RESET_COOLDOWN_MS,
  PASSWORD_RESET_TTL_MS,
  PasswordResetService,
} from '../../src/auth/password-reset.service';

// Figma "Recuperar contraseña" → "Revisa tu correo" → "Nueva contraseña", against a real
// database: single-use, expiring links that never reveal whether an account exists, for the work
// account, the buyer account, or both when they share the email.
describe('Password reset', () => {
  const tag = randomUUID().slice(0, 8);
  let prisma: PrismaService;
  let service: PasswordResetService;
  let empresaId: string;
  let sent: { to: string; html: string }[];
  const email = `reset-${tag}@example.test`;
  const inactiveEmail = `reset-inactive-${tag}@example.test`;
  let usuarioId: string;

  const tokenFrom = (html: string) => {
    const match = /nueva-contrasena\?token=([A-Za-z0-9_-]+)/.exec(html);
    if (!match) throw new Error('no reset link in the email');
    return decodeURIComponent(match[1]);
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const fakeEmail = {
      send: async (to: string, _subject: string, html: string) => {
        sent.push({ to, html });
        return true;
      },
    } as unknown as EmailService;
    service = new PasswordResetService(prisma, fakeEmail);
    empresaId = (
      await prisma.empresa.create({
        data: { nombre: `Reset ${tag}`, slug: `reset-${tag}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    usuarioId = (
      await prisma.usuario.create({
        data: {
          businessId: empresaId,
          nombre: 'Lucía Pérez',
          email,
          rol: 'OWNER',
          activo: true,
          passwordHash: await bcrypt.hash('vieja-clave-123', 10),
        },
        select: { id: true },
      })
    ).id;
    await prisma.usuario.create({
      data: {
        businessId: empresaId,
        nombre: 'Inactivo',
        email: inactiveEmail,
        rol: 'VENDEDOR',
        activo: false,
      },
    });
  });

  beforeEach(() => {
    sent = [];
  });

  afterAll(async () => {
    // Their links go with them.
    await prisma?.comprador.deleteMany({ where: { email: { contains: tag } } });
    if (empresaId) {
      await prisma.passwordResetToken.deleteMany({ where: { Usuario: { businessId: empresaId } } });
      await prisma.usuario.deleteMany({ where: { businessId: empresaId } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
    }
    await prisma?.$disconnect();
  });

  it('sends a link for an active account, stores only its hash, and resets the password once', async () => {
    const t0 = new Date('2030-01-01T10:00:00Z');
    await service.requestReset(email, t0);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(email);
    const token = tokenFrom(sent[0].html);

    const stored = await prisma.passwordResetToken.findMany({ where: { usuarioId } });
    expect(stored).toHaveLength(1);
    expect(stored[0].tokenHash).not.toContain(token);
    expect(stored[0].expiresAt.getTime() - t0.getTime()).toBe(PASSWORD_RESET_TTL_MS);

    await service.resetPassword(token, 'nueva-clave-456', new Date(t0.getTime() + 60_000));
    const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
    expect(await bcrypt.compare('nueva-clave-456', usuario.passwordHash as string)).toBe(true);

    // Single use.
    await expect(
      service.resetPassword(token, 'otra-clave-789', new Date(t0.getTime() + 120_000)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an expired link', async () => {
    const t0 = new Date('2030-01-02T10:00:00Z');
    await service.requestReset(email, t0);
    const token = tokenFrom(sent[0].html);
    await expect(
      service.resetPassword(
        token,
        'nueva-clave-456',
        new Date(t0.getTime() + PASSWORD_RESET_TTL_MS),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps only the newest link and rate-limits repeated requests', async () => {
    const t0 = new Date('2030-01-03T10:00:00Z');
    await service.requestReset(email, t0);
    await service.requestReset(email, new Date(t0.getTime() + PASSWORD_RESET_COOLDOWN_MS - 1));
    expect(sent).toHaveLength(1); // second request within the cooldown: no email

    await service.requestReset(email, new Date(t0.getTime() + PASSWORD_RESET_COOLDOWN_MS + 1));
    expect(sent).toHaveLength(2);
    const [older, newer] = sent.map((m) => tokenFrom(m.html));
    const at = new Date(t0.getTime() + PASSWORD_RESET_COOLDOWN_MS + 10_000);
    await expect(service.resetPassword(older, 'nueva-clave-456', at)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.resetPassword(newer, 'nueva-clave-456', at)).resolves.toBeUndefined();
  });

  it('does not email unknown or inactive accounts, and answers the same', async () => {
    await expect(
      service.requestReset(`nobody-${tag}@example.test`, new Date('2030-01-04T10:00:00Z')),
    ).resolves.toBeUndefined();
    await expect(
      service.requestReset(inactiveEmail, new Date('2030-01-04T10:00:00Z')),
    ).resolves.toBeUndefined();
    expect(sent).toHaveLength(0);
  });

  it('rejects an unknown token', async () => {
    await expect(service.resetPassword('x'.repeat(43), 'nueva-clave-456')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  describe('for a buyer', () => {
    const minutes = (from: Date, n: number) => new Date(from.getTime() + n * 60_000);
    const newBuyer = async (buyerEmail: string, confirmed = true) =>
      prisma.comprador.create({
        data: {
          email: buyerEmail,
          nombre: 'Lucía Pérez',
          passwordHash: await bcrypt.hash('vieja-clave-123', 4),
          emailVerificadoAt: confirmed ? new Date('2029-12-01T10:00:00Z') : null,
        },
      });
    const signsInWith = async ({ id }: { id: string }, password: string) => {
      const { passwordHash } = await prisma.comprador.findUniqueOrThrow({ where: { id } });
      return bcrypt.compare(password, passwordHash as string);
    };

    it('sends a link however the email was typed, and it works once', async () => {
      const t0 = new Date('2030-02-01T10:00:00Z');
      const buyer = await newBuyer(`compra-${tag}@example.test`);
      await service.requestReset(` Compra-${tag}@Example.test `, t0);
      expect(sent.map((mail) => mail.to)).toEqual([buyer.email]);
      const token = tokenFrom(sent[0].html);
      const [stored] = await prisma.compradorToken.findMany({ where: { compradorId: buyer.id } });
      expect(stored).toMatchObject({ tipo: BUYER_RESET, usedAt: null });
      expect(stored.tokenHash).not.toContain(token);
      expect(stored.expiresAt).toEqual(new Date(t0.getTime() + PASSWORD_RESET_TTL_MS));

      await service.resetPassword(token, 'nueva-clave-456', minutes(t0, 5));
      expect(await signsInWith(buyer, 'nueva-clave-456')).toBe(true);
      await expect(
        service.resetPassword(token, 'otra-clave-789', minutes(t0, 6)),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(await signsInWith(buyer, 'nueva-clave-456')).toBe(true);
    });

    it('waits a minute between links, and only the newest works', async () => {
      const t0 = new Date('2030-02-02T10:00:00Z');
      const buyer = await newBuyer(`apuro-${tag}@example.test`);
      await service.requestReset(buyer.email, t0);
      await service.requestReset(buyer.email, minutes(t0, 0.5));
      expect(sent).toHaveLength(1);
      await service.requestReset(buyer.email, minutes(t0, 2));
      const [older, newer] = sent.map((mail) => tokenFrom(mail.html));
      await expect(
        service.resetPassword(older, 'nueva-clave-456', minutes(t0, 3)),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.resetPassword(newer, 'nueva-clave-456', minutes(t0, 3)),
      ).resolves.toBeUndefined();
    });

    it('gives an account that never confirmed its email to whoever opens the link', async () => {
      const t0 = new Date('2030-02-03T10:00:00Z');
      const buyer = await newBuyer(`sin-confirmar-${tag}@example.test`, false);
      const pending = await prisma.compradorToken.create({
        data: {
          compradorId: buyer.id,
          tipo: 'VERIFICAR_EMAIL',
          tokenHash: `pendiente-${tag}`,
          expiresAt: minutes(t0, 600),
        },
      });
      await service.requestReset(buyer.email, t0);
      await service.resetPassword(tokenFrom(sent[0].html), 'nueva-clave-456', minutes(t0, 5));
      expect(await prisma.comprador.findUnique({ where: { id: buyer.id } })).toMatchObject({
        emailVerificadoAt: minutes(t0, 5),
      });
      expect(await signsInWith(buyer, 'nueva-clave-456')).toBe(true);
      expect(await prisma.compradorToken.findUnique({ where: { id: pending.id } })).toMatchObject({
        usedAt: minutes(t0, 5),
      });
    });

    it('sends one link for the work and the buyer account of the same email', async () => {
      const t0 = new Date('2030-02-04T10:00:00Z');
      const buyer = await newBuyer(email);
      await service.requestReset(email, t0);
      expect(sent).toHaveLength(1);
      await service.resetPassword(tokenFrom(sent[0].html), 'una-para-las-dos', minutes(t0, 5));
      expect(await signsInWith(buyer, 'una-para-las-dos')).toBe(true);
      const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
      expect(await bcrypt.compare('una-para-las-dos', usuario.passwordHash as string)).toBe(true);
    });

    // SSD-IAM-003 (BR-IAM3-006): each app's link changes only that app's account.
    it("with the app that asks, changes only that app's account, linking to its own site", async () => {
      const t0 = new Date('2030-02-07T10:00:00Z');
      const both = `ambas-${tag}@example.test`;
      const work = await prisma.usuario.create({
        data: {
          businessId: empresaId,
          nombre: 'Ambas',
          email: both,
          rol: 'VENDEDOR',
          activo: true,
          passwordHash: await bcrypt.hash('vieja-clave-123', 4),
        },
      });
      const buyer = await newBuyer(both);
      const worksWith = async (password: string) =>
        bcrypt.compare(
          password,
          (await prisma.usuario.findUniqueOrThrow({ where: { id: work.id } }))
            .passwordHash as string,
        );
      const saved = process.env.BUSINESS_WEB_URL;
      process.env.BUSINESS_WEB_URL = 'https://negocios.example.test';
      try {
        await service.requestReset(both, t0, 'negocios');
        expect(sent[0].html).toContain('https://negocios.example.test/es/auth/nueva-contrasena');
        await service.resetPassword(tokenFrom(sent[0].html), 'clave-negocio-1', minutes(t0, 5));
        expect(await worksWith('clave-negocio-1')).toBe(true);
        expect(await signsInWith(buyer, 'vieja-clave-123')).toBe(true);

        sent.length = 0;
        await service.requestReset(both, minutes(t0, 10), 'clientes');
        expect(sent[0].html).not.toContain('negocios.example.test');
        await service.resetPassword(tokenFrom(sent[0].html), 'clave-compra-2', minutes(t0, 15));
        expect(await signsInWith(buyer, 'clave-compra-2')).toBe(true);
        expect(await worksWith('clave-negocio-1')).toBe(true);
      } finally {
        if (saved === undefined) delete process.env.BUSINESS_WEB_URL;
        else process.env.BUSINESS_WEB_URL = saved;
      }
    });

    it('reaches whoever was removed from a team, and only their account to buy', async () => {
      const t0 = new Date('2030-02-05T10:00:00Z');
      const buyer = await newBuyer(inactiveEmail);
      await service.requestReset(inactiveEmail, t0);
      expect(sent).toHaveLength(1);
      await service.resetPassword(tokenFrom(sent[0].html), 'nueva-clave-456', minutes(t0, 5));
      expect(await signsInWith(buyer, 'nueva-clave-456')).toBe(true);
      expect(
        await prisma.usuario.findUniqueOrThrow({ where: { email: inactiveEmail } }),
      ).toMatchObject({ activo: false, passwordHash: null });
    });

    it('does nothing for a closed account, nor with another kind of link', async () => {
      const t0 = new Date('2030-02-06T10:00:00Z');
      const buyer = await newBuyer(`cerrada-${tag}@example.test`);
      const other = randomUUID();
      await prisma.compradorToken.create({
        data: {
          compradorId: buyer.id,
          tipo: 'UNIR_CUENTA',
          tokenHash: createHash('sha256').update(other).digest('hex'),
          expiresAt: minutes(t0, 60),
        },
      });
      await expect(service.resetPassword(other, 'nueva-clave-456', t0)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      await service.requestReset(buyer.email, t0);
      const token = tokenFrom(sent[0].html);
      await prisma.comprador.update({ where: { id: buyer.id }, data: { activo: false } });
      await expect(
        service.resetPassword(token, 'nueva-clave-456', minutes(t0, 5)),
      ).rejects.toBeInstanceOf(BadRequestException);
      await service.requestReset(buyer.email, minutes(t0, 10));
      expect(sent).toHaveLength(1);
      expect(await signsInWith(buyer, 'vieja-clave-123')).toBe(true);
    });
  });
});
