import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

/** GET /red/atribucion/consulta. */
export type CreatorCodeCheck = { codigo: string; valido: boolean; alias: string | null };

/** What the seller reads under the field (D-ADS-01 A); nothing while the answer is for another text. */
export function creatorCodeHint(typed: string, check?: CreatorCodeCheck | null): string | null {
  const codigo = typed.trim().toUpperCase();
  if (!codigo || check?.codigo !== codigo) return null;
  if (!check.valido) return 'Ese código no es válido. Podés vender igual: la venta se registra sin él.';
  return check.alias ? `Código de @${check.alias}` : 'Código válido';
}

/** SSD-ATR-001 ATR-V06 — the creator's code at the counter: optional, and it never stops the sale. */
export function CreatorCodeField() {
  const [typed, setTyped] = useState('');
  const check = useFetcher<{ kind: string; creator?: CreatorCodeCheck | null }>();
  useEffect(() => {
    const codigo = typed.trim();
    if (codigo.length < 3) return;
    const timer = window.setTimeout(() => void check.load(`/panel/ventas?codigo=${encodeURIComponent(codigo)}`), 400);
    return () => window.clearTimeout(timer);
    // Only the typed text matters.
  }, [typed]);
  return (
    <label className="ws-field">
      <span className="ws-field__label">Código de creador (opcional)</span>
      <span className="ws-field__control">
        <input
          name="codigoAtribucion"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="Ej.: JUANA10"
        />
      </span>
      <span className="ws-field__hint" aria-live="polite">{creatorCodeHint(typed, check.data?.creator)}</span>
    </label>
  );
}
