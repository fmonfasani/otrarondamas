import { actorOf } from './auditoria.service';

const BUSINESS = 'b-1';
const own = { id: 'u-1', nombre: 'Ana', email: 'ana@negocio.test', businessId: BUSINESS };
const wapsell = {
  id: 'u-9',
  nombre: 'Equipo',
  email: 'equipo@wapsell.test',
  businessId: 'b-wapsell',
};

describe('Auditoría: who a business sees (Owner, 2026-12-29, option A)', () => {
  it('shows its own people with name and e-mail', () => {
    expect(actorOf(own, BUSINESS)).toEqual({ id: 'u-1', nombre: 'Ana', email: 'ana@negocio.test' });
  });

  it('shows Wapsell’s team as «Wapsell», without name, e-mail or id', () => {
    expect(actorOf(wapsell, BUSINESS)).toEqual({ id: null, nombre: 'Wapsell', email: null });
  });

  it('keeps entries without a person as the system', () => {
    expect(actorOf(null, BUSINESS)).toBeNull();
  });
});
