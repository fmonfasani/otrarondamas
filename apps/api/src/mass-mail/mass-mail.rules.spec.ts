import {
  DAY_MS,
  massDailyMax,
  nextDate,
  parseContacts,
  personalize,
  unsubscribeEmail,
  unsubscribeFooter,
  unsubscribeHeaders,
  unsubscribeUrl,
  stepWindow,
} from './mass-mail.rules';

const SECRET = 'x'.repeat(40);

describe('SSD-MAIL-001 v0.8 — reglas de envíos masivos', () => {
  it('lee un CSV con encabezado, comillas, punto y coma y repetidos', () => {
    const csv =
      'email;nombre\r\n"Ana@Ejemplo.com";"Ana, la de ventas"\nbeto@ejemplo.com\nana@ejemplo.com;Otra\nno-es-correo;Juan\n\n';
    expect(parseContacts(csv)).toEqual({
      contactos: [
        { email: 'ana@ejemplo.com', nombre: 'Ana, la de ventas' },
        { email: 'beto@ejemplo.com', nombre: null },
      ],
      invalidas: 1,
    });
  });

  it('acepta el nombre antes del correo', () => {
    expect(parseContacts('Carla, carla@x.com').contactos).toEqual([
      { email: 'carla@x.com', nombre: 'Carla' },
    ]);
  });

  it('el enlace de baja sólo sirve para la dirección que firmó', () => {
    const url = new URL(unsubscribeUrl('https://wapsell.com', 'ana@x.com', SECRET));
    expect(url.pathname).toBe('/baja');
    const e = url.searchParams.get('e') ?? '';
    const t = url.searchParams.get('t') ?? '';
    expect(unsubscribeEmail(e, t, SECRET)).toBe('ana@x.com');
    expect(unsubscribeEmail(e, t, 'y'.repeat(40))).toBeNull();
    const other = Buffer.from('beto@x.com').toString('base64url');
    expect(unsubscribeEmail(other, t, SECRET)).toBeNull();
    expect(unsubscribeEmail(e, 'corto', SECRET)).toBeNull();
  });

  it('pone el nombre, escapado en el HTML', () => {
    expect(personalize('<p>Hola {{ nombre }}</p>', '<b>Ana</b>', true)).toBe(
      '<p>Hola &lt;b&gt;Ana&lt;/b&gt;</p>',
    );
    expect(personalize('Hola {{nombre}}:', null, false)).toBe('Hola:');
    expect(personalize('<p>Gracias {{nombre}}, listo</p>', '  ', true)).toBe(
      '<p>Gracias, listo</p>',
    );
  });

  it('cada correo trae la baja de un clic (RFC 8058)', () => {
    const url = 'https://wapsell.com/baja?e=a&t=b';
    expect(unsubscribeHeaders(url)).toEqual({
      'List-Unsubscribe': `<${url}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(unsubscribeFooter(url).html).toContain('href="https://wapsell.com/baja?e=a&amp;t=b"');
    expect(unsubscribeFooter(url).text).toContain(url);
  });

  it('tope diario: el configurado, o 300', () => {
    expect(massDailyMax({ MASS_MAIL_DAILY_MAX: '50' })).toBe(50);
    expect(massDailyMax({ MASS_MAIL_DAILY_MAX: 'mucho' })).toBe(300);
    expect(massDailyMax({})).toBe(300);
  });

  it('la próxima repetición: una semana, o el mismo día del mes siguiente', () => {
    const at = new Date('2027-01-31T12:00:00Z');
    expect(nextDate(at, 'SEMANAL')?.toISOString()).toBe('2027-02-07T12:00:00.000Z');
    expect(nextDate(at, 'MENSUAL')?.toISOString()).toBe('2027-02-28T12:00:00.000Z');
    expect(nextDate(new Date('2027-03-15T09:30:00Z'), 'MENSUAL')?.toISOString()).toBe(
      '2027-04-15T09:30:00.000Z',
    );
    expect(nextDate(at, 'NUNCA')).toBeNull();
  });

  it('un paso es solo para quien entró después de activar y de crear el paso', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    const activadaEn = new Date('2027-01-01T00:00:00Z');
    const step = { dias: 3, createdAt: new Date('2027-01-02T00:00:00Z') };
    expect(stepWindow(step, activadaEn, now)).toEqual({
      desde: step.createdAt,
      hasta: new Date(now.getTime() - 3 * DAY_MS),
    });
    expect(stepWindow({ dias: 30, createdAt: activadaEn }, activadaEn, now)).toBeNull();
  });
});
