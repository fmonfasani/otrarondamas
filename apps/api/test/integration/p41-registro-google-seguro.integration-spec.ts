import { createHash, randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { CompradorService } from '../../src/auth/comprador/comprador.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Registro con Google, sin robo anticipado de la cuenta (Owner, 2026-12-11). Someone may start a
 * buyer account with another person's email and a password of their own; it stays unverified.
 * When the email's owner then signs in with Google (which proves the email), that password and
 * any pending link are dropped: only the real owner gets in. A verified account keeps its own.
 */
describe('P41 — registro con Google sin robo anticipado', () => {
  let prisma: PrismaService;
  let buyers: CompradorService;
  const suffix = Date.now();
  const attackerPassword = randomBytes(9).toString('base64url');
  const ownerPassword = randomBytes(9).toString('base64url');
  const emails = {
    victim: `p41-victima-${suffix}@example.test`,
    verified: `p41-verificada-${suffix}@example.test`,
  };
  const google = (email: string, id: string) => ({
    googleId: `p41-${id}-${suffix}`,
    email,
    emailVerified: true,
    nombre: 'P41',
    fotoUrl: null,
  });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    buyers = new CompradorService(
      prisma,
      new JwtService({ secret: 'p41-secret' }),
      null as never,
      null as never,
      null as never,
      { syncFromGoogle: async () => undefined } as never,
    );
  });

  afterAll(async () => {
    const ids = (
      await prisma.comprador.findMany({
        where: { email: { in: Object.values(emails) } },
        select: { id: true },
      })
    ).map((b) => b.id);
    await prisma.compradorToken.deleteMany({ where: { compradorId: { in: ids } } });
    await prisma.comprador.deleteMany({ where: { id: { in: ids } } });
    // SSD-IAM-002: a verified buyer gets a person-only User.
    await prisma.user.deleteMany({
      where: { email: { contains: `-${suffix}@` }, usuarioId: null },
    });
    await prisma.$disconnect();
  });

  it('an unverified account started by someone else loses its password and links', async () => {
    const started = await prisma.comprador.create({
      data: {
        email: emails.victim,
        nombre: 'Atacante',
        passwordHash: await bcrypt.hash(attackerPassword, 4),
      },
    });
    await prisma.compradorToken.create({
      data: {
        compradorId: started.id,
        tipo: 'VERIFICAR_EMAIL',
        tokenHash: createHash('sha256').update(`p41-${suffix}`).digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    await buyers.loginWithGoogle(google(emails.victim, 'victima'));

    const after = await prisma.comprador.findUniqueOrThrow({ where: { id: started.id } });
    expect(after.passwordHash).toBeNull();
    expect(after.emailVerificadoAt).not.toBeNull();
    expect(after.googleId).toBe(`p41-victima-${suffix}`);
    expect(
      await prisma.compradorToken.count({ where: { compradorId: started.id, usedAt: null } }),
    ).toBe(0);
    await expect(buyers.login(emails.victim, attackerPassword)).rejects.toThrow(
      'El email o la contraseña no son correctos.',
    );
  });

  it('a verified account linking Google keeps its own password', async () => {
    await prisma.comprador.create({
      data: {
        email: emails.verified,
        nombre: 'Dueña',
        passwordHash: await bcrypt.hash(ownerPassword, 4),
        emailVerificadoAt: new Date(),
      },
    });
    await buyers.loginWithGoogle(google(emails.verified, 'verificada'));
    await expect(buyers.login(emails.verified, ownerPassword)).resolves.toBeDefined();
  });

  it('signing up with a password on a Google account points to Google', async () => {
    await expect(
      buyers.register({ nombre: 'Otra', email: emails.victim, password: ownerPassword }),
    ).rejects.toThrow('creada con Google');
  });
});
