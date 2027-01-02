import { AsyncLocalStorage } from 'node:async_hooks';
import { createCookie } from 'react-router';

/**
 * SSD-SUC-001 — the branch the panel works in. The choice lives in its own cookie and travels to
 * the API with every call of the request, so no screen has to remember it. It is only a preference:
 * the API checks on each call that the person reaches that branch.
 */
export const ALL_BRANCHES = 'todas';
const HEADER = 'x-sucursal-id';

const cookie = createCookie('ws_sucursal', {
  httpOnly: true,
  path: '/',
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 60 * 60 * 24 * 365,
});

const current = new AsyncLocalStorage<string | null>();

/** An id as the API makes them, or «todas»; anything else is as if nothing was chosen. */
export function validBranchChoice(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : null;
}

export async function branchChoice(request: Request): Promise<string | null> {
  return validBranchChoice(await cookie.parse(request.headers.get('Cookie')).catch(() => null));
}

/** The Set-Cookie that saves the choice, or removes it (null). */
export const saveBranchChoice = (choice: string | null) =>
  choice ? cookie.serialize(choice) : cookie.serialize('', { maxAge: 0 });

export const withBranchChoice = <T>(choice: string | null, run: () => T): T => current.run(choice, run);

/** What every authenticated call adds. */
export function branchHeader(): Record<string, string> {
  const choice = current.getStore();
  return choice ? { [HEADER]: choice } : {};
}

/** For a call about every branch the person reaches, whatever they chose. */
export const everyBranch = (): Record<string, string> => ({ [HEADER]: ALL_BRANCHES });
