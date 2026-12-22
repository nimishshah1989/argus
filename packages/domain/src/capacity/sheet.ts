import {
  modelKey,
  specFieldOf,
  type SheetProblem,
  type SheetProposal,
  type SpecKey,
} from '@uptimo/shared/machine-specs';

/**
 * Reading a maker's spec sheet (ADR 0280): the PDF's own text, placed where it sits on the page, read on our server
 * with no AI. A table's column for the model is found by its name in a header row; each row's label is matched to a
 * spec the product knows, and the value is the cell under the model's name. Nothing read here is saved: a person
 * confirms each value first. An option's value written after "|" is left out: the standard machine's comes first.
 */

/** One piece of text on a page: its words and where it starts (PDF points, y grows up) and how wide it is. */
export interface PageText {
  text: string;
  x: number;
  y: number;
  width: number;
}

type Row = { y: number; items: PageText[] };

/** The rows of a page, top first: pieces within 3 points of one height are one row, read left to right. */
function rowsOf(page: readonly PageText[]): Row[] {
  const rows: Row[] = [];
  const sorted = page.filter((p) => p.text.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x);
  for (const item of sorted) {
    const row = rows.find((r) => Math.abs(r.y - item.y) <= 3);
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  return rows;
}

const centre = (p: PageText): number => p.x + p.width / 2;

type Column = { y: number; x: number; tolerance: number };

/**
 * Where the model's column is on a page: the header piece (or two neighbouring pieces) spelling its name, with a
 * heading to its left. A title that only names the model (nothing to its left) is not a column.
 */
function columnOf(rows: readonly Row[], key: string): Column | null {
  for (const row of rows) {
    const items = row.items;
    for (let i = 1; i < items.length; i += 1) {
      const one = items[i]!;
      const two = items[i + 1];
      const pair = two && modelKey(one.text + two.text) === key ? two : null;
      if (modelKey(one.text) !== key && !pair) continue;
      const x = pair ? (one.x + pair.x + pair.width) / 2 : centre(one);
      const others = items
        .filter((p) => p !== one && p !== pair)
        .map((p) => Math.abs(centre(p) - x));
      const nearest = others.length > 0 ? Math.min(...others) : 120;
      return { y: row.y, x, tolerance: Math.max(10, Math.min(60, nearest / 2)) };
    }
  }
  return null;
}

/** A label never read as a size or a load: speeds, accuracies, motors and times share the axes' names. */
const NOT_A_SIZE = /rapid|feed|traverse|accura|repeatab|motor|torque|time|speed|power/i;

const RULES: readonly { key: SpecKey; label: RegExp; sizeOnly?: true }[] = [
  { key: 'xTravel', label: /\bx[\s-]*(axis|travel)/i, sizeOnly: true },
  { key: 'yTravel', label: /\by[\s-]*(axis|travel)/i, sizeOnly: true },
  { key: 'zTravel', label: /\bz[\s-]*(axis|travel)/i, sizeOnly: true },
  {
    key: 'tableLength',
    label: /table\s*(size|dimension)|pallet\s*size|working\s*surface/i,
    sizeOnly: true,
  },
  {
    key: 'tableLoad',
    label:
      /table\s*load|load\s*on\s*(the\s*)?(table|pallet)|weight\s*on\s*(the\s*)?(table|pallet)|pallet\s*load/i,
  },
  { key: 'spindleToTable', label: /spindle\s*nose\s*to\s*table/i },
  { key: 'swingDiameter', label: /\bswing\b/i, sizeOnly: true },
  { key: 'turningDiameter', label: /turning\s*dia/i },
  { key: 'turningLength', label: /turning\s*length|between\s*cent/i },
  { key: 'chuckSize', label: /chuck\s*(size|dia)/i },
  { key: 'partWeight', label: /(job|work\s*piece|workpiece|part|component)\s*weight/i },
  { key: 'spindleSpeed', label: /spindle\s*speed/i },
  { key: 'spindleTaper', label: /spindle\s*(bore\s*)?taper/i },
  { key: 'spindlePower', label: /motor\s*power|spindle\s*power/i },
  {
    key: 'toolCount',
    label: /no\.?\s*of\s*tools|tool\s*(nos\.?\s*)?capacity|magazine\s*capacity/i,
  },
  { key: 'toolLength', label: /tool\s*length/i },
  { key: 'machineWeight', label: /machine\s*weight|weight\s*of\s*(the\s*)?machine|net\s*weight/i },
];

/** The numbers in a value, "1,000" read as a thousand. */
function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)].map((m) =>
    Number(m[0].replace(/,/g, '')),
  );
}

