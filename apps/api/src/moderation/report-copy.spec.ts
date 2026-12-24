import { fileOf, shownCopy, withoutTheirWords, type ReportCopy } from './report-copy';

const store: ReportCopy = {
  nombre: 'Kiosco Sol',
  descripcion: 'Todo original',
  logo: { storageKey: 'e1/logo.webp', mimeType: 'image/webp' },
};
const product: ReportCopy = {
  nombre: 'Zapatillas',
  marca: null,
  descripcion: null,
  precio: '1000.00',
  fotos: [{ id: 'f1', storageKey: 'e1/f1.webp', mimeType: 'image/webp' }],
};
const chat: ReportCopy = {
  mensajes: [
    {
      de: 'PERSONA',
      texto: 'Hola, vivo en Lavalle 100',
      fecha: '2026-12-23T10:00:00.000Z',
      archivos: [{ id: 'mia', nombre: 'dni.jpg', mimeType: 'image/jpeg' }],
    },
    {
      de: 'TIENDA',
      texto: 'Un insulto',
      fecha: '2026-12-23T10:01:00.000Z',
      archivos: [{ id: 'suya', nombre: 'foto.jpg', mimeType: 'image/jpeg' }],
    },
  ],
};
const gone: ReportCopy = { borrado: true };

describe('the copy kept with a report (OR-B4-065)', () => {
  it('is shown without where its files are stored', () => {
    expect(shownCopy(store)).toEqual({ ...store, logo: 'logo' });
    expect(shownCopy(product)).toEqual({ ...product, fotos: ['f1'] });
    expect(JSON.stringify([store, product, chat, gone].map(shownCopy))).not.toContain('storageKey');
  });

  it('opens only the files it names', () => {
    expect(fileOf(store, 'logo')).toEqual({
      en: 'FOTOS',
      storageKey: 'e1/logo.webp',
      mimeType: 'image/webp',
    });
    expect(fileOf({ ...store, logo: null } as ReportCopy, 'logo')).toBeNull();
    expect(fileOf(product, 'f1')).toMatchObject({ en: 'FOTOS', storageKey: 'e1/f1.webp' });
    expect(fileOf(product, 'otra')).toBeNull();
    expect(fileOf(chat, 'suya')).toEqual({ en: 'CHAT', attachmentId: 'suya' });
    expect(fileOf(chat, 'ajena')).toBeNull();
    expect(fileOf(gone, 'logo')).toBeNull();
  });

  it('loses what the person wrote and sent when they delete their account', () => {
    const left = withoutTheirWords(chat);
    expect(JSON.stringify(left)).not.toContain('Lavalle');
    expect(fileOf(left, 'mia')).toBeNull();
    // What the store wrote is the report: it stays.
    expect(JSON.stringify(left)).toContain('Un insulto');
    expect(withoutTheirWords(product)).toEqual(product);
  });
});
