import { unzipSync } from 'fflate';
import { MAX_PHOTOS, PHOTO_MAX_BYTES } from '../product-photos';
import { type RowIssue, normalizeName, yesNo } from './product-import';

/**
 * Bulk load of goods, stage 2 (Owner, 2026-12-10): photos from a ZIP, described by the FOTOS sheet
 * or named `CODIGO__01.jpg`. Pure rules: reading the ZIP safely, reading the sheet, and deciding
 * what each product's photos will be. The files themselves are checked by their content (JPG, PNG
 * or WebP, as a photo uploaded one by one) and stored as any other product photo.
 */

/** The ZIP as uploaded. */
export const PHOTO_ZIP_MAX_BYTES = 50 * 1024 * 1024;
/** Photos in one ZIP: a whole catalog's worth, five per product would need far fewer files. */
export const MAX_ZIP_FILES = 2_000;
/** Everything unzipped together: a guard against ZIP bombs. */
export const ZIP_MAX_UNZIPPED_BYTES = 300 * 1024 * 1024;

export const PHOTO_COLUMNS = [
  'codigo_interno',
  'orden_imagen',
  'nombre_archivo',
  'url_origen',
  'texto_alternativo',
  'es_principal',
  'accion',
] as const;
export type PhotoColumn = (typeof PHOTO_COLUMNS)[number];

export type PhotoAction = 'CONSERVAR' | 'AGREGAR' | 'REEMPLAZAR';
const PHOTO_ACTIONS: readonly PhotoAction[] = ['CONSERVAR', 'AGREGAR', 'REEMPLAZAR'];

export const ALT_MAX = 200;

export class PhotoZipError extends Error {}

/** A file of the ZIP, by its name without folders. Too big ones are kept with no content. */
export type ZipPhoto = { name: string; data: Uint8Array | null; size: number };

/**
 * The files of a ZIP by their name without folders, lower case. Folders, hidden files and macOS
 * leftovers are skipped. Names are only used to match the sheet: a file is never written where the
 * ZIP says, so a name like `../../x.jpg` cannot reach anywhere (it just becomes `x.jpg`).
 */
export function readPhotoZip(
  buffer: Uint8Array,
  limits = { files: MAX_ZIP_FILES, unzipped: ZIP_MAX_UNZIPPED_BYTES },
): { files: Map<string, ZipPhoto>; duplicated: string[] } {
  const files = new Map<string, ZipPhoto>();
  const duplicated = new Set<string>();
  let count = 0;
  let budget = limits.unzipped;
  const tooBig: ZipPhoto[] = [];
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(buffer, {
      filter: (file) => {
        const name = baseName(file.name);
        if (!name || file.name.endsWith('/') || name.startsWith('.')) return false;
        if (file.name.split(/[\\/]/).includes('__MACOSX')) return false;
        count += 1;
        if (count > limits.files) {
          throw new PhotoZipError(`El ZIP tiene más de ${limits.files} archivos.`);
        }
        if (file.originalSize > PHOTO_MAX_BYTES) {
          tooBig.push({ name, data: null, size: file.originalSize });
          return false;
        }
        budget -= file.originalSize;
        if (budget < 0)
          throw new PhotoZipError('El ZIP es demasiado grande una vez descomprimido.');
        return true;
      },
    });
  } catch (error) {
    if (error instanceof PhotoZipError) throw error;
    throw new PhotoZipError('El archivo de fotos no es un ZIP válido.');
  }
  const add = (photo: ZipPhoto) => {
    const key = photo.name.toLowerCase();
    if (files.has(key)) duplicated.add(photo.name);
    else files.set(key, photo);
  };
  for (const [path, data] of Object.entries(parts)) {
    add({ name: baseName(path), data, size: data.length });
  }
  tooBig.forEach(add);
  return { files, duplicated: [...duplicated] };
}

function baseName(path: string): string {
  return (path.split(/[\\/]/).pop() ?? '').trim();
}

/** `BSA-0001__02.jpg` → code BSA-0001, position 2. Null for any other name. */
export function photoNameParts(name: string): { codigo: string; orden: number } | null {
  const match = /^(.+)__(\d{1,2})\.(?:jpe?g|png|webp)$/i.exec(name);
  return match ? { codigo: match[1], orden: Number(match[2]) } : null;
}

/** A header as typed («Nombre archivo», «nombre_archivo») to its column of the FOTOS sheet. */
export function photoColumnOf(header: string): PhotoColumn | null {
  const key = normalizeName(header).replace(/[\s-]+/g, '_');
  return (PHOTO_COLUMNS as readonly string[]).includes(key) ? (key as PhotoColumn) : null;
}

/** One photo asked for: a row of the FOTOS sheet, or a ZIP file named by the convention. */
export type PhotoRequest = {
  /** Sheet row, or null when it came only from the file name. */
  fila: number | null;
  codigo: string;
  /** As typed: empty means «after the others». */
  orden: string;
  archivo: string;
  url: string;
  alt: string;
  principal: string;
  accion: string;
};

