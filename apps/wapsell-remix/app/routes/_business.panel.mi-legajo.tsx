import { parseFormData } from '@remix-run/form-data-parser';
import { data } from 'react-router';
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload, settle } from '~/services/api.server';
import { formatDateTime } from '~/utils/format';
import { SectionTabs } from '~/components/panel/PageParts';
import {
  DOCUMENT_TYPES,
  IDENTITY_CONSENT,
  MAX_DOCUMENT_BYTES,
  dossierFieldsFor,
  dossierProgress,
  formatCuil,
  identityInfo,
  type DossierDocument,
} from '~/utils/team';

export const meta: MetaFunction = () => [{ title: 'Mi legajo · Wapsell' }];
export const handle = { pageHeader: true };

interface Dossier {
  dni: string | null;
  telefono: string | null;
  direccion: string | null;
  cuit: string | null;
  razonSocial: string | null;
  condicionIva: string | null;
  cuil?: string | null;
  identidadEstado?: string | null;
  identidadNombre?: string | null;
  identidadMotivo?: string | null;
  DocumentoLegajo: Array<DossierDocument & { rutaArchivo?: string }>;
}

/**
 * Mi legajo — RF-17: the staff member completes their json and uploads the required
 * documents; then the Owner approves it from Equipo. The file's server path is never sent
 * to the browser.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [user, dossier, status] = await Promise.all([
    getCurrentUser(token),
    apiRequest<Dossier>(token, '/legajo/mi-legajo'),
    settle(
      apiRequest<{
        completo: boolean;
        faltantes: string[];
        estadoLegajo?: string | null;
        rechazoMotivo?: string | null;
      }>(token, '/legajo/mi-legajo/estado'),
    ),
  ]);
  const { DocumentoLegajo, ...json } = dossier;
  return data({
    rol: (user?.rol as string) ?? '',
    // OR-B4-060: the API's current state wins over the session (a rejection shows right away).
    estadoLegajo: status?.estadoLegajo ?? (user?.estadoLegajo as string | null) ?? null,
    rechazoMotivo: status?.rechazoMotivo ?? null,
    json,
    documents: DocumentoLegajo.map(({ id, tipo, nombreArchivo, vencimiento, createdAt }) => ({
      id,
      tipo,
      nombreArchivo,
      vencimiento,
      createdAt,
    })),
    missing: status?.faltantes ?? [],
  });
}

type ActionData = { ok: boolean; intent: string; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await parseFormData(request, { maxFileSize: MAX_DOCUMENT_BYTES, maxFiles: 1, maxTotalSize: MAX_DOCUMENT_BYTES + 1024 * 1024 }).catch(() => null);
  if (!form)
    return data<ActionData>(
      { ok: false, intent: 'upload', message: 'El archivo supera los 10 MB.' },
      { status: 413 },
    );
  const intent = String(form.get('intent'));
  try {
    if (intent === 'save') {
      const user = await getCurrentUser(token);
      const body: Record<string, string> = {};
      for (const field of dossierFieldsFor(String(user?.rol ?? ''))) {
        const value = String(form.get(field.name) ?? '').trim();
        if (value) body[field.name] = value;
      }
      await apiRequest(token, '/legajo/mi-legajo', { method: 'PATCH', body: JSON.stringify(body) });
      return data<ActionData>({ ok: true, intent, message: 'Datos guardados.' });
    }
    if (intent === 'upload') {
      const file = form.get('archivo');
      const tipo = String(form.get('tipo') ?? '');
      const vencimiento = String(form.get('vencimiento') ?? '');
      if (!(file instanceof File) || file.size === 0)
        return data<ActionData>(
          { ok: false, intent, message: 'Elegí el archivo.' },
          { status: 400 },
        );
      if (!DOCUMENT_TYPES.some((d) => d.value === tipo))
        return data<ActionData>(
          { ok: false, intent, message: 'Elegí qué documento es.' },
          { status: 400 },
        );
      if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimiento)) {
        return data<ActionData>(
          { ok: false, intent, message: 'Indicá hasta cuándo vale el documento.' },
          { status: 400 },
        );
      }
      const upload = new FormData();
      upload.append('tipo', tipo);
      upload.append('vencimiento', vencimiento);
      upload.append('archivo', file, file.name);
      await apiUpload(token, '/legajo/mi-legajo/documentos', upload);
      return data<ActionData>({ ok: true, intent, message: 'Documento subido.' });
    }
    return data<ActionData>({ ok: false, intent, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError)
      return data<ActionData>(
        { ok: false, intent, message: error.message },
        { status: error.status },
      );
    throw error;
  }
}

/** What Mi legajo says next to the identity check (OR-B4-059). */
function identityDetail(
  json: Pick<Dossier, 'identidadEstado' | 'identidadNombre' | 'identidadMotivo' | 'cuil'>,
) {
  if (json.identidadEstado === 'VERIFICADA') {
    return `${json.identidadNombre ?? ''} · CUIL ${formatCuil(json.cuil ?? null) ?? ''}`;
  }
  if (json.identidadEstado === 'PENDIENTE')
    return 'Lo estamos consultando con ARCA; tarda unos minutos.';
  return json.identidadMotivo ?? '';
}

