import { KpiCard } from '../../../ui/v2/kpi-card.js';
import type { HeroBand as Band } from './cards.js';
import './elevate-today.css';

const W = 300;
const H = 88;
const PAD = 4;

/** The counts the area spans: from a little under the lowest day to the record, so a change of a few machines shows. */
function spanOf(band: Band): { lo: number; hi: number } {
  const hi = Math.max(band.record, ...band.days);
  const low = Math.min(band.average, ...band.days);
  const lo = Math.max(0, Math.floor(low - Math.max(1, (hi - low) * 0.5)));
  return { lo, hi: hi > lo ? hi : lo + 1 };
}

/**
 * The last 30 days as an area, with the 30-day average (dashed) and the 365-day record (solid) drawn across it and
 * today marked at the end (catalogue item 1). Decoration beside its words: the figures are printed under it.
 */
function Area({ band }: { band: Band }) {
  const { days } = band;
  const { lo, hi } = spanOf(band);
  const yOf = (n: number) => H - PAD - ((n - lo) / (hi - lo)) * (H - PAD * 2);
  const x = (i: number) => (i / (days.length - 1)) * W;
  const line = days.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yOf(n).toFixed(1)}`);
  const area = `${line.join('')}L${W},${H}L0,${H}Z`;
  const avg = yOf(band.average);
  const rec = yOf(band.record);
  return (
    <svg
      className="elw-area"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={band.words.aria}
    >
      <path className="elw-area-fill" d={area} />
      <path className="elw-area-line" d={line.join('')} />
      <line className="elw-area-avg" x1={0} x2={W} y1={avg} y2={avg} />
      <line className="elw-area-rec" x1={0} x2={W} y1={rec} y2={rec} />
    </svg>
  );
}

/**
 * Today's hero (ADR 0147): the breakdown-free card, number first, with its 30-day shape beside it, the average and
 * the record named under the shape, and how far today is from the record.
 */
export function HeroBand({ band }: { band: Band }) {
  return (
    <div className="elw-hero v2-card">
      <KpiCard kpi={band.kpi} />
      <div className="elw-hero-shape">
        <p className="elw-hero-gap">{band.words.gap}</p>
        <Area band={band} />
        <div className="elw-hero-axis" aria-hidden="true">
          <span>{band.words.from}</span>
          <span>{band.words.to}</span>
        </div>
        <p className="elw-hero-key">
          <span className="elw-key-avg">{band.words.average}</span>
          <span className="elw-key-rec">{band.words.record}</span>
        </p>
      </div>
    </div>
  );
}
