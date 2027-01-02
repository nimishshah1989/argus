/**
 * Pure rules for the codes in a manual (ADR 0166): finding them in text, checking one reader against another, and
 * cutting a manual's own tables into alarm rows and signal rows that are found by their code without any AI.
 */

/** A PMC signal address as a Fanuc manual writes it: X12.3, Y8.5, F0.7, G4.3, R100.2. */
const SIGNAL = /(?<![A-Z0-9])([XYFGR])\s?(\d{1,4})\s?\.\s?(\d)(?![0-9A-Z])/g;
/** An M code written with two or three digits: M06, M85, M135. */
const MCODE = /(?<![A-Z0-9])M(\d{2,3})(?![0-9A-Z])/g;
/** A terminal with its pin: XTB2B:14, CE56-1:B5. */
const TERMINAL = /(?<![A-Z0-9])([A-Z]{1,4}\d{1,3}[A-Z]?(?:-\d)?):([A-Z]?\d{1,3})(?![0-9A-Z])/g;
/** An alarm number at the start of a line or table cell, before its title in capitals: "2105 PALLET CLAMP FAULT". */
const ALARM_AT_START =
  /(?:^|\n|\|)\s*((?:[A-Z]{2,3})?\d{3,5})(?=\s*\||\s+[A-Z][A-Z .,/'"()-]{2,})/g;

/** Every code a text names, each once, in a fixed form: "X12.3", "M85", "XTB2B:14", "2105". */
export function codesIn(text: string): string[] {
  const found = new Set<string>();
  const upper = text.toUpperCase();
  for (const m of upper.matchAll(SIGNAL)) found.add(`${m[1]}${Number(m[2])}.${m[3]}`);
  for (const m of upper.matchAll(MCODE)) found.add(`M${m[1]}`);
  for (const m of upper.matchAll(TERMINAL)) found.add(`${m[1]}:${m[2]}`);
  for (const m of upper.matchAll(ALARM_AT_START)) found.add(m[1]!);
  return [...found].sort();
}

/**
 * Two readers of the same page: the codes both saw, and the ones the main reader saw that the second did not. A code
 * only the second reader saw is not listed: the second reader (Tesseract) misreads more, and the page would fill with
 * its noise. Either kind is still on the page picture for a person to see.
 */
export function compareReaders(
  main: string,
  second: string | null,
): { codes: string[]; unsure: string[] } {
  const a = codesIn(main);
  if (second === null) return { codes: a, unsure: [] };
  const b = new Set(codesIn(second));
  const upper = second.toUpperCase();
  const seen = (c: string) => b.has(c) || seenAnywhere(upper, c);
  return { codes: a.filter(seen), unsure: a.filter((c) => !seen(c)) };
}

/**
 * The second reader lays a table out as plain lines, so an alarm number the main reader found at the start of a cell
 * may sit mid-line there. A code counts as seen when it stands alone anywhere in the second reading.
 */
function seenAnywhere(upper: string, code: string): boolean {
  const body = code.replace(/[.:]/g, (m) => `\\s?\\${m}\\s?`);
  if (new RegExp(`(?<![A-Z0-9.])${body}(?![0-9A-Z])`).test(upper)) return true;
  // Tesseract reads "≠1" after a signal as "41" or "#1" fused to it ("X14.741") and glues letters in front
  // ("GHIX1.0=1"); measured on Cosmos, 2 Jan 2027. The signal's own digits still have to stand apart from others.
  return (
    SIGNAL_CODE.test(code) &&
    new RegExp(`(?<![0-9.])${body}(?:[#≠=4]\\s?[01])?(?![0-9A-Z])`).test(upper)
  );
}

const SIGNAL_CODE = /^[XYFGR]\d{1,4}\.\d$/;

export interface CodeRow {
  kind: 'alarm' | 'signal';
  code: string;
  title: string | null;
  body: string;
}

const cells = (row: string): string[] =>
  row
    .replace(/^\s*\|/, '')
    .replace(/\|\s*$/, '')
    .split('|')
    .map((c) => c.replace(/\s+/g, ' ').trim());

/** An alarm cell: its number, then anything up to the bit it sets ("2105 PALLET CLAMP FAULT (A4.2)", "2110 (A4.3)"). */
const ALARM_CELL = /^((?:[A-Z]{2,3})?\d{3,5})(?:\s+(.{0,250}?))?\s*(?:\(([A-Z]\d{1,4}\.\d)\))?\s*$/;
/** The part of an alarm title in Latin letters: the English beside a Chinese or Japanese original. */
const latinTitle = (raw: string): string | null => {
  const words = raw
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\b(cause\(?s\)?|causes\(s\)|troubleshooting)\s*:?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[A-Z]{2}/i.test(words) ? words.slice(0, 200) : null;
};
const SIGNAL_CELL = /^[XYFGR]\d{1,4}\.\d$/;
const MAX_ROW = 4000;

/**
 * The alarm rows and signal rows of a page read as markdown. An alarm row is a table row whose first cell is a number
 * and a title in capitals ("2105 PALLET CLAMP FAULT (A4.2)"); a signal row is a table row with a cell that is only a signal
 * address ("X2.6"), as in a terminal list. Everything else stays an ordinary passage.
 */
export function codeRows(markdown: string): CodeRow[] {
  const rows = markdown.split(/\r?\n/).flatMap((line) => {
    const row = rowOf(line);
    return row ? [row] : [];
  });
  return mendSlips(rows);
}

/** `slipBack` over rows in reading order, also across pages (the rows of a whole manual). */
export function mendSlips<T extends CodeRow>(rows: T[]): T[] {
  rows.forEach((row, i) => {
    const before = rows[i - 1];
    if (row.kind === 'alarm' && before?.kind === 'alarm') slipBack(before, row);
  });
  return rows;
}

/**
 * The reader sometimes puts the last step of one alarm at the top of the next alarm's row, before its cause (on
 * Cosmos, alarm 1090's "4. ATC ARM NOT AT IN POSITION" sat in alarm 1095's row, 2 Jan 2027). Numbered steps found
 * between a row's code cell and its cause go back to the row above.
 */
function slipBack(before: CodeRow, row: CodeRow): void {
  const [head, ...cellsAfter] = row.body.split(' | ');
  if (head === undefined) return;
  // The reader repeats a merged code cell, so the row can start with its code cell twice.
  const repeats = cellsAfter.findIndex((c) => c.trim() !== head.trim());
  if (repeats < 0) return;
  const title = [head, ...cellsAfter.slice(0, repeats)].join(' | ');
  const body = cellsAfter.slice(repeats).join(' | ');
  const cause = /發生原因|Causes?\s*\(?s?\)?\s*:/i.exec(body);
  if (!cause || cause.index === 0) return;
  const lead = body.slice(0, cause.index);
  if (!/^\s*\d{1,2}\s*[.:：](?!\d)\s*[A-Za-z]{2,}/.test(lead)) return;
  before.body = `${before.body} ${lead.trim()}`.slice(0, MAX_ROW);
  row.body = `${title} | ${body.slice(cause.index)}`;
}

function rowOf(line: string): CodeRow | null {
  if (!/^\s*\|/.test(line) || /^\s*\|[\s|:-]+\|\s*$/.test(line)) return null;
  const parts = cells(line).filter((c) => c !== '');
  if (parts.length === 0) return null;
  const body = parts.join(' | ').slice(0, MAX_ROW);
  const alarm = parts[0]!.length <= 260 ? ALARM_CELL.exec(parts[0]!) : null;
  if (alarm && (parts.length >= 2 || alarm[3] !== undefined))
    return { kind: 'alarm', code: alarm[1]!, title: latinTitle(alarm[2] ?? ''), body };
  return parts.length < 2 ? null : signalRow(parts, body);
}

function signalRow(parts: string[], body: string): CodeRow | null {
  const signal = parts.find((c) => SIGNAL_CELL.test(c.toUpperCase()));
  if (!signal) return null;
  const title = parts.find((c) => c !== signal && /\p{L}{3,}/u.test(c)) ?? null;
  return {
    kind: 'signal',
    // The same fixed form as codesIn and codesAsked: "X07.4" is X7.4.
    code: signal.toUpperCase().replace(/^([XYFGR])0*(\d)/, '$1$2'),
    title: title ? title.slice(0, 200) : null,
    body,
  };
}

/** The codes a question or a breakdown's text asks about, in the same fixed form, most specific first. */
export function codesAsked(text: string): string[] {
  const upper = text.toUpperCase();
  const asked = new Set<string>();
  for (const m of upper.matchAll(SIGNAL)) asked.add(`${m[1]}${Number(m[2])}.${m[3]}`);
  // A bare alarm number anywhere in a question ("2105 pallet clamp", "alarm 2001") counts; a three-digit one only
  // right after the word alarm, so "100 mm" or "shift 2 at 230" is not taken for an alarm.
  for (const m of upper.matchAll(/(?<![A-Z0-9.])((?:[A-Z]{2,3})?\d{4,5})(?![0-9.])/g))
    asked.add(m[1]!);
  for (const m of upper.matchAll(
    /(?:ALARM|ALM|अलार्म|એલાર્મ)\s*(?:NO\.?|NUMBER)?\s*(\d{3})(?![0-9.])/g,
  ))
    asked.add(m[1]!);
  return [...asked];
}

/** How many alarm rows a passage holds: a page of an alarm table, whose rows are also kept one by one. */
export function alarmRowCount(text: string): number {
  return [...text.toUpperCase().matchAll(ALARM_AT_START)].length;
}
