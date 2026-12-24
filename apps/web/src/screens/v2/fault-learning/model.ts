import type { FaultLearning } from '@uptimo/shared';

/** i18next's `t` with keys built at run time (`faultCodes.<kind>.<code>`). */
export type Translate = (key: string, values?: Record<string, unknown>) => string;

/** "80%" for a share 0 to 1; a dash when there is nothing to judge by. */
export const percent = (share: number | null): string =>
  share === null ? '—' : `${Math.round(share * 100)}%`;

/** A code's name in the plant's words: "Encoder", "Coolant and through-coolant". */
export const codeName = (t: Translate, kind: string, code: string): string =>
  t(`faultCodes.${kind}.${code}`);

/** The heading of one draft: "wheel" means Encoder (Part). */
export function draftTitle(t: Translate, draft: FaultLearning['drafts'][number]): string {
  return `${t('faultCodes.learn.means', {
    word: draft.word,
    code: codeName(t, draft.kind, draft.code),
  })} · ${t(`faultCodes.label.${draft.kind}`)}`;
}

/** The newest month's right-first-time per field, for the line above the table; null with no checks. */
export function latestAccuracy(
  rows: FaultLearning['accuracy'],
): { month: string; byKind: Record<string, number | null> } | null {
  const month = rows.at(-1)?.month;
  if (month === undefined) return null;
  const byKind: Record<string, number | null> = {};
  for (const row of rows) if (row.month === month) byKind[row.kind] = row.rightFirstTime;
  return { month, byKind };
}

/** "Dec 2026" for `2026-12`. */
export function monthName(month: string): string {
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return month;
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