type Read = { key: SpecKey; value: number | string };

/** The values one row gives: a table size gives its length and width, a range its top, power its first rating. */
function valuesOf(key: SpecKey, raw: string): Read[] {
  const text = raw.split('|')[0]!.trim();
  if (text === '' || text === '-' || text === '–') return [];
  if (specFieldOf(key).text) return [{ key, value: text.replace(/\s+/g, ' ').slice(0, 40) }];
  const numbers = numbersIn(text).filter((n) => n > 0);
  if (numbers.length === 0) return [];
  if (key === 'tableLength') {
    if (numbers.length < 2) return [];
    const [a, b] = numbers as [number, number];
    return [
      { key: 'tableLength', value: Math.max(a, b) },
      { key: 'tableWidth', value: Math.min(a, b) },
    ];
  }
  if (key === 'spindleToTable') return [{ key, value: Math.max(...numbers) }];
  return [{ key, value: numbers[0]! }];
}

function ruleFor(label: string) {
  return RULES.find((r) => r.label.test(label) && !(r.sizeOnly && NOT_A_SIZE.test(label)));
}

/** The widest gap inside one table row's label (a label column, then a unit column), in points: text further left is not the table. */
const LABEL_GAP = 150;

/** A row's label: the pieces just left of the value, back to the first wide gap (prose beside the table is left out). */
function labelOf(left: readonly PageText[]): string {
  const kept: PageText[] = [];
  for (let i = left.length - 1; i >= 0; i -= 1) {
    const piece = left[i]!;
    const next = kept[0];
    if (next && next.x - (piece.x + piece.width) > LABEL_GAP) break;
    kept.unshift(piece);
  }
  return kept.map((p) => p.text.trim()).join(' ');
}

/** The values one page gives, in page order, under the model's column (or, with no column, the row's last piece). */
function pageReads(rows: readonly Row[], column: Column | null, page: number): SheetProposal[] {
  const out: SheetProposal[] = [];
  for (const row of rows) {
    if (column && row.y >= column.y) continue;
    const inColumn = column
      ? row.items.filter((p) => Math.abs(centre(p) - column.x) <= column.tolerance)
      : row.items.slice(-1);
    const leftEdge = column ? column.x - column.tolerance : (row.items.at(-1)?.x ?? 0);
    const left = row.items.filter((p) => !inColumn.includes(p) && p.x + p.width <= leftEdge);
    // The label next to the value first; the whole row's left side when a wide gap cut the label itself.
    const near = labelOf(left);
    const whole = left.map((p) => p.text.trim()).join(' ');
    const label = ruleFor(near) ? near : whole;
    const rule = ruleFor(label);
    if (!rule || inColumn.length === 0) continue;
    const value = inColumn.map((p) => p.text.trim()).join(' ');
    for (const read of valuesOf(rule.key, value))
      out.push({
        ...read,
        page,
        line: `${label} ${value}`.replace(/\s+/g, ' ').trim().slice(0, 160),
      });
  }
  return out;
}

/**
 * What a sheet says about one model: the first value found for each spec, or why nothing was read. Pages with no
 * text at all are scans; a model named nowhere on the sheet is not guessed at.
 */
export function readSheet(
  pages: readonly (readonly PageText[])[],
  modelName: string,
  aliases: readonly string[] = [],
): { proposals: SheetProposal[]; problem: SheetProblem | null } {
  if (pages.every((page) => page.every((p) => p.text.trim() === '')))
    return { proposals: [], problem: 'scan' };
  const keys = [modelName, ...aliases].map(modelKey).filter((k) => k !== '');
  const named = pages.some((page) =>
    rowsOf(page).some((row) =>
      keys.some((k) => modelKey(row.items.map((p) => p.text).join('')).includes(k)),
    ),
  );
  if (!named) return { proposals: [], problem: 'modelNotFound' };
  const found = new Map<SpecKey, SheetProposal>();
  pages.forEach((page, at) => {
    const rows = rowsOf(page);
    const column = keys.map((k) => columnOf(rows, k)).find((c) => c !== null) ?? null;
    for (const read of pageReads(rows, column, at + 1))
      if (!found.has(read.key)) found.set(read.key, read);
  });
  const proposals = [...found.values()];
  return { proposals, problem: proposals.length === 0 ? 'nothingRead' : null };
}
