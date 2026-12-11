import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import type { PrismaService } from '../../../src/prisma/prisma.service';

/**
 * 7A — a store account is usable only after its email is confirmed. Tests cannot read the
 * mail, so they register, put a known link on the row and open it, like the customer would.
 */
export async function registerConfirmed(
  base: string,
  prisma: PrismaService,
  slug: string,
  body: { nombre: string; email: string; password: string },
) {
  await request(base).post(`/auth/cliente/negocio/${slug}/registro`).send(body).expect(201);
  const token = randomBytes(24).toString('base64url');
  await prisma.cliente.updateMany({
    where: { email: body.email, emailVerificadoAt: null, Empresa: { slug } },
    data: {
      emailTokenHash: createHash('sha256').update(token).digest('hex'),
      emailTokenVenceAt: new Date(Date.now() + 60_000),
    },
  });
  return request(base).post(`/auth/cliente/negocio/${slug}/confirmar`).send({ token }).expect(200);
}
