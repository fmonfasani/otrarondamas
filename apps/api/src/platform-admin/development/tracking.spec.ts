import { criticidad } from './tracking.service';

describe('risk criticality (probability × impact)', () => {
  it('goes from 1 to 9', () => {
    expect(criticidad('BAJO', 'BAJO')).toBe(1);
    expect(criticidad('ALTO', 'MEDIO')).toBe(6);
    expect(criticidad('MEDIO', 'ALTO')).toBe(6);
    expect(criticidad('ALTO', 'ALTO')).toBe(9);
  });
});
