import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * #164 — the cut-over board (docs/WAPSELL-DOCUMENTATION/09-TRANSFORMATION/
 * 44-CUTOVER-CRITERIOS-IDENTIDAD-164.md §4).
 *
 * The files below still read or write the legacy identity (`Usuario`) or name the legacy business
 * key (`empresaId`). The lists only shrink: a new file that uses them fails here (write it against
 * User/Membership/BusinessContext instead), and a file that stopped using them fails until it is
 * taken off the list, so the board always says what is left.
 */

/** Files that access the `Usuario` model (prisma/tx `.usuario.`). */
const USUARIO_MODEL_FILES = [
  'audit/audit-reporting.service.ts',
  'auditoria/auditoria.service.ts',
  'auth/account.service.ts',
  'auth/auth.controller.ts',
  'auth/auth.google.service.ts',
  'auth/auth.service.ts',
  'auth/comprador/comprador.service.ts',
  'auth/guards/permissions.guard.ts',
  'auth/mfa/mfa-policy.service.ts',
  'auth/mfa/mfa.service.ts',
  'auth/password-reset.service.ts',
  'auth/signup.service.ts',
  'business-context/business-context.service.ts',
  'cash-register/cash-register.service.ts',
  'dossier/dossier.controller.ts',
  'dossier/dossier.service.ts',
  'invitations/invitations.service.ts',
  'mass-mail/mass-mail.service.ts',
  'membership/membership-revocation.service.ts',
  'membership/team-management.service.ts',
  'messaging/messaging.service.ts',
  'orders/deliveries.service.ts',
  'platform-admin/create-business.ts',
  'platform-admin/platform-admin.service.ts',
  'platform-admin/platform-insights.service.ts',
  'platform-mail/platform-mail-organize.service.ts',
  'platform-mail/platform-mail-templates.service.ts',
  'platform-mail/platform-mail.service.ts',
  'users/users.controller.ts',
];

/** Files that name the legacy business key `empresaId`. */
const EMPRESA_ID_FILES = [
  'analytics/analytics.controller.ts',
  'auth/auth.customer.service.ts',
  'authorizations/authorizations.controller.ts',
  'business-context/business-context.module.ts',
  'business-context/business-context.service.ts',
  'cash-register/cash-register.controller.ts',
  'catalog/catalog-hierarchy.controller.ts',
  'catalog/catalog.controller.ts',
  'customers/customers.controller.ts',
  'customers/customers.service.ts',
  'dossier/dossier.controller.ts',
  'inventory/inventory.service.ts',
  'messaging/messaging.service.ts',
  'prisma/company-scope.extension.ts',
  'prisma/company-scoped-prisma.service.ts',
];

const SRC = join(process.cwd(), 'src');
const USUARIO_MODEL = /\b(?:prisma|tx|db|client)\.usuario\./;
const EMPRESA_ID = /empresaId/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

function filesMatching(pattern: RegExp): string[] {
  return sourceFiles(SRC)
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
    .map((path) => relative(SRC, path).split(sep).join('/'))
    .sort();
}

describe('#164 cut-over board: legacy identity usage only shrinks', () => {
  it.each([
    ['the Usuario model', USUARIO_MODEL, USUARIO_MODEL_FILES],
    ['empresaId', EMPRESA_ID, EMPRESA_ID_FILES],
  ])(
    '%s is used only by the listed files, and every listed file still uses it',
    (_, pattern, listed) => {
      const actual = filesMatching(pattern);
      expect({ nuevos: actual.filter((f) => !listed.includes(f)) }).toEqual({ nuevos: [] });
      expect({ yaNoLoUsan: listed.filter((f) => !actual.includes(f)) }).toEqual({ yaNoLoUsan: [] });
    },
  );
});
