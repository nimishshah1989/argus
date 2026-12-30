/** Readable numbers (ADR 0036 R11): rounded for reading on screen, exact for tooltips and Excel. */

const indian = (n: number, max: number) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: max });
const withUnit = (text: string, unit?: string) => (unit ? `${text} ${unit}` : text);

/**
 * A figure rounded for reading. |value| under 1,00,000: Indian grouping, at most 1 decimal ("45,000", "12.5").
 * From 1 lakh: "X.XX lakh"; from 1 crore: "X.XX cr" — the unit is chosen after rounding (9,999,999 → "1.00 cr").
 * The sign is kept; `unit` follows after one space ("6.22 lakh hrs"); a value that is not finite prints "—".
 */
export function readable(value: number, unit?: string): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const plain = Number(abs.toFixed(1));
  const sign = value < 0 && plain > 0 ? '-' : ''; // sign after rounding: never "-0"
  const lakh = Number((abs / 1e5).toFixed(2));
  let text: string;
  if (plain < 1e5) text = sign + indian(plain, 1);
  else if (lakh < 100) text = `${sign}${lakh.toFixed(2)} lakh`;
  else text = `${sign}${(abs / 1e7).toFixed(2)} cr`;
  return withUnit(text, unit);
}

/** Durations read as `n min`, `h h mm min`, `d d h h` (DOMAIN.md §5, time rules). */
export function formatMinutes(value: number | null | undefined): string {
  if (value == null) return '—';
  const minutes = Math.max(0, Math.round(value));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  // On the hour it reads "3 h", never "3 h 0 min" (29 Dec sweep).
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

/** Money: "₹ " then `readable(value)` ("₹ 1.20 cr", "₹ 45,000"). */
export function rupees(value: number): string {
  return `₹ ${readable(value)}`;
}

/** The exact value: Indian grouping, up to 2 decimals, `unit` after one space ("6,22,000.5 hrs"); not finite → "—". */
export function exact(value: number, unit?: string): string {
  return Number.isFinite(value)
    ? withUnit(indian(Math.round(value * 100) / 100 || 0, 2), unit)
    : '—';
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * A plant day ("2027-01-05", or a timestamp's day) as the engine's tables print it: "05-Jan-2027", and with its weekday
 * "Tue 05-Jan-2027" where the plant plans by the day (29 Dec sweep: one machine page printed five date styles).
 * Anything that is not a date stays as it came.
 */
export function plantDay(day: string, withWeekday = false): string {
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  const month = found ? MONTH_NAMES[Number(found[2]) - 1] : undefined;
  if (!found || !month) return day;
  const text = `${found[3]}-${month}-${found[1]}`;
  if (!withWeekday) return text;
  const weekday = WEEKDAYS[new Date(`${found[1]}-${found[2]}-${found[3]}T00:00:00Z`).getUTCDay()];
  return `${weekday} ${text}`;
}

/**
 * A bare count in a figures table, grouped like every other number on the page ("1585" → "1,585", 30 Dec sweep).
 * Anything else stays as printed, and so does a four-digit number that reads as a year (1900-2100).
 */
export function groupedCount(text: string): string {
  if (!/^-?\d{4,}$/.test(text)) return text;
  const value = Number(text);
  if (value >= 1900 && value <= 2100) return text;
  return value.toLocaleString('en-US');
}
