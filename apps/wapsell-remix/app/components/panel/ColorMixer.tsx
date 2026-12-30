import { useEffect, useState } from 'react';
import { customPalette, hexColor, hexOf, rgbOf, type Rgb } from '~/utils/marca';

const CHANNELS = ['Rojo', 'Verde', 'Azul'] as const;

/**
 * OR-B4-071 — a color of one's own: with the color box, as #RRVVAA, or moving its red, green and
 * blue. It says when Wapsell darkened it so it can be read; `plain` when nothing is written on it.
 */
export function ColorMixer({ value, onChange, plain }: Readonly<{ value: string; onChange: (hex: string) => void; plain?: boolean }>) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const rgb = rgbOf(value);
  const used = customPalette(value)?.primario ?? value;

  return (
    <div className="ws-mixer">
      <div className="ws-mixer__row">
        <input type="color" aria-label="Elegir el color" value={value} onChange={(e) => onChange(e.target.value)} />
        <label className="ws-field">
          <span className="ws-field__label">Código (#RRVVAA)</span>
          <span className="ws-field__control">
            <input
              value={text}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => {
                setText(e.target.value);
                const hex = hexColor(e.target.value);
                if (hex) onChange(hex);
              }}
              onBlur={() => setText(value)}
            />
          </span>
        </label>
      </div>
      {CHANNELS.map((name, i) => (
        <label key={name} className="ws-mixer__channel">
          <span>{name}</span>
          <input
            type="range"
            min={0}
            max={255}
            value={rgb[i]}
            onChange={(e) => onChange(hexOf(rgb.map((c, k) => (k === i ? Number(e.target.value) : c)) as Rgb))}
          />
          <output>{rgb[i]}</output>
        </label>
      ))}
      {!plain && <p className="ws-meta" role="status">
        <span className="ws-mixer__chip" style={{ background: used }} aria-hidden="true" />{' '}
        {used === value ? 'Se lee bien.' : `Lo oscurecimos a ${used.toUpperCase()} para que los textos se lean.`}
      </p>}
    </div>
  );
}
