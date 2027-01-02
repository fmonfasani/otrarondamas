import { Form, useSubmit } from 'react-router';
import { Store } from 'lucide-react';
import { selectableBranches, type BranchOption } from '~/utils/branches';

/**
 * SSD-SUC-001 — in which branch the person works, in the header of the whole panel. With one branch
 * it is not drawn. «Todas» is only to look: to sell or buy the API asks for one (BR-SUC-010).
 */
export function BranchSelector({
  branches,
  chosen,
  back,
}: Readonly<{ branches: BranchOption[]; chosen: string | null; back: string }>) {
  const submit = useSubmit();
  const options = selectableBranches(branches);
  if (options.length < 2) return null;
  return (
    <Form method="post" action="/panel/sucursal" className="ws-branch-select" key={chosen ?? 'todas'}>
      <input type="hidden" name="volver" value={back} />
      <Store size={16} aria-hidden="true" />
      <select
        name="sucursal"
        aria-label="Sucursal"
        defaultValue={chosen ?? 'todas'}
        onChange={(event) => void submit(event.currentTarget.form)}
      >
        <option value="todas">Todas las sucursales</option>
        {options.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {branch.estado === 'SOLO_LECTURA' ? `${branch.nombre} (solo lectura)` : branch.nombre}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit">Cambiar</button>
      </noscript>
    </Form>
  );
}
