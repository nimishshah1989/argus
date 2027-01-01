/** Reads one block of G-code into words. Comments and block numbers are kept apart. */

export interface Block {
  line: number;
  text: string;
  comment?: string;
  /** Letter words in the order written, e.g. [['G', 1], ['X', 85]]. */
  words: [string, number][];
  /** Comma words (Mitsubishi ",R1", ",C2"), keyed by letter. */
  commaWords: Record<string, number>;
  /** Anything that could not be read, for a finding. */
  unread: string[];
}

const WORD = /^(,?)([A-Z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/;

function stripComments(text: string): { body: string; comments: string[] } {
  const comments: string[] = [];
  let body = text.replace(/\(([^)]*)\)/g, (_m, c: string) => {
    comments.push(c.trim());
    return ' ';
  });
  const semi = body.indexOf(';');
  if (semi >= 0) {
    comments.push(body.slice(semi + 1).trim());
    body = body.slice(0, semi);
  }
  return { body: body.toUpperCase().trim(), comments: comments.filter(Boolean) };
}

function readWords(block: Block, body: string): void {
  let rest = body.trimStart();
  while (rest.length) {
    const m = WORD.exec(rest);
    const taken = m ? m[0] : (/^\S+/.exec(rest)?.[0] ?? rest);
    if (!m) block.unread.push(taken);
    else if (m[1]) block.commaWords[m[2]!] = Number(m[3]);
    else if (m[2] !== 'N' && m[2] !== 'O') block.words.push([m[2]!, Number(m[3])]);
    rest = rest.slice(taken.length).trimStart();
  }
}

export function parseBlock(text: string, line: number): Block {
  const { body, comments } = stripComments(text);
  const block: Block = { line, text, words: [], commaWords: {}, unread: [] };
  if (comments.length) block.comment = comments.join(' ');
  // '%' marks the tape ends; '/' is block delete, shown as skipped.
  if (body !== '%' && !body.startsWith('/')) readWords(block, body);
  return block;
}

export function parseProgram(program: string): Block[] {
  return program.split(/\r?\n/).map((text, i) => parseBlock(text, i));
}

/** The last value of a letter in a block, or undefined. */
export function word(block: Block, letter: string): number | undefined {
  let found: number | undefined;
  for (const [l, v] of block.words) if (l === letter) found = v;
  return found;
}

export function codes(block: Block, letter: 'G' | 'M'): number[] {
  return block.words.filter(([l]) => l === letter).map(([, v]) => v);
}
