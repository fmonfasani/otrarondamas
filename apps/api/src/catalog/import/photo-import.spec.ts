import { zipSync } from 'fflate';
import {
  type FileCheck,
  type PhotoRequest,
  PhotoZipError,
  finalOrder,
  photoNameParts,
  planPhotos,
  readPhotoZip,
} from './photo-import';

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function request(overrides: Partial<PhotoRequest>): PhotoRequest {
  return {
    fila: 2,
    codigo: 'A-1',
    orden: '',
    archivo: '',
    url: '',
    alt: '',
    principal: '',
    accion: '',
    ...overrides,
  };
}

const okFile: FileCheck = { ok: true, mimeType: 'image/jpeg', ext: 'jpg', size: 7 };

function plan(
  requests: PhotoRequest[],
  options: {
    zipNames?: string[];
    photos?: Record<string, number>;
    files?: Record<string, FileCheck>;
  } = {},
) {
  let n = 0;
  return planPhotos({
    requests,
    zipNames: options.zipNames ?? [],
    product: (codigo) => {
      const photos = (options.photos ?? { 'a-1': 0 })[codigo.toLowerCase()];
      return photos === undefined ? null : { photos };
    },
    file: (archivo) => (options.files ?? {})[archivo.toLowerCase()] ?? null,
    newKey: (ext) => `key-${++n}.${ext}`,
  });
}

