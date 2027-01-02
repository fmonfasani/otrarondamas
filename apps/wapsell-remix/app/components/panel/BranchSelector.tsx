import { useEffect, useRef } from 'react';
import { Form, useLocation, useSubmit } from 'react-router';
import { Store } from 'lucide-react';
import { isHalfFilled, selectableBranches, type BranchOption } from '~/utils/branches';

const LEAVE = 'Hay algo escrito sin guardar en esta pantalla. ¿Cambiar de sucursal igual?';

/**
 * Whether something was typed on this screen and not sent (SSD-SUC-001 §27.2): changing the branch
 * goes to another list and loses it. It starts over on each screen and when a form is sent.
 */
function useHalfFilled() {
  const typed = useRef(false);
  const { key } = useLocation();
  useEffect(() => {
    typed.current = false;
    const onInput = (event: Event) => {
      if (isHalfFilled(event.target as Element | null)) typed.current = true;
    };
    const onSubmit = () => {
      typed.current = false;
    };
    document.addEventListener('input', onInput);
    document.addEventListener('submit', onSubmit);
    return () => {
      document.removeEventListener('input', onInput);
      document.removeEventListener('submit', onSubmit);
    };
  }, [key]);
  return typed;
}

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
  const typed = useHalfFilled();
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
        onChange={(event) => {
          const select = event.currentTarget;
          if (typed.current && !window.confirm(LEAVE)) {
            select.value = chosen ?? 'todas';
            return;
          }
          void submit(select.form);
        }}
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
