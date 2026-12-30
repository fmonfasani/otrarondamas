import { describe, expect, it } from 'vitest';
import {
  asRepeat,
  campaignMissText,
  openText,
  campaignStateText,
  importText,
  repeatText,
  stepWhen,
} from '~/utils/mass-mail';
import { siteOfPage } from '~/services/sitio.server';

const counts = { total: 10, PENDIENTE: 2, ENVIANDO: 0, ENVIADO: 7, ERROR: 0, OMITIDO: 1 };
const when = (iso: string) => `[${iso}]`;

describe('SSD-MAIL-001 v0.8 — envíos masivos en Plataforma', () => {
  it('dice dónde está cada campaña', () => {
    expect(campaignStateText({ estado: 'BORRADOR', programadaPara: null }, when)).toBe('Borrador');
    expect(campaignStateText({ estado: 'PROGRAMADA', programadaPara: 'x' }, when)).toBe(
      'Sale el [x]',
    );
    expect(
      campaignStateText({ estado: 'ENVIANDO', programadaPara: null, envios: counts }, when),
    ).toBe('Saliendo: 7 de 10');
    expect(
      campaignStateText({ estado: 'CANCELADA', programadaPara: null, envios: counts }, when),
    ).toBe('Frenada: salió a 7 de 10');
  });

  it('cuenta a quién no le llegó', () => {
    expect(campaignMissText(counts)).toBe('1 sin enviar (se dieron de baja o se frenó)');
    expect(campaignMissText({ ...counts, OMITIDO: 0 })).toBeNull();
  });

  it('resume lo que sumó una carga', () => {
    expect(importText({ agregados: 1, repetidos: 0, invalidas: 0 })).toBe('Agregamos 1 persona.');
    expect(importText({ agregados: 5, repetidos: 2, invalidas: 1 })).toBe(
      'Agregamos 5 personas, 2 ya estaban, 1 líneas sin un correo válido.',
    );
  });

  it('la baja vive en el sitio de clientes (no pide certificado)', () => {
    expect(siteOfPage('/baja')).toBe('clientes');
    expect(siteOfPage('/es/platform-admin/correo/masivos')).toBe('negocios');
  });

  it('v0.9: dice cuándo sale cada correo de la serie', () => {
    expect(stepWhen(0)).toBe('Al entrar (bienvenida)');
    expect(stepWhen(1)).toBe('Al día siguiente');
    expect(stepWhen(7)).toBe('A los 7 días');
  });

  it('v0.9: la campaña que se repite y su borrador nuevo', () => {
    expect(repeatText('SEMANAL')).toBe('Se repite cada semana');
    expect(repeatText('NUNCA')).toBeNull();
    expect(asRepeat('MENSUAL')).toBe('MENSUAL');
    expect(asRepeat('otra')).toBe('NUNCA');
    expect(
      campaignStateText({ estado: 'BORRADOR', programadaPara: null, sugeridaPara: 'y' }, when),
    ).toBe('Borrador para revisar (va el [y])');
  });
});

/** SSD-MAIL-001 v0.11 (D-MAIL-19) — aperturas y clics. */
describe('openText', () => {
  it('cuenta aperturas y clics sobre lo enviado', () => {
    const base = { total: 28, PENDIENTE: 0, ENVIANDO: 0, ENVIADO: 28, ERROR: 0, OMITIDO: 0 };
    expect(openText(undefined)).toBeNull();
    expect(openText({ ...base, ENVIADO: 0 })).toBeNull();
    expect(openText({ ...base, abiertos: 12 })).toBe('La abrieron 12 de 28 (43 %)');
    expect(openText({ ...base, abiertos: 12, conClic: 1 })).toBe(
      'La abrieron 12 de 28 (43 %) · 1 tocó un enlace',
    );
    expect(openText({ ...base, ENVIADO: 4, abiertos: 4, conClic: 3 })).toBe(
      'La abrieron 4 de 4 (100 %) · 3 tocaron un enlace',
    );
  });
});
