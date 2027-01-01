import type { ManualPageInfo } from '@uptimo/shared/manual-library';
import { englishOf } from '@uptimo/shared/manual-text';

/**
 * Pages to check (ADR 0166), as pure rules: pages where the two readers disagree on a code come first, most codes
 * first, then pages that were only read weakly; and on a page, only the lines that hold a doubtful code.
 */
export function checkOrder(pages: readonly ManualPageInfo[]): ManualPageInfo[] {
  return pages
    .filter((p) => p.status === 'check')
    .sort((a, b) => b.unsure.length - a.unsure.length || a.page - b.page);
}

/** A code as a reader may have written it: "X7.4" also as "X 7.4", "X07.4" or "X7 .4". */
function codePattern(code: string): RegExp {
  const body = code
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\.|:/g, (m) => `\\s?${m}\\s?`)
    .replace(/^([A-Za-z])(?=\d)/, '$1\\s?0*');
  return new RegExp(`(?<![A-Za-z0-9.])${body}(?![0-9A-Za-z])`, 'g');
}

export interface DoubtfulLine {
  /** The line as read, the one a correction changes. */
  raw: string;
  /** The same line as a person reads it, with no Chinese and no table bars. */
  shown: string;
  /** The doubtful codes it holds. */
  codes: string[];
}

/** The lines of a page's text that hold a doubtful code, each once. */
export function doubtfulLines(text: string, codes: readonly string[]): DoubtfulLine[] {
  return text.split('\n').flatMap((raw) => {
    const held = codes.filter((c) => codePattern(c).test(raw));
    if (held.length === 0) return [];
    return [{ raw, shown: englishOf(raw) || raw.trim(), codes: held }];
  });
}

/** Pieces of a shown line, with each doubtful code marked, for highlighting. */
export function marked(shown: string, codes: readonly string[]): { text: string; code: boolean }[] {
  if (codes.length === 0) return [{ text: shown, code: false }];
  const any = new RegExp(codes.map((c) => codePattern(c).source).join('|'), 'g');
  const out: { text: string; code: boolean }[] = [];
  let at = 0;
  for (const m of shown.matchAll(any)) {
    if (m.index > at) out.push({ text: shown.slice(at, m.index), code: false });
    out.push({ text: m[0], code: true });
    at = m.index + m[0].length;
  }
  if (at < shown.length) out.push({ text: shown.slice(at), code: false });
  return out;
}

/** The page's text with one doubtful code put right wherever it stands: the rest of the page is left as read. */
export function withCode(text: string, code: string, right: string): string {
  return text.replace(codePattern(code), right.trim());
}

/** "1 Jan 2027". */
export const shortDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