describe('photo import rules (bulk load, stage 2)', () => {
  it('reads a ZIP by bare names, skipping folders, hidden files and macOS leftovers', () => {
    const zip = zipSync({
      'fotos/A-1__01.jpg': JPG,
      '../../evil/A-1__02.JPG': JPG,
      '__MACOSX/fotos/._A-1__01.jpg': JPG,
      'fotos/.DS_Store': JPG,
      'otra/A-1__01.jpg': JPG,
    });
    const { files, duplicated } = readPhotoZip(zip);
    expect([...files.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
      'a-1__01.jpg',
      'a-1__02.jpg',
    ]);
    expect(duplicated).toEqual(['A-1__01.jpg']);
  });

  it('refuses a ZIP that is not one, has too many files or unzips too big', () => {
    expect(() => readPhotoZip(new Uint8Array([1, 2, 3]))).toThrow(PhotoZipError);
    const zip = zipSync({ 'a.jpg': JPG, 'b.jpg': JPG, 'c.jpg': JPG });
    expect(() => readPhotoZip(zip, { files: 2, unzipped: 1000 })).toThrow(/más de 2 archivos/);
    expect(() => readPhotoZip(zip, { files: 10, unzipped: 10 })).toThrow(/demasiado grande/);
  });

  it('reads the naming convention CODE__NN.ext', () => {
    expect(photoNameParts('BSA-0001__02.jpeg')).toEqual({ codigo: 'BSA-0001', orden: 2 });
    expect(photoNameParts('foto.jpg')).toBeNull();
    expect(photoNameParts('A__1.gif')).toBeNull();
  });

  it('plans the sheet rows and the convention files, main photo first', () => {
    const result = plan(
      [
        request({ fila: 2, archivo: 'frente.jpg', orden: '2' }),
        request({ fila: 3, archivo: 'dorso.jpg', orden: '1', principal: 'Sí', alt: 'Dorso' }),
      ],
      {
        zipNames: ['frente.jpg', 'dorso.jpg', 'a-1__03.jpg', 'suelta.png'],
        files: { 'frente.jpg': okFile, 'dorso.jpg': okFile, 'a-1__03.jpg': okFile },
      },
    );
    expect(result.sinUsar).toEqual(['suelta.png']);
    expect(result.groups).toHaveLength(1);
    const [group] = result.groups;
    expect(group.estado).toBe('VALIDO');
    expect(group.accion).toBe('AGREGAR');
    expect(group.fotos.map((f) => [f.archivo, f.principal, f.alt])).toEqual([
      ['dorso.jpg', true, 'Dorso'],
      ['frente.jpg', false, null],
      ['a-1__03.jpg', false, null],
    ]);
  });

  it('stops a product whole when one of its photos is wrong, never the others', () => {
    const result = plan(
      [
        request({ fila: 2, archivo: 'bien.jpg' }),
        request({ fila: 3, archivo: 'falta.jpg' }),
        request({ fila: 4, codigo: 'B-2', archivo: 'otra.jpg' }),
      ],
      {
        photos: { 'a-1': 0, 'b-2': 0 },
        files: { 'bien.jpg': okFile, 'otra.jpg': okFile },
      },
    );
    const [a, b] = result.groups;
    expect(a.estado).toBe('ERROR');
    expect(a.fotos).toEqual([]);
    expect(a.errores[0].motivo).toContain('Fila 3: «falta.jpg» no está en el ZIP');
    expect(b.estado).toBe('VALIDO');
  });

  it('refuses unknown products, mixed actions, two main photos, links and the 6th photo', () => {
    const files = { 'x.jpg': okFile, 'y.jpg': okFile };
    const motives = (requests: PhotoRequest[], photos?: Record<string, number>) =>
      plan(requests, { files, photos })
        .groups[0].errores.map((e) => e.motivo)
        .join(' | ');

    expect(motives([request({ codigo: 'NO', archivo: 'x.jpg' })])).toContain('No hay un producto');
    expect(
      motives([
        request({ archivo: 'x.jpg', accion: 'AGREGAR' }),
        request({ archivo: 'y.jpg', accion: 'REEMPLAZAR' }),
      ]),
    ).toContain('acciones distintas');
    expect(
      motives([
        request({ archivo: 'x.jpg', principal: 'si' }),
        request({ archivo: 'y.jpg', principal: 'si' }),
      ]),
    ).toContain('más de una foto principal');
    expect(motives([request({ url: 'https://x.test/a.jpg' })])).toContain('No pudimos descargar');
    expect(
      motives([request({ archivo: 'x.jpg' }), request({ archivo: 'y.jpg' })], { 'a-1': 4 }),
    ).toContain('quedaría con 6 fotos');
    // REEMPLAZAR does not count the photos it removes.
    expect(
      plan([request({ archivo: 'x.jpg', accion: 'REEMPLAZAR' })], { files, photos: { 'a-1': 5 } })
        .groups[0].estado,
    ).toBe('VALIDO');
    // CONSERVAR touches nothing, even with no file.
    const keep = plan([request({ accion: 'conservar' })]).groups[0];
    expect([keep.estado, keep.accion, keep.fotos]).toEqual(['VALIDO', 'CONSERVAR', []]);
  });

  it('takes photos from links, keeps the link as origin, and prefers the ZIP when both are given', () => {
    let n = 0;
    const result = planPhotos({
      requests: [
        request({ fila: 2, url: 'https://cdn.test/img/frente%20A.jpg' }),
        request({ fila: 3, archivo: 'x.jpg', url: 'https://cdn.test/x.jpg' }),
        request({ fila: 4, url: 'https://cdn.test/pagina.html' }),
      ],
      zipNames: [],
      product: () => ({ photos: 0 }),
      file: (archivo) => (archivo === 'x.jpg' ? okFile : null),
      link: (url) =>
        url.endsWith('.html')
          ? { ok: false, motivo: 'no lleva a una foto JPG, PNG o WebP.' }
          : okFile,
      newKey: (ext) => `k${++n}.${ext}`,
    });
    const [group] = result.groups;
    expect(group.errores.map((e) => e.motivo)).toEqual([
      'Fila 4: El link no lleva a una foto JPG, PNG o WebP.',
    ]);
    const ok = planPhotos({
      requests: [
        request({ fila: 2, url: 'https://cdn.test/img/frente%20A.jpg' }),
        request({ fila: 3, archivo: 'x.jpg', url: 'https://cdn.test/x.jpg' }),
      ],
      zipNames: [],
      product: () => ({ photos: 0 }),
      file: (archivo) => (archivo === 'x.jpg' ? okFile : null),
      link: () => okFile,
      newKey: (ext) => `k${++n}.${ext}`,
    }).groups[0];
    expect(ok.fotos.map((f) => [f.archivo, f.url])).toEqual([
      ['frente A.jpg', 'https://cdn.test/img/frente%20A.jpg'],
      ['x.jpg', 'https://cdn.test/x.jpg'],
    ]);
  });

  it('puts a new main photo before the kept ones', () => {
    expect(finalOrder(['k1', 'k2'], ['n1', 'n2'], true)).toEqual(['n1', 'k1', 'k2', 'n2']);
    expect(finalOrder(['k1'], ['n1'], false)).toEqual(['k1', 'n1']);
  });
});
