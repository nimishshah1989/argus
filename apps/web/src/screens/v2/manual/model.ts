import type { ManualAnswerReply, ManualPoint } from '@uptimo/shared/manuals';
import type { ManualHit, ManualSearchReply } from '@uptimo/shared/manual-library';
import { alarmParts, englishOf, wordShare, type AlarmParts } from '@uptimo/shared/manual-text';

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
  /** The answer took longer than ANSWER_WAIT_MS: the passages show instead of "writing". */
  timedOut = false,
): BlockState {
  if (search.manuals === 0) return { kind: 'no-manual' };
  if (!search.found) return { kind: 'not-found', near: nearPages(search.hits) };
  const hits = search.hits;
  if (answer === null || answer.state === 'none' || answer.state === 'failed')
    return { kind: 'passages', hits };
  if (answer.state === 'pending')
    return timedOut ? { kind: 'passages', hits } : { kind: 'writing', hits };
  return answered(answer.answer!, hits);
}

function answered(a: NonNullable<ManualAnswerReply['answer']>, hits: ManualHit[]): BlockState {
  // The written answer read the passages and found none about this fault: they only share words with the question,
  // so none is offered (a sample answer from the test provider read nothing, so its passages still show).
  if (!a.found && !a.sample) return { kind: 'not-found', near: [] };
  if (!a.found || a.steps.length + a.safety.length === 0) return { kind: 'passages', hits };
  return { kind: 'answer', safety: a.safety, steps: a.steps, sample: a.sample, hits };
}

/** The viewer's address for one page of a manual. */
export const pageHref = (documentId: string, page: number): string =>
  `/desk/manual/${documentId}/${page}`;

/** How long to keep asking for a written answer before showing the passages alone. */
export const ANSWER_WAIT_MS = 90_000;

/** A passage that reads this badly (share of real words) is not offered on its own: the page link still is. */
export const MIN_WORDS = 0.45;
/** At most this many of the manual's own rows are shown under an answer or a question. */
export const SHOWN_ROWS = 3;

export type ShownRow =
  | { hit: ManualHit; kind: 'alarm'; alarm: AlarmParts }
  | { hit: ManualHit; kind: 'text'; text: string };

/**
 * The manual's own rows as a mechanic reads them (ADR 0166): an alarm row as its title, cause and numbered steps (or
 * its title alone when it cannot be split cleanly), other passages as their English; a badly read passage and an
 * alarm with no name are left out; a passage whose page already has its alarm row listed is left out; at most three.
 */
export function shownRows(hits: readonly ManualHit[], most = SHOWN_ROWS): ShownRow[] {
  const rows = withoutRepeats(hits).flatMap((hit): ShownRow[] => {
    const alarm = hit.kind === 'alarm' ? alarmParts(hit.text) : null;
    if (alarm)
      return alarm.title && !emptyAndGarbled(alarm, hit.text)
        ? [{ hit, kind: 'alarm', alarm }]
        : [];
    if (wordShare(hit.text) < MIN_WORDS) return [];
    return [{ hit, kind: 'text', text: englishOf(hit.text) }];
  });
  // Beside an alarm row, the alarm list's introduction and table pieces the reader could not cut into rows only
  // repeat other alarms (seen on Cosmos, 2 Jan 2027).
  const hasAlarm = rows.slice(0, most).some((r) => r.kind === 'alarm');
  return rows
    .filter((r) => !(hasAlarm && r.kind === 'text' && aboutOtherAlarms(r.text)))
    .slice(0, most);
}

/** An alarm row with nothing but a title that reads as scattered letters: a badly read table page. */
const emptyAndGarbled = (alarm: AlarmParts, text: string): boolean =>
  alarm.cause === null && alarm.steps.length === 0 && wordShare(text) < MIN_WORDS;

/** An introduction to a range of alarms ("alarm No. 1000~1999"), or alarm table pieces not cut into rows (a cause and steps). */
const aboutOtherAlarms = (text: string): boolean =>
  /\balarms?\b[^\n]{0,12}?\b\d{4}\s*[~～-]\s*\d{4}\b/i.test(text) ||
  (/Causes?\s*\(?s?\)?\s*:/i.test(text) && /Troubleshooting\s*:/i.test(text));

/** A passage on a page whose alarm row is already listed says the same thing again: the alarm row stays, once. */
export function withoutRepeats(hits: readonly ManualHit[]): ManualHit[] {
  const alarmPages = new Set(
    hits.filter((h) => h.kind === 'alarm').map((h) => `${h.documentId}:${h.page}`),
  );
  return hits.filter((h) => h.kind === 'alarm' || !alarmPages.has(`${h.documentId}:${h.page}`));
}

const STOP = new Set(
  'the and not for with from into when after again what how why does cannot cant wont will are was has have had this that machine alarm error problem fault issue working work coming comes come'.split(
    ' ',
  ),
);
/** Words that say what went wrong, not which part: two of them shared do not make the same fault. Stems, as cut below. */
const FAULT_WORDS = new Set(
  'overload over load motor time out timeout sensor signal low high level pressure ready trip tripp stop detect switch'.split(
    ' ',
  ),
);
/** The content words of a text, cut to a common stem: "delivering" and "deliver" are one word. */
function contentWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map((w) => w.replace(/(ing|ed|es|s)$/, '')),
  );
}

/**
 * The one row a breakdown's "Manual says" shows (ADR 0166), or null when none matches well: an alarm the ticket names
 * by its number, else a row whose alarm title shares at least two words with the problem, one of them naming a part
 * ("Pallet clamp alarm" and "Pallet clamp time out"). Meaning alone is not enough: "Coolant pump not delivering" is
 * close in meaning to "Coolant tank high level", and "Spindle motor overload" shares only fault words with "Coolant
 * motor overload"; either would send a mechanic the wrong way.
 */
export function strongMatch(
  problem: string,
  named: readonly ManualHit[],
  hits: readonly ManualHit[],
): ShownRow | null {
  const first = shownRows(named, 1)[0];
  if (first) return first;
  const asked = contentWords(problem);
  for (const row of shownRows(hits, hits.length)) {
    if (row.kind !== 'alarm') continue;
    const title = contentWords(row.alarm.title);
    const shared = [...title].filter((w) => asked.has(w));
    // The whole title ("Motor overload") is a match; a part of one needs a word that is not a fault word.
    const whole = shared.length === title.size;
    if (shared.length >= 2 && (whole || shared.some((w) => !FAULT_WORDS.has(w)))) return row;
  }
  return null;
}
