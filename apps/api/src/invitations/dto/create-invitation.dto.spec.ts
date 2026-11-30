import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInvitationDto, INVITABLE_ROLES } from './create-invitation.dto';

// OR-B4-027 (#160): staff invitations offer the canonical staff roles only.
describe('CreateInvitationDto roles', () => {
  const errorsFor = async (rol: string) =>
    validate(plainToInstance(CreateInvitationDto, { email: 'staff@example.test', rol }));

  it('offers ADMIN, VENDEDOR, GESTOR_DE_STOCK and REPARTIDOR (OR-B4-054)', async () => {
    expect([...INVITABLE_ROLES]).toEqual(['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR']);
    for (const rol of INVITABLE_ROLES) expect(await errorsFor(rol)).toEqual([]);
  });

  it('rejects OWNER, the ASISTENTE_LOCAL alias and the non-Membership roles', async () => {
    for (const rol of ['OWNER', 'ASISTENTE_LOCAL', 'PROVEEDOR', 'SUPERUSER']) {
      expect(await errorsFor(rol)).not.toEqual([]);
    }
  });
});