/** What a file of the ZIP turned out to be: a photo, or why not. */
export type FileCheck =
  { ok: true; mimeType: string; ext: string; size: number } | { ok: false; motivo: string };

/** A photo that will be added, as analysed. `key` is its stored file name (`<uuid>.<ext>`). */
export type PlannedPhoto = {
  archivo: string;
  orden: number;
  principal: boolean;
  alt: string | null;
  key: string;
  mimeType: string;
  sizeBytes: number;
  /** The link it came from (stage 3), or null for a ZIP file alone. */
  url: string | null;
};

export type PhotoGroup = {
  codigo: string;
  accion: PhotoAction;
  filas: number[];
  estado: 'VALIDO' | 'ERROR';
  errores: RowIssue[];
  fotos: PlannedPhoto[];
};

export type PhotoPlanInput = {
  requests: PhotoRequest[];
  /** The ZIP's file names: the ones no row names are used when named by the convention. */
  zipNames: string[];
  /** The product of a code: null when it neither exists nor is created by this import. */
  product: (codigo: string) => { photos: number } | null;
  /** Checks a ZIP file by name; null when the ZIP has no such file. */
  file: (archivo: string) => FileCheck | null;
  /** What a link gave (downloaded beforehand); null when it was not downloaded. */
  link?: (url: string) => FileCheck | null;
  /** A new stored name for a photo with this extension. */
  newKey: (ext: string) => string;
};

/**
 * The photos of each product. A product's photos go all together or not at all: one wrong row
 * stops that product's photos (never the rest of the import).
 */
export function planPhotos(input: PhotoPlanInput): {
  groups: PhotoGroup[];
  sinUsar: string[];
} {
  const used = new Set(input.requests.map((r) => r.archivo.toLowerCase()).filter(Boolean));
  const requests = [...input.requests];
  const sinUsar: string[] = [];
  for (const name of input.zipNames) {
    if (used.has(name.toLowerCase())) continue;
    const parts = photoNameParts(name);
    if (!parts) {
      sinUsar.push(name);
      continue;
    }
    requests.push({
      fila: null,
      codigo: parts.codigo,
      orden: String(parts.orden),
      archivo: name,
      url: '',
      alt: '',
      principal: '',
      accion: '',
    });
  }

  const byCode = new Map<string, PhotoRequest[]>();
  for (const request of requests) {
    const key = request.codigo.trim().toLowerCase();
    byCode.set(key, [...(byCode.get(key) ?? []), request]);
  }
  const groups = [...byCode.values()].map((group) => planGroup(group, input));
  groups.sort((a, b) => firstRow(a) - firstRow(b) || a.codigo.localeCompare(b.codigo));
  return { groups, sinUsar };
}

function firstRow(group: PhotoGroup): number {
  return group.filas[0] ?? Number.MAX_SAFE_INTEGER;
}

