import { parseFormData } from '@remix-run/form-data-parser';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import {
  OUTGOING_FILE_MAX_BYTES,
  OUTGOING_FILES_MAX,
  OUTGOING_TOTAL_MAX_BYTES,
  type SendMode,
} from '~/utils/platform-mail';

/**
 * SSD-MAIL-001 v0.6 — the mail forms carry files, so they come as multipart. Past the limits the
 * parser stops reading: null, and the page says why.
 */
export function readMailForm(request: Request): Promise<FormData | null> {
  return parseFormData(request, {
    maxFiles: OUTGOING_FILES_MAX,
    maxFileSize: OUTGOING_FILE_MAX_BYTES,
    maxTotalSize: OUTGOING_TOTAL_MAX_BYTES + 1024 * 1024,
  }).catch(() => null);
}

export const TOO_BIG =
  'Los archivos son demasiado grandes: hasta 10 MB cada uno y 20 MB entre todos.';

export type SavedMail = { id: string; programadoPara: string | null };

/** The mail was kept as a draft, but its files or its sending failed. */
export class KeptDraftError extends Error {
  constructor(
    readonly draftId: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Keeps, sends or schedules a mail. Without file changes it is one call. With them: first the
 * mail is kept as a draft, then files are taken out and added, and then it goes (or stays).
 */
export async function saveMail(
  token: string,
  target: { draftId: string | null; createPath: string },
  body: Record<string, unknown>,
  choice: { modo: SendMode; enviarEn?: string },
  files: { add: File[]; remove: string[] },
): Promise<SavedMail> {
  const contentPath = target.draftId
    ? `/platform-admin/correo/borradores/${encodeURIComponent(target.draftId)}`
    : target.createPath;
  const method = target.draftId ? 'PUT' : 'POST';
  if (files.add.length === 0 && files.remove.length === 0) {
    return apiRequest<SavedMail>(token, contentPath, {
      method,
      body: JSON.stringify({ ...body, ...choice }),
    });
  }
  const kept = await apiRequest<SavedMail>(token, contentPath, {
    method,
    body: JSON.stringify({ ...body, modo: 'borrador' }),
  });
  const draft = `/platform-admin/correo/borradores/${encodeURIComponent(kept.id)}`;
  try {
    for (const id of files.remove) {
      // Already out (a try before this one took it out): nothing to do.
      await apiRequest(token, `${draft}/adjuntos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }).catch((error: unknown) => {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      });
    }
    if (files.add.length) {
      const upload = new FormData();
      for (const file of files.add) upload.append('adjuntos', file, file.name);
      await apiUpload(token, `${draft}/adjuntos`, upload);
    }
    if (choice.modo === 'borrador') return kept;
    return await apiRequest<SavedMail>(token, `${draft}/enviar`, {
      method: 'POST',
      body: JSON.stringify(choice),
    });
  } catch (error) {
    if (error instanceof ApiError) throw new KeptDraftError(kept.id, error.status, error.message);
    throw error;
  }
}
