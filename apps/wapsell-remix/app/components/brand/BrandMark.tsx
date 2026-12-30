import type { BrandLogo, Palette } from '~/utils/marca';
import { fillColors, LETTERS, OUTLINE, SHAPES } from '~/utils/logo-shapes';

/** For a page that came without a palette. */
const FALLBACK: Palette = { id: '', nombre: '', primario: '#c2410c', sobrePrimario: '#ffffff', suave: '#ffedd5' };

/**
 * A Business's logo: its own image, or the simple one Wapsell draws (up to 3 letters in a shape,
 * on the palette color). Without a logo it shows the initials of the name, as stores always did.
 */
export function BrandMark({
  logo,
  paleta,
  nombre,
  src,
  size = 36,
  className,
}: Readonly<{
  logo: BrandLogo | null | undefined;
  paleta: Palette | null | undefined;
  nombre: string;
  /** Address of the uploaded image (store or panel), when the logo is an image. */
  src?: string | null;
  size?: number;
  className?: string;
}>) {
  if (logo?.tipo === 'IMAGEN' && src) {
    return (
      <img
        className={className}
        src={src}
        alt={`Logo de ${nombre}`}
        width={size}
        height={size}
        style={{ width: size, height: size, objectFit: 'contain', borderRadius: Math.round(size / 5) }}
      />
    );
  }
  const drawn = logo?.tipo === 'GENERADO' ? logo : null;
  const text = drawn?.texto ?? initials(nombre);
  const colors = fillColors(drawn?.relleno ?? 'PLENO', drawn?.colores ?? paleta ?? FALLBACK);
  const letters = LETTERS[drawn?.letra ?? 'MODERNA'];
  const fontSize = text.length >= 3 ? 30 : text.length === 2 ? 38 : 48;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`Logo de ${nombre}`}
    >
      <path
        d={(SHAPES[drawn?.forma ?? 'CUADRADO'] ?? SHAPES.CUADRADO).d}
        fill={colors.fondo}
        {...(colors.borde && { stroke: colors.borde, strokeWidth: OUTLINE, transform: 'translate(3 3) scale(.94)' })}
      />
      <text
        x="50"
        y="50"
        dy="0.35em"
        textAnchor="middle"
        fill={colors.tinta}
        fontFamily={letters.family}
        fontWeight={letters.weight}
        fontStyle={letters.italic ? 'italic' : undefined}
        fontSize={fontSize}
        letterSpacing="-1"
      >
        {text}
      </text>
    </svg>
  );
}

function initials(nombre: string) {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
