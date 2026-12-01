import { decideIdentity, nameWords, namesMatch } from './identity-match';
import type { A13Person } from './arca-a13';

const person = (over: Partial<A13Person> = {}): A13Person => ({
  cuil: '20409876543',
  nombre: 'LUCAS MARTIN',
  apellido: 'FERREYRA',
  activo: true,
  fallecido: false,
  ...over,
});

describe('OR-B4-059 — identity match (rule D3)', () => {
  it('reads words without accents or case, keeping Ñ and dropping particles', () => {
    expect(nameWords('Sofía Núñez-de la Peña')).toEqual(['SOFIA', 'NUÑEZ', 'PEÑA']);
  });

  it('matches with one surname word and one given name, in any order and case', () => {
    expect(namesMatch('Lucas Ferreyra', person())).toBe(true);
    expect(namesMatch('ferreyra, martín', person())).toBe(true);
    expect(
      namesMatch('Valeria Gómez', person({ nombre: 'VALERIA', apellido: 'GOMEZ PEREZ' })),
    ).toBe(true);
  });

  it('does not match with only the surname, only the given name, or a particle', () => {
    expect(namesMatch('Ana Ferreyra', person())).toBe(false);
    expect(namesMatch('Lucas Gómez', person())).toBe(false);
    expect(namesMatch('Lucas de la Torre', person({ apellido: 'DE LA PEÑA' }))).toBe(false);
  });
});

describe('OR-B4-059 — identity outcome', () => {
  it('VERIFICADA when a key of the DNI is active, alive and has the name', () => {
    expect(decideIdentity('Lucas Ferreyra', [person()])).toEqual({
      estado: 'VERIFICADA',
      cuil: '20409876543',
      nombreArca: 'FERREYRA LUCAS MARTIN',
      motivo: null,
    });
  });

  it('picks the matching key when the DNI has more than one', () => {
    const other = person({ cuil: '27409876548', nombre: 'MARIA', apellido: 'LOPEZ' });
    expect(decideIdentity('Lucas Ferreyra', [other, person()])).toMatchObject({
      estado: 'VERIFICADA',
      cuil: '20409876543',
    });
  });

  it('NO_ENCONTRADA when ARCA has nobody with the DNI', () => {
    expect(decideIdentity('Lucas Ferreyra', [])).toMatchObject({
      estado: 'NO_ENCONTRADA',
      cuil: null,
    });
  });

  it('NO_COINCIDE with the reason: deceased, inactive key or another name', () => {
    expect(decideIdentity('Lucas Ferreyra', [person({ fallecido: true })])).toMatchObject({
      estado: 'NO_COINCIDE',
      motivo: 'ARCA informa a esa persona como fallecida.',
    });
    expect(decideIdentity('Lucas Ferreyra', [person({ activo: false })])).toMatchObject({
      estado: 'NO_COINCIDE',
      motivo: 'El CUIL de ese DNI está inactivo en ARCA.',
    });
    expect(decideIdentity('Martina Sosa', [person()])).toMatchObject({
      estado: 'NO_COINCIDE',
      nombreArca: 'FERREYRA LUCAS MARTIN',
      motivo: 'El nombre no coincide con el que figura en ARCA para ese DNI.',
    });
  });
});
