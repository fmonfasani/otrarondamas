import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';

/**
 * Runs a serializable transaction again when it lost against another one at the same moment: Postgres
 * refused it (P2034), or the other one wrote first the row that must be unique (P2002). `run` has to
 * read again what it decides on, so the new attempt sees what the other wrote.
 */
export async function retryOnConflict<T>(run: () => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const conflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || error.code === 'P2002');
      if (!conflict || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt + randomInt(30)));
    }
  }
}
