import { useMemo } from 'react';
import { create } from 'qrcode';

/** The dark squares of a QR code as one SVG path, with a 4-square quiet edge. */
export function qrPath(text: string): { size: number; d: string } {
  const { modules } = create(text, { errorCorrectionLevel: 'M' });
  const parts: string[] = [];
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.get(row, col)) parts.push(`M${col + 4} ${row + 4}h1v1h-1z`);
  return { size: modules.size + 8, d: parts.join('') };
}

/** A QR code drawn in the ink colour on white, scaled by its box. */
export function Qr({ text, label, big = false }: { text: string; label: string; big?: boolean }) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      className={big ? 'v2-fp-qr v2-fp-qr-big' : 'v2-fp-qr'}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <path d={d} />
    </svg>
  );
}
