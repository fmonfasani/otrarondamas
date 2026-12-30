import {
  cleanCbu,
  isValidAlias,
  isValidCbu,
  readTransfer,
  transferAudit,
  transferOf,
  transferReady,
} from './transferencia';

// D-PAY-21 / BR-PAY-034 — the store's transfer account. The two CBUs are examples published with
// their check digits; changing any digit breaks one block.
const CBU = '2850590940090418135201';
const OTHER_CBU = '0170099220000067797370';

describe('transferencia', () => {
  it('checks both check digits of a CBU or CVU', () => {
    expect(isValidCbu(CBU)).toBe(true);
    expect(isValidCbu(OTHER_CBU)).toBe(true);
    // A wrong digit in the bank block, then in the account block.
    expect(isValidCbu('2850590840090418135201')).toBe(false);
    expect(isValidCbu('2850590940090418135202')).toBe(false);
    expect(isValidCbu('285059094009041813520')).toBe(false);
    expect(isValidCbu('28505909400904181352O1')).toBe(false);
  });

  it('takes the CBU as people paste it', () => {
    expect(cleanCbu(' 2850590-9 4009 0418.135201 ')).toBe(CBU);
  });

  it('follows the BCRA alias rules: 6 to 20 letters, digits, dot and hyphen', () => {
    expect(isValidAlias('mi.negocio-ok')).toBe(true);
    expect(isValidAlias('ABC123')).toBe(true);
    expect(isValidAlias('corto')).toBe(false);
    expect(isValidAlias('un.alias.demasiado.largo')).toBe(false);
    expect(isValidAlias('con espacio')).toBe(false);
    expect(isValidAlias('pañuelo.rojo')).toBe(false);
  });

  it('reads nothing as transfers off', () => {
    expect(transferOf(null)).toEqual({ activo: false, alias: null, cbu: null, titular: null });
    expect(transferOf({ transferencia: 'x' })).toEqual({
      activo: false,
      alias: null,
      cbu: null,
      titular: null,
    });
  });

  it('turns transfers off when the stored data is not enough to pay', () => {
    expect(
      transferOf({ transferencia: { activo: true, alias: 'mal', cbu: '123', titular: 'Ana' } }),
    ).toEqual({ activo: false, alias: null, cbu: null, titular: 'Ana' });
    expect(
      transferOf({ transferencia: { activo: true, alias: 'tienda.ana', titular: ' Ana Gómez ' } }),
    ).toEqual({ activo: true, alias: 'tienda.ana', cbu: null, titular: 'Ana Gómez' });
  });

  it('needs an alias or a CBU, and the holder, to take transfers', () => {
    expect(transferReady({ activo: true, alias: null, cbu: CBU, titular: 'Ana' })).toBe(true);
    expect(transferReady({ activo: true, alias: 'tienda.ana', cbu: null, titular: null })).toBe(
      false,
    );
    expect(readTransfer({ activo: true, alias: 'tienda.ana' })).toEqual({
      error: 'Para aceptar transferencias, cargá el alias o el CBU/CVU y el titular de la cuenta.',
    });
    expect(readTransfer({ activo: true, cbu: CBU, titular: 'Ana Gómez' })).toEqual({
      settings: { activo: true, alias: null, cbu: CBU, titular: 'Ana Gómez' },
    });
  });

  it('saves the data with transfers off, and refuses malformed fields', () => {
    expect(readTransfer({ activo: false, alias: 'tienda.ana' })).toEqual({
      settings: { activo: false, alias: 'tienda.ana', cbu: null, titular: null },
    });
    expect(readTransfer({ alias: 'mal' })).toEqual({
      error: 'El alias tiene de 6 a 20 caracteres: letras, números, punto y guion.',
    });
    expect(readTransfer({ cbu: '2850590940090418135202' })).toEqual({
      error: 'El CBU o CVU tiene 22 números y no coincide: revisalo en tu banco o billetera.',
    });
    expect(readTransfer({ titular: 'x'.repeat(81) })).toEqual({
      error: 'El titular tiene 80 caracteres como máximo.',
    });
  });

  it('audits only whether it is on and the last digits', () => {
    expect(
      transferAudit({ activo: true, alias: 'tienda.ana', cbu: CBU, titular: 'Ana Gómez' }),
    ).toEqual({ activo: true, conAlias: true, cbuTermina: '5201' });
  });
});
