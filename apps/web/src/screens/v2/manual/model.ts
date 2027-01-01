import type { ManualAnswerReply, ManualPoint } from '@uptimo/shared/manuals';
import type { ManualHit, ManualSearchReply } from '@uptimo/shared/manual-library';

/**
 * What the "From the manual" block shows (ADR 0166), as pure rules: the written answer first with its page links,
 * the manual's own words folded under it; the passages open when there is no answer; near pages only when they are
 * truly near; nothing offered for a question the manuals do not cover.
 */

/** A passage this close in meaning is worth offering even when the search says "not in the manuals". */
export const NEAR = 0.42;

export type BlockState =
  | { kind: 'no-manual' }
  | { kind: 'not-found'; near: ManualHit[] }
  | { kind: 'writing'; hits: ManualHit[] }
  | {
      kind: 'answer';
      safety: ManualPoint[];
      steps: ManualPoint[];
      sample: boolean;
      hits: ManualHit[];
    }
  | { kind: 'passages'; hits: ManualHit[] };

export function nearPages(hits: readonly ManualHit[]): ManualHit[] {
  return hits.filter((h) => h.similarity !== null && h.similarity >= NEAR).slice(0, 3);
}

export function blockState(
  search: ManualSearchReply,
  answer: ManualAnswerReply | null,
): BlockState {
  if (search.manuals === 0) return { kind: 'no-manual' };
  if (!search.found) return { kind: 'not-found', near: nearPages(search.hits) };
  const hits = search.hits;
  if (answer === null || answer.state === 'none' || answer.state === 'failed')
    return { kind: 'passages', hits };
  if (answer.state === 'pending') return { kind: 'writing', hits };
  const a = answer.answer!;
  if (!a.found || a.steps.length + a.safety.length === 0) return { kind: 'passages', hits };
  return { kind: 'answer', safety: a.safety, steps: a.steps, sample: a.sample, hits };
}

/** The viewer's address for one page of a manual. */
export const pageHref = (documentId: string, page: number): string =>
  `/desk/manual/${documentId}/${page}`;

/** How long to keep asking for a written answer before showing the passages alone. */
export const ANSWER_WAIT_MS = 90_000;

// Chinese (and Japanese/Korean) letters and their full-width punctuation: dropped from a passage that also has
// English, because the plant reads the English half of a bilingual manual (ADR 0166).
const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]+/gu;

/**
 * A passage as a mechanic reads it: the English half of a bilingual row, a title the table repeated said once, no
 * table bars or heading marks. A passage with no English at all is kept as read.
 */
export function readable(text: string, alarm = false): string {
  const latin = text.replace(CJK, ' ');
  if (!/[A-Za-z]{3}/.test(latin)) return text.trim();
  const seen = new Set<string>();
  const parts = latin
    .split(/\s*\|\s*/)
    .map((part) =>
      part
        .replace(/^#+\s*/gm, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim(),
    )
    .filter((part) => /[A-Za-z0-9]/.test(part))
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const joined = parts
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return alarm ? alarmRow(joined) : joined;
}

/**
 * An alarm row of a bilingual table, once the Chinese is gone, still carries its numbering and quoted keys between
 * the title and "Cause(s):". Kept: the title line, then the manual's own "Cause(s):" and "Troubleshooting:" parts.
 */
function alarmRow(text: string): string {
  const cause = /Cause\(s\)\s*:/i.exec(text);
  if (!cause) return text;
  const title = text.slice(0, cause.index).split('\n')[0]!.trim();
  const rest = text.slice(cause.index);
  const fix = /Troubleshooting\s*:/i.exec(rest);
  const tidy = (part: string) =>
    part
      .replace(/(?:\b\d\.\s*(?=\d\.|"|$|\s*\d\.))+/g, ' ')
      .replace(/(?:\s"[A-Za-z]+")+(?=\s+Troubleshooting|\s*$)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const lines = fix
    ? [title, tidy(rest.slice(0, fix.index)), tidy(rest.slice(fix.index))]
    : [title, tidy(rest)];
  return lines.filter((l) => l !== '').join('\n');
}

/** A passage on a page whose alarm row is already listed says the same thing again: the alarm row stays, once. */
export function withoutRepeats(hits: readonly ManualHit[]): ManualHit[] {
  const alarmPages = new Set(
    hits.filter((h) => h.kind === 'alarm').map((h) => `${h.documentId}:${h.page}`),
  );
  return hits.filter((h) => h.kind === 'alarm' || !alarmPages.has(`${h.documentId}:${h.page}`));
}
