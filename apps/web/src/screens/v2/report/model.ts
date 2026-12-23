import { FEEDBACK_KINDS, type FeedbackKind, type FeedbackRow } from '@uptimo/shared';

/** Report a problem or idea (ADR 0285): the pure parts of the page. */
export const REPORT_PATH = '/report';
export const KINDS: readonly FeedbackKind[] = FEEDBACK_KINDS;

/** The link that opens the page from wherever the person is, so the report knows the page. */
export function reportHref(pathname: string, search = ''): string {
  return `${REPORT_PATH}?from=${encodeURIComponent(`${pathname}${search}`)}`;
}

/** The page the person came from: only an address inside the app, never the report page itself. */
export function fromPage(param: string | null): string | null {
  if (!param || !param.startsWith('/') || param.startsWith('//')) return null;
  if (param === REPORT_PATH || param.startsWith(`${REPORT_PATH}?`)) return null;
  return param.slice(0, 500);
}

const BROWSERS: [RegExp, string][] = [
  [/EdgA?\/(\d+)/, 'Edge'],
  [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/OPR\/(\d+)/, 'Opera'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari/, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android (\d+)/, 'Android'],
  [/(?:iPhone|iPad|iPod).*? OS (\d+)/, 'iOS'],
  [/Windows NT/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

/** "Chrome 131 on Android 14, 412×915": enough to find what they saw, nothing that names the person. */
export function deviceLabel(userAgent: string, width: number, height: number): string {
  const browser = BROWSERS.map(([re, name]) => {
    const m = re.exec(userAgent);
    return m ? `${name} ${m[1]}` : null;
  }).find(Boolean);
  const system = SYSTEMS.map(([re, name]) => {
    const m = re.exec(userAgent);
    return m ? (m[1] ? `${name} ${m[1]}` : name) : null;
  }).find(Boolean);
  const size = width > 0 && height > 0 ? `${Math.round(width)}×${Math.round(height)}` : null;
  const what = [browser ?? 'Browser', system ? `on ${system}` : null].filter(Boolean).join(' ');
  return size ? `${what}, ${size}` : what;
}

/** A key this phone makes once per report, so pressing Send twice files it once. Never crypto.randomUUID. */
export function newReportKey(random: () => number = Math.random): string {
  return `r-${Date.now().toString(36)}-${Math.floor(random() * 36 ** 8)
    .toString(36)
    .padStart(8, '0')}`;
}

export interface Draft {
  kind: FeedbackKind | null;
  text: string;
  shots: number;
}

/** Ready to send: a kind, a few words, online, and nothing already in flight. */
export function canSend(draft: Draft, online: boolean, busy: boolean): boolean {
  return draft.kind !== null && draft.text.trim().length >= 3 && online && !busy;
}

/** The first line of a report, for the list of the person's own. */
export function firstLine(text: string, max = 120): string {
  const line = (text.trim().split(/\r?\n/)[0] ?? '').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export type MineState = {
  tone: 'gain' | 'plan';
  key: 'feedback.mine.sent' | 'feedback.mine.waiting';
  n?: number;
};
export function mineState(row: Pick<FeedbackRow, 'state' | 'number'>): MineState {
  return row.state === 'sent' && row.number
    ? { tone: 'gain', key: 'feedback.mine.sent', n: row.number }
    : { tone: 'plan', key: 'feedback.mine.waiting' };
}
