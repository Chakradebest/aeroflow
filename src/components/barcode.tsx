import { bars } from './code39';

/** A real Code 39 barcode: a scanner reads the text. */
export function Barcode({ text }: { text: string }) {
  let x = 0;
  const strokes = bars(text).map(({ width, dark }) => {
    const at = x;
    x += width;
    return dark ? `M${at} 0h${width}v1h-${width}z` : '';
  });
  return (
    <svg className="barcode" viewBox={`0 0 ${x} 1`} preserveAspectRatio="none" role="img" aria-label={`Barcode: ${text}`}>
      <path d={strokes.join('')} />
    </svg>
  );
}
