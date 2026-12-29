import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { Sparkles } from 'lucide-react';
import { AI_PHOTO_MAX_SIDE, type AiStatus, type DocumentReading } from '~/utils/document-loading';
import type { DocumentLoadingAnswer } from '~/routes/_business.panel.compras_.documentos_.carga';
import { shrink } from './ProductPhotos';

const ACTION = '/panel/compras/documentos/carga';
const MAX_SHEETS = 5;

/**
 * SSD-PROC-DOC-001 E2 (D-DOC-05) with SSD-CAT-ALTA-001 D-ALTA-07/08: «Leer la factura con IA» from
 * the chosen photos: header and lines; without a supplier chosen, the photo says which one it is. Shows nothing when the server has no AI; offers the Owner to turn it on, with
 * the notice of where the photos go; and says how many readings are left this month.
 */
export function DocumentAiReader({
  ai,
  supplierId,
  photos,
  onRead,
  onProblem,
}: Readonly<{
  ai: AiStatus | null;
  supplierId: string;
  photos: readonly File[];
  onRead: (reading: DocumentReading) => void;
  onProblem: (message: string) => void;
}>) {
  const reader = useFetcher<DocumentLoadingAnswer>();
  const toggler = useFetcher<DocumentLoadingAnswer>();
  const [status, setStatus] = useState(ai);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => setStatus(ai), [ai]);

  useEffect(() => {
    const answer = toggler.data;
    if (!answer) return;
    if (!answer.ok) return onProblem(answer.message);
    if (answer.intent === 'ia') setStatus(answer.ia);
  }, [toggler.data]);

  useEffect(() => {
    const answer = reader.data;
    if (!answer) return;
    if (!answer.ok) return onProblem(answer.message);
    if (answer.intent !== 'read') return;
    setStatus((s) => (s ? { ...s, usadas: s.cupo - answer.lectura.lectura.cupoRestante } : s));
    onRead(answer.lectura);
  }, [reader.data]);

  if (!status?.disponible) return null;

  if (!status.habilitada) {
    return (
      <div className="ws-doc-load__ai">
        <p className="ws-page__lead">
          Con «Sugerencias con IA» los renglones se leen de la foto. La foto se manda tal cual a{' '}
          {status.proveedor === 'anthropic' ? 'Anthropic (Claude)' : 'el proveedor de IA'} para leerla: también llega lo que tenga
          impreso, como la razón social y el CUIT de tu negocio. Si elegiste el proveedor, también van los códigos, las descripciones y el
          formato de cantidades que ese proveedor imprimió en sus facturas anteriores, para leer mejor. Wapsell no le manda ningún otro
          dato tuyo. Incluye {status.cupo}{' '}
          lecturas por mes.
        </p>
        {status.puedeCambiar ? (
          <toggler.Form method="post" action={ACTION}>
            <input type="hidden" name="intent" value="ia" />
            <input type="hidden" name="habilitada" value="true" />
            <button className="ws-button ws-button--outline ws-button--auto" disabled={toggler.state !== 'idle'}>
              <Sparkles size={16} aria-hidden="true" /> Activar Sugerencias con IA
            </button>
          </toggler.Form>
        ) : (
          <p className="ws-page__lead">El Owner del negocio puede activarlas.</p>
        )}
      </div>
    );
  }

  const left = Math.max(status.cupo - status.usadas, 0);
  const busy = preparing || reader.state !== 'idle';

  const read = async () => {
    const chosen = [...photos];
    if (chosen.length === 0) return onProblem('Elegí la foto o el PDF del documento.');
    if (chosen.length > MAX_SHEETS) return onProblem(`Van hasta ${MAX_SHEETS} hojas por documento.`);
    setPreparing(true);
    const upload = new FormData();
    upload.append('intent', 'read');
    if (supplierId) upload.append('proveedorId', supplierId);
    for (const file of chosen) {
      const sheet = file.type === 'application/pdf' ? file : await shrink(file, AI_PHOTO_MAX_SIDE);
      upload.append('archivo', sheet, file.name);
    }
    setPreparing(false);
    reader.submit(upload, { method: 'post', action: ACTION, encType: 'multipart/form-data' });
  };

  return (
    <div className="ws-doc-load__ai">
      <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={read} disabled={busy || left === 0}>
        <Sparkles size={16} aria-hidden="true" /> {busy ? 'Leyendo la foto…' : 'Leer la factura con IA'}
      </button>
      <small>
        {left === 0 ? 'Ya usaste las lecturas de este mes: cargá los renglones a mano.' : `Quedan ${left} de ${status.cupo} lecturas este mes.`}
      </small>
    </div>
  );
}
