import type { FeedbackKind } from '@uptimo/shared';

/** What an issue is written from: one report and what the server knows around it. */
export interface IssueFacts {
  id: string;
  kind: FeedbackKind;
  description: string;
  page: string | null;
  device: string | null;
  appVersion: string | null;
  role: string;
  reporterName: string | null;
  plant: string;
  environment: string;
  createdAt: Date;
  timeZone: string;
  /** Links to the pictures, in order, once committed. */
  shots: readonly string[];
}

const KIND_WORDS: Record<FeedbackKind, { title: string; label: string; said: string }> = {
  bug: { title: 'Problem', label: 'bug', said: 'Something is not working' },
  feature: { title: 'New idea', label: 'enhancement', said: 'Something new to add' },
  change: { title: 'Change', label: 'change request', said: 'Change something that exists' },
};

const TITLE_MAX = 90;

/** GitHub turns `@name` into a ping and `#12` into a link: break the first with a zero-width space, keep the rest. */
export function quietText(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
}

/** The first line of what the person wrote, cut at a word near 90 characters. */
export function issueTitle(kind: FeedbackKind, description: string): string {
  const first = (description.trim().split(/\r?\n/)[0] ?? '').replace(/\s+/g, ' ').trim();
  const cut =
    first.length <= TITLE_MAX
      ? first
      : `${first.slice(0, TITLE_MAX).replace(/\s+\S*$/, '') || first.slice(0, TITLE_MAX)}…`;
  return `[${KIND_WORDS[kind].title}] ${quietText(cut)}`;
}

/** A table cell: no line breaks, no pipes, no ticks to break the table. */
const cell = (text: string): string => quietText(text.replace(/[\r\n|`]+/g, ' ').trim());

function when(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function issueBody(facts: IssueFacts): string {
  const rows: [string, string][] = [
    ['Kind', KIND_WORDS[facts.kind].said],
    ['Plant', `${facts.plant} (${facts.environment})`],
    ['Reported by', facts.reporterName ? `${facts.reporterName}, ${facts.role}` : facts.role],
    ['When', when(facts.createdAt, facts.timeZone)],
    ['Page', facts.page ?? 'not known'],
    ['App version', facts.appVersion ? facts.appVersion.slice(0, 12) : 'not known'],
    ['Device', facts.device ?? 'not known'],
  ];
  const quoted = quietText(facts.description.trim())
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
  const shots = facts.shots.length
    ? ['', '### Pictures', '', ...facts.shots.map((url, i) => `![Picture ${i + 1}](${url})`)]
    : [];
  return [
    quoted,
    '',
    '| | |',
    '|---|---|',
    ...rows.map(([k, v]) => `| ${k} | ${cell(v)} |`),
    ...shots,
    '',
    `<sub>Sent from the app. Ref ${facts.id.slice(0, 8)}.</sub>`,
    `<!-- uptimo-report:${facts.id} -->`,
  ].join('\n');
}

export function issueLabels(kind: FeedbackKind, environment: string): string[] {
  const env = environment
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 30);
  return [KIND_WORDS[kind].label, 'from the app', ...(env ? [env] : [])];
}

/** Where a picture is committed: one folder per report, by month. */
export function shotPath(id: string, createdAt: Date, n: number, mime: string): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return `reports/${createdAt.toISOString().slice(0, 7)}/${id}/${n}.${ext}`;
}

/** How long a failed report waits: 2, 4, 8 ... minutes, never more than six hours. */
export function retryAfterMs(attempts: number): number {
  const minutes = Math.min(2 ** Math.max(1, attempts), 360);
  return minutes * 60_000;
}
