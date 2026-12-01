import type { BrandLogo, Palette } from '~/utils/marca';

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
  const text = logo?.tipo === 'GENERADO' ? logo.texto : initials(nombre);
  const shape = logo?.tipo === 'GENERADO' ? logo.forma : 'CUADRADO';
  const fill = paleta?.primario ?? '#c2410c';
  const ink = paleta?.sobrePrimario ?? '#ffffff';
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
      {shape === 'CIRCULO' ? (
        <circle cx="50" cy="50" r="48" fill={fill} />
      ) : (
        <rect
          x={shape === 'INCLINADO' ? 12 : 2}
          y={shape === 'INCLINADO' ? 12 : 2}
          width={shape === 'INCLINADO' ? 76 : 96}
          height={shape === 'INCLINADO' ? 76 : 96}
          rx={shape === 'INCLINADO' ? 14 : 22}
          fill={fill}
          transform={shape === 'INCLINADO' ? 'rotate(-12 50 50)' : undefined}
        />
      )}
      <text
        x="50"
        y="50"
        dy="0.35em"
        textAnchor="middle"
        fill={ink}
        fontFamily="Inter, system-ui, sans-serif"
        fontWeight="800"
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
