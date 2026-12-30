/**
 * OR-B4-065 — the copy kept with each report: what the person was looking at, so an edit made
 * afterwards does not hide it. Files are not copied: the copy names them, and Wapsell can open one
 * while the store or the person keeps it.
 */
type StoredFile = { storageKey: string; mimeType: string };

export type StoreCopy = {
  nombre: string;
  descripcion: string | null;
  /** Its own logo, when it uploaded one. */
  logo: StoredFile | null;
};

export type ProductCopy = {
  nombre: string;
  marca: string | null;
  descripcion: string | null;
  precio: string;
  fotos: Array<StoredFile & { id: string }>;
};

export type CreatorCopy = {
  alias: string;
  nombre: string;
  bio: string;
  titular: string | null;
  presentacion: string | null;
  redes: Array<{ red: string; url: string }>;
  servicios: Array<{ titulo: string; descripcion: string }>;
  trabajos: Array<{ titulo: string; url: string | null }>;
};

export type ChatCopy = {
  mensajes: Array<{
    /**
     * PERSONA: the customer or the creator whose chat it is, who reports it (CHAT) or whom the team
     * reports (PERSONA). TIENDA: the store's team. AVISO: the system. OTRA: someone else.
     */
    de: 'PERSONA' | 'TIENDA' | 'AVISO' | 'OTRA';
    texto: string | null;
    fecha: string;
    archivos: Array<{ id: string; nombre: string; mimeType: string }>;
  }>;
};

/** OR-B4-077: a customer's comment, as it was in «Opiniones». */
export type OpinionCopy = { estrellas: number; comentario: string };

/** What is left of what a person wrote, or of their profile, once they deleted their account. */
export type GoneCopy = { borrado: true };

export type ReportCopy = StoreCopy | ProductCopy | CreatorCopy | ChatCopy | OpinionCopy | GoneCopy;

const isChat = (copy: object): copy is ChatCopy => 'mensajes' in copy;
const isProduct = (copy: object): copy is ProductCopy => 'fotos' in copy;
const isStore = (copy: object): copy is StoreCopy => 'logo' in copy;

/** What the console shows of a copy: where a file is stored never leaves. */
export function shownCopy(copy: ReportCopy) {
  if (isProduct(copy)) return { ...copy, fotos: copy.fotos.map((f) => f.id) };
  if (isStore(copy)) return { ...copy, logo: copy.logo ? 'logo' : null };
  return copy;
}

/**
 * The file of a copy an address asks for: the store's logo, a photo of the product or a file of
 * the chat. Null when that report does not have it.
 */
export function fileOf(copy: ReportCopy, id: string) {
  if (isStore(copy))
    return id === 'logo' && copy.logo ? { en: 'FOTOS' as const, ...copy.logo } : null;
  if (isProduct(copy)) {
    const photo = copy.fotos.find((f) => f.id === id);
    return photo
      ? { en: 'FOTOS' as const, storageKey: photo.storageKey, mimeType: photo.mimeType }
      : null;
  }
  if (isChat(copy) && copy.mensajes.some((m) => m.archivos.some((a) => a.id === id)))
    return { en: 'CHAT' as const, attachmentId: id };
  return null;
}

/** A chat's copy without what the person who reported wrote and sent: they deleted their account. */
export function withoutTheirWords(copy: ReportCopy): ReportCopy {
  if (!isChat(copy)) return copy;
  return {
    mensajes: copy.mensajes.map((m) =>
      m.de === 'PERSONA' ? { ...m, texto: null, archivos: [] } : m,
    ),
  };
}