export default function MyDossier() {
  const { rol, estadoLegajo, rechazoMotivo, json, documents, missing } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const fields = dossierFieldsFor(rol);
  const progress = dossierProgress(estadoLegajo, missing, rechazoMotivo);
  const needsDocuments = rol !== 'OWNER';
  const identity = needsDocuments ? identityInfo(json.identidadEstado) : null;

  return (
    <div className="ws-page">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">TUS DATOS</p>
          <h1 className="ws-page__title">Mi legajo</h1>
          <p className="ws-page__lead">
            Lo que el negocio necesita de vos para que puedas operar. Solo lo ve el Owner.
          </p>
        </div>
        <span className={`ws-chip ws-chip--${progress.tone}`}>{progress.label}</span>
      </div>
      <SectionTabs />

      {result && (
        <p className={result.ok ? 'ws-notice' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}
      {progress.hint && (
        <p className={missing.length || estadoLegajo === 'RECHAZADO' ? 'ws-alert' : 'ws-notice'}>
          {progress.hint}
        </p>
      )}

      <section className="ws-card" aria-labelledby="json-title">
        <h2 id="json-title" className="ws-card__title">
          Datos
        </h2>
        <Form method="post" encType="multipart/form-data" className="ws-pos__checkout">
          <input type="hidden" name="intent" value="save" />
          {fields.map((field) => (
            <label key={field.name} className="ws-field">
              <span className="ws-field__label">{field.label}</span>
              <span className="ws-field__control">
                <input
                  name={field.name}
                  defaultValue={String(json[field.name as keyof typeof json] ?? '')}
                  inputMode={field.inputMode}
                  autoComplete={field.autoComplete}
                />
              </span>
              {field.name === 'dni' && needsDocuments && (
                <small className="ws-meta">{IDENTITY_CONSENT}</small>
              )}
            </label>
          ))}
          {identity && (
            <output className="ws-meta">
              <span className={`ws-chip ws-chip--${identity.tone}`}>{identity.label}</span>{' '}
              {identityDetail(json)}
            </output>
          )}
          <button
            className="ws-button ws-button--primary ws-button--auto"
            type="submit"
            disabled={busy}
          >
            Guardar datos
          </button>
        </Form>
      </section>

      {needsDocuments && (
        <section className="ws-card" aria-labelledby="docs-title">
          <h2 id="docs-title" className="ws-card__title">
            Documentos
          </h2>
          {documents.length > 0 && (
            <ul className="ws-payments">
              {documents.map((doc) => (
                <li key={doc.id}>
                  <span>
                    <b>{DOCUMENT_TYPES.find((d) => d.value === doc.tipo)?.label ?? doc.tipo}</b>
                    <small>
                      {doc.nombreArchivo} · vence{' '}
                      {new Date(doc.vencimiento).toLocaleDateString('es-AR', { timeZone: 'UTC' })} ·
                      subido {formatDateTime(doc.createdAt)}
                    </small>
                  </span>
                  <span className="ws-chip ws-chip--success">Subido</span>
                </li>
              ))}
            </ul>
          )}
          <Form method="post" encType="multipart/form-data" className="ws-pos__checkout">
            <input type="hidden" name="intent" value="upload" />
            <label className="ws-field">
              <span className="ws-field__label">Documento</span>
              <span className="ws-field__control">
                <select
                  name="tipo"
                  defaultValue={
                    DOCUMENT_TYPES.find((d) => !documents.some((x) => x.tipo === d.value))?.value ??
                    DOCUMENT_TYPES[0].value
                  }
                >
                  {DOCUMENT_TYPES.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Vale hasta</span>
              <span className="ws-field__control">
                <input name="vencimiento" type="date" required />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Archivo (PDF, JPG o PNG, hasta 10 MB)</span>
              <span className="ws-field__control">
                <input
                  name="archivo"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  required
                />
              </span>
            </label>
            <button
              className="ws-button ws-button--outline ws-button--auto"
              type="submit"
              disabled={busy}
            >
              Subir documento
            </button>
          </Form>
        </section>
      )}
    </div>
  );
}
