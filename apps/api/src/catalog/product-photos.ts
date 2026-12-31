import * as path from 'node:path';
import { sniffChatFile } from '../messaging/chat-files';

/**
 * OR-B4-046 rule 12 — photos of a product for the store. Pure rules: how many, how heavy, which
 * formats (read from the first bytes, never from what the browser says), and where the files live.
 */

/** Photos per product. */
export const MAX_PHOTOS = 5;
/** Per photo. The panel shrinks a photo in the browser before sending it, so this is generous. */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export type PhotoKind = { mimeType: string; ext: string };

/** A JPG, PNG or WebP photo; anything else (a PDF included) is refused. */
export function sniffPhoto(buffer: Buffer): PhotoKind | null {
  const kind = sniffChatFile(buffer);
  return kind?.type === 'IMAGE' ? { mimeType: kind.mimeType, ext: kind.ext } : null;
}

/**
 * Where product photos live: `CATALOG_STORAGE_DIR`, or a `catalogo` folder inside the chat files
 * volume (`MESSAGING_STORAGE_DIR`, OR-B4-037), so they need no new volume. Null when neither is
 * set: photos are off.
 */
export function photoStorageDir(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.CATALOG_STORAGE_DIR) return env.CATALOG_STORAGE_DIR;
  if (env.MESSAGING_STORAGE_DIR) return path.join(env.MESSAGING_STORAGE_DIR, 'catalogo');
  return null;
}

/** The file of a stored key, refusing any key that would step outside the folder. */
export function photoPath(dir: string, storageKey: string): string | null {
  const root = path.resolve(dir);
  const full = path.resolve(root, storageKey);
  return full.startsWith(root + path.sep) ? full : null;
}

/** New order of the photos: the ids given first, in that order, then any other one as it was. */
export function reorder(current: string[], wanted: string[]): string[] {
  const known = new Set(current);
  const first = [...new Set(wanted)].filter((id) => known.has(id));
  return [...first, ...current.filter((id) => !first.includes(id))];
}

/** SSD-CAT-FOTO-001 BR-FOTO-011: tags per photo and letters per tag. */
export const MAX_TAGS = 10;
export const TAG_MAX_LENGTH = 30;
/** BR-FOTO-013: photos changed in one go. */
export const MAX_BATCH = 100;
/** Photos per page in the Fotos screen. */
export const PHOTOS_PAGE = 48;

/** A tag as it is kept: lowercase, single spaces, no spaces at the ends. Null when it is not valid. */
export function tagOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const tag = value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-AR');
  return tag.length >= 1 && tag.length <= TAG_MAX_LENGTH ? tag : null;
}

/** The tags of a photo, without repeats, in the order given. Null when one is not valid or they are too many. */
export function tagsOf(values: unknown[]): string[] | null {
  const tags: string[] = [];
  for (const value of values) {
    const tag = tagOf(value);
    if (tag === null) return null;
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags.length <= MAX_TAGS ? tags : null;
}

/**
 * Tags after adding and taking some away (a batch): what is taken goes first, what is added goes
 * at the end; null when the photo would end with more than MAX_TAGS.
 */
export function retag(current: string[], add: string[], remove: string[]): string[] | null {
  const kept = current.filter((t) => !remove.includes(t));
  const next = [...kept, ...add.filter((t) => !kept.includes(t))];
  return next.length <= MAX_TAGS ? next : null;
}

/** The photo filter by tags: «sin-etiqueta» keeps the ones with none; several values are «any of». */
export const UNTAGGED = 'sin-etiqueta';
export function tagMatch(tags: string[], wanted: string[]): boolean {
  if (!wanted.length) return true;
  return wanted.some((w) => (w === UNTAGGED ? tags.length === 0 : tags.includes(w)));
}