function planGroup(requests: PhotoRequest[], input: PhotoPlanInput): PhotoGroup {
  const codigo = requests[0].codigo.trim();
  const filas = requests.map((r) => r.fila).filter((f): f is number => f !== null);
  filas.sort((a, b) => a - b);
  const errores: RowIssue[] = [];
  const issue = (fila: number | null, campo: string, motivo: string, sugerencia: string) =>
    errores.push({ campo, motivo: fila ? `Fila ${fila}: ${motivo}` : motivo, sugerencia });

  const actions = new Set(requests.map((r) => r.accion.trim().toUpperCase() || 'AGREGAR'));
  const unknown = [...actions].find((a) => !PHOTO_ACTIONS.includes(a as PhotoAction));
  let accion: PhotoAction = 'AGREGAR';
  if (unknown) {
    issue(
      null,
      'accion',
      `«${unknown}» no es una acción de fotos.`,
      'Usá CONSERVAR, AGREGAR o REEMPLAZAR.',
    );
  } else if (actions.size > 1) {
    issue(
      null,
      'accion',
      'Las fotos de este producto tienen acciones distintas.',
      'Usá la misma acción en todas sus filas.',
    );
  } else {
    accion = [...actions][0] as PhotoAction;
  }
  const result = (fotos: PlannedPhoto[]): PhotoGroup => ({
    codigo,
    accion,
    filas,
    estado: errores.length ? 'ERROR' : 'VALIDO',
    errores,
    fotos: errores.length ? [] : fotos,
  });

  if (!codigo) {
    issue(
      requests[0].fila,
      'codigo_interno',
      'Falta el código del producto.',
      'Completá codigo_interno.',
    );
    return result([]);
  }
  const product = input.product(codigo);
  if (!product) {
    issue(
      null,
      'codigo_interno',
      'No hay un producto con ese código, ni en el catálogo ni para crear en la hoja PRODUCTOS.',
      'Revisá el código o agregá el producto en la hoja PRODUCTOS.',
    );
  }
  // CONSERVAR keeps the product's photos as they are: nothing to read or add.
  if (accion === 'CONSERVAR') return result([]);

  const fotos: PlannedPhoto[] = [];
  const seen = new Set<string>();
  for (const [index, request] of requests.entries()) {
    const url = request.url.trim();
    // A ZIP file wins over a link (mixed loads); the link is then kept only as the origin.
    const archivo = request.archivo.trim() || (url ? linkName(url) : '');
    if (!archivo) {
      issue(
        request.fila,
        'nombre_archivo',
        'Falta la foto.',
        'Escribí el nombre del archivo del ZIP o un link https.',
      );
      continue;
    }
    const identity = (request.archivo.trim() || url).toLowerCase();
    if (seen.has(identity)) {
      issue(
        request.fila,
        'nombre_archivo',
        `«${archivo}» aparece dos veces para este producto.`,
        'Dejá una sola fila por foto.',
      );
      continue;
    }
    seen.add(identity);
    const alt = request.alt.trim();
    if (alt.length > ALT_MAX) {
      issue(
        request.fila,
        'texto_alternativo',
        `El texto alternativo pasa de ${ALT_MAX} letras.`,
        'Acortalo.',
      );
    }
    const principal = request.principal.trim() ? yesNo(request.principal) : false;
    if (principal === null) {
      issue(
        request.fila,
        'es_principal',
        `«${request.principal}» no es Sí ni No.`,
        'Escribí Sí o No.',
      );
    }
    const orden = request.orden.trim() ? Number(request.orden.trim()) : 100 + index;
    if (!Number.isInteger(orden) || orden < 1) {
      issue(
        request.fila,
        'orden_imagen',
        `«${request.orden}» no es un número de orden.`,
        'Escribí 1, 2, 3…',
      );
    }
    const fromZip = Boolean(request.archivo.trim());
    const check = fromZip ? input.file(archivo) : (input.link?.(url) ?? null);
    if (!check) {
      if (fromZip) {
        issue(
          request.fila,
          'nombre_archivo',
          `«${archivo}» no está en el ZIP.`,
          'Revisá el nombre (con su extensión) o agregá la foto al ZIP.',
        );
      } else {
        issue(
          request.fila,
          'url_origen',
          'No pudimos descargar la foto del link.',
          'Probá de nuevo o subila en el ZIP.',
        );
      }
      continue;
    }
    if ('motivo' in check) {
      if (fromZip) {
        issue(
          request.fila,
          'nombre_archivo',
          `«${archivo}»: ${check.motivo}`,
          'Usá fotos JPG, PNG o WebP de hasta 5 MB.',
        );
      } else {
        issue(
          request.fila,
          'url_origen',
          `El link ${check.motivo}`,
          'Usá un link https directo a una foto JPG, PNG o WebP de hasta 5 MB, o subila en el ZIP.',
        );
      }
      continue;
    }
    fotos.push({
      archivo,
      orden,
      principal: principal === true,
      alt: alt || null,
      key: input.newKey(check.ext),
      mimeType: check.mimeType,
      sizeBytes: check.size,
      url: url || null,
    });
  }

  if (fotos.filter((f) => f.principal).length > 1) {
    issue(null, 'es_principal', 'Hay más de una foto principal.', 'Marcá Sí en una sola.');
  }
  if (accion === 'REEMPLAZAR' && requests.every((r) => !r.archivo.trim() && !r.url.trim())) {
    issue(
      null,
      'accion',
      'REEMPLAZAR necesita al menos una foto nueva.',
      'Agregá las fotos que van a quedar, o usá CONSERVAR.',
    );
  }
  const kept = accion === 'AGREGAR' ? (product?.photos ?? 0) : 0;
  if (kept + fotos.length > MAX_PHOTOS) {
    issue(
      null,
      'nombre_archivo',
      `El producto quedaría con ${kept + fotos.length} fotos y el máximo es ${MAX_PHOTOS}.`,
      kept ? 'Usá REEMPLAZAR o mandá menos fotos.' : 'Mandá menos fotos.',
    );
  }
  return result(sortPhotos(fotos));
}

/** A name to show for a photo that came from a link: the last part of its path. */
export function linkName(url: string): string {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop();
    return decodeURIComponent(last ?? '').slice(0, 120) || url.slice(0, 120);
  } catch {
    return url.slice(0, 120);
  }
}

/** The main photo first, then by the order asked, then by name. */
export function sortPhotos(fotos: PlannedPhoto[]): PlannedPhoto[] {
  return [...fotos].sort(
    (a, b) =>
      Number(b.principal) - Number(a.principal) ||
      a.orden - b.orden ||
      a.archivo.localeCompare(b.archivo),
  );
}

/** Where the photos of a product end up: new main photo first, then the kept ones, then the rest. */
export function finalOrder<T>(kept: T[], added: T[], mainIsNew: boolean): T[] {
  if (!mainIsNew || added.length === 0) return [...kept, ...added];
  return [added[0], ...kept, ...added.slice(1)];
}

export function photoSummary(groups: PhotoGroup[]) {
  const valid = groups.filter((g) => g.estado === 'VALIDO');
  return {
    productos: groups.length,
    conError: groups.length - valid.length,
    fotos: valid.reduce((total, g) => total + g.fotos.length, 0),
    reemplazan: valid.filter((g) => g.accion === 'REEMPLAZAR').length,
  };
}
