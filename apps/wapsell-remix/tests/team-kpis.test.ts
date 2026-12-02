import { describe, expect, it } from 'vitest';
import { teamKpis } from '../app/routes/_business.panel.equipo';

describe('Equipo cards', () => {
  it('counts active people, dossiers to approve, invitations and suspended access', () => {
    const k = teamKpis(
      [
        { status: 'ACTIVE', estadoLegajo: 'APROBADO' },
        { status: 'ACTIVE', estadoLegajo: 'PENDIENTE' },
        { status: 'SUSPENDED', estadoLegajo: null },
        { status: 'INACTIVE', estadoLegajo: 'PENDIENTE' },
      ],
      3,
    );
    expect(k).toEqual({ active: 2, pendingDossiers: 2, invitations: 3, suspended: 1 });
  });
});
