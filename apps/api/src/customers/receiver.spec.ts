import { BadRequestException } from '@nestjs/common';
import { receiverFields } from './receiver';

describe('receiverFields (D-CUS-03)', () => {
  it('keeps a valid CUIT without dashes, and a DNI of 7 or 8 numbers', () => {
    expect(receiverFields({ tipoDocumento: 'CUIT', numeroDocumento: '20-12345678-6' })).toEqual({
      tipoDocumento: 'CUIT',
      numeroDocumento: '20123456786',
    });
    expect(receiverFields({ tipoDocumento: 'DNI', numeroDocumento: '12.345.678' })).toEqual({
      tipoDocumento: 'DNI',
      numeroDocumento: '12345678',
    });
  });

  it('refuses a wrong check digit, a short DNI, and one half without the other', () => {
    const bad = [
      { tipoDocumento: 'CUIT' as const, numeroDocumento: '20123456781' },
      { tipoDocumento: 'CUIL' as const, numeroDocumento: '2012345678' },
      { tipoDocumento: 'DNI' as const, numeroDocumento: '12345' },
      { tipoDocumento: 'CUIT' as const },
      { numeroDocumento: '20123456786' },
    ];
    for (const input of bad) expect(() => receiverFields(input)).toThrow(BadRequestException);
  });

  it('an empty number clears both; only what was sent is written', () => {
    expect(receiverFields({ tipoDocumento: 'CUIT', numeroDocumento: '' })).toEqual({
      tipoDocumento: null,
      numeroDocumento: null,
    });
    expect(receiverFields({ condicionIvaReceptor: 'MONOTRIBUTO', razonSocial: '  ' })).toEqual({
      condicionIvaReceptor: 'MONOTRIBUTO',
      razonSocial: null,
    });
    expect(receiverFields({})).toEqual({});
  });

  it('on edit, a new type is checked against the saved number', () => {
    const saved = { tipoDocumento: 'DNI' as const, numeroDocumento: '12345678' };
    expect(() => receiverFields({ tipoDocumento: 'CUIT' }, saved)).toThrow(/CUIT no es válido/);
    expect(receiverFields({ numeroDocumento: '23456789' }, saved)).toEqual({
      tipoDocumento: 'DNI',
      numeroDocumento: '23456789',
    });
  });
});
