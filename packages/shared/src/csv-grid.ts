/** A file is refused with one sentence a person can act on. */
export interface CsvProblem {
  problem: string;
}

/** One cell and what ends it: a quoted cell may hold commas, line breaks and doubled quotes (RFC 4180). */
const CSV_CELL = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\n|\r|$)/g;

const lineAt = (source: string, at: number): number =>
  source.slice(0, at).split(/\r\n|\n|\r/).length;

/**
 * The rows of a CSV, any line ending. A leading byte-order mark (Excel writes one) is dropped. A quote mark that does
 * not open and close a whole cell refuses the file: read on, it would drop text and shift the cells after it.
 */
export function parseCsv(text: string): string[][] | CsvProblem {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const grid: string[][] = [];
  let row: string[] = [];
  let at = 0;
  for (const match of source.matchAll(CSV_CELL)) {
    const [whole, raw = '', end] = match;
    if (match.index !== at)
      return {
        problem: `Line ${lineAt(source, at)} of the CSV has a quote mark (") that does not open and close a whole cell. Fix that line, or save the file as .xlsx, and upload it again.`,
      };
    at += whole.length;
    // The empty match at the very end: a row is open only when the file ended on a comma.
    if (whole === '') {
      if (row.length > 0) grid.push([...row, '']);
      break;
    }
    row.push(raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw);
    if (end === ',') continue;
    grid.push(row);
    row = [];
    if (end === '') break;
  }
  return grid;
}
