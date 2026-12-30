/** Log line details in words HR reads in the Excel: no field names, no UTC stamps. */
const KEY: Record<string, string> = {
  reason: 'why',
  seconds: 'for',
  how: 'by',
  what: 'what',
  kind: 'what',
  mode: 'during',
  status: 'problem',
  told: 'people told',
  since: 'since',
  battery: 'battery',
  failed: 'failed',
  model: 'phone',
  appVersion: 'app version',
};
const VALUE: Record<string, string> = {
  crash: 'app crashed',
  user_requested: 'stopped from phone settings',
  force_stopped: 'force stopped',
  roster: 'roster',
  blocking: 'shift',
  break: 'break',
  phone_area: 'phone area',
  overlay: 'screen cover',
  usage_access: 'usage access',
  crash_loop: 'app keeps stopping',
  left_without_code: 'left without the exit code',
  protection_off: 'protection off',
  quiet: 'stopped reporting',
};
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const HIDDEN = new Set(['byPersonId', 'installs', 'replaced']);

function duration(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

function value(k: string, v: unknown, clock: (at: Date) => string): string {
  if (Array.isArray(v)) return v.map((x) => value(k, x, clock)).join(', ');
  if (k === 'seconds' && typeof v === 'number') return duration(v);
  if (k === 'battery' && typeof v === 'number') return `${v}%`;
  if (typeof v === 'string' && ISO.test(v)) return clock(new Date(v));
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  return VALUE[String(v)] ?? String(v);
}

/** "why: app crashed, for: 49 s"; `clock` writes a time in the plant's zone. */
export function floorDetailText(
  data: Record<string, unknown>,
  clock: (at: Date) => string,
): string {
  return Object.entries(data)
    .filter(([k, v]) => !HIDDEN.has(k) && v !== null && v !== undefined)
    .map(([k, v]) => `${KEY[k] ?? k}: ${value(k, v, clock)}`)
    .join(', ');
}
