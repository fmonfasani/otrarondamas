import { Field } from '~/components/red/AgreementParts';
import type { Campaign } from '~/utils/colaboraciones';

/** SSD-COL-001 COL-V02 — a campaign's fields, empty or with the ones it has. `min`: a new one's first day. */
export function CampaignFields({ campaign, min }: Readonly<{ campaign?: Campaign; min?: string }>) {
  return (
    <>
      <Field label="Nombre">
        <input name="nombre" defaultValue={campaign?.nombre} placeholder="Lanzamiento de otoño" required minLength={3} maxLength={80} autoComplete="off" />
      </Field>
      <Field label="Objetivo (opcional)" hint="Solo lo ve tu equipo.">
        <textarea name="objetivo" rows={2} maxLength={500} defaultValue={campaign?.objetivo ?? ''} />
      </Field>
      <Field label="Desde">
        <input type="date" name="desde" defaultValue={campaign?.desde ?? min} min={min} required />
      </Field>
      <Field label="Hasta" hint="Hasta 180 días. Las ventas se miden dentro de estas fechas.">
        <input type="date" name="hasta" defaultValue={campaign?.hasta} min={min} required />
      </Field>
    </>
  );
}
