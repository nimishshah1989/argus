import {
  CODE_LISTS,
  readFault,
  type CodeKind,
  type FaultReading,
  type PlantRule,
} from '@uptimo/domain/fault-codes';
import type { ReportCodesBody } from '@uptimo/shared';

/** The four codes the technician sees at close-out (ADR 0330). What was done is read from the action, never asked. */
export const SHOWN_KINDS = ['system', 'part', 'fault', 'cause'] as const;
export type ShownKind = (typeof SHOWN_KINDS)[number];

/** What the card holds: the codes the person set, and whether they checked them. */
export interface CodesDraft {
  codes: Partial<Record<CodeKind, string>>;
  confirmed: boolean;
}

export const EMPTY_DRAFT: CodesDraft = { codes: {}, confirmed: false };

const READ_KEY: Record<Exclude<ShownKind, 'cause'>, keyof FaultReading> = {
  system: 'system',
  part: 'item',
  fault: 'fault',
};

/** The app's suggestion for one kind from the report's words, sure or not; a cause is never suggested. */
export function suggestion(
  reading: FaultReading,
  kind: ShownKind,
): { code: string; word: string } | null {
  if (kind === 'cause') return null;
  const read = reading[READ_KEY[kind]];
  return read ? { code: read.code, word: read.word } : null;
}

/**
 * The suggestions for the report's words as they are now, with the plant's approved words first (ADR 0331).
 * Planned maintenance is never coded here.
 */
export function readingOf(
  problem: string,
  action: string,
  rules: readonly PlantRule[] = [],
): FaultReading {
  return readFault(problem, action, { rules });
}

/** Who stands behind one field (ADR 0330 point 7): the colour and word the card shows beside it. */
export type FieldState = 'checked' | 'sure' | 'suggestion' | 'blank';

export function fieldState(draft: CodesDraft, reading: FaultReading, kind: ShownKind): FieldState {
  if (shownCode(draft, reading, kind) === '') return 'blank';
  if (draft.confirmed) return 'checked';
  if (kind === 'cause') return 'suggestion';
  return reading[READ_KEY[kind]]?.sure ? 'sure' : 'suggestion';
}

/** What a field shows: the person's choice once they made one, else the app's suggestion. */
export function shownCode(draft: CodesDraft, reading: FaultReading, kind: ShownKind): string {
  return draft.codes[kind] ?? suggestion(reading, kind)?.code ?? '';
}

/** "Looks right": the suggestions become the person's codes, with any they already changed kept. A cleared field stays '' so the suggestion does not come back. */
export function confirmAll(draft: CodesDraft, reading: FaultReading): CodesDraft {
  const codes: Partial<Record<CodeKind, string>> = {};
  for (const kind of SHOWN_KINDS) {
    codes[kind] = shownCode(draft, reading, kind);
  }
  // What was done is read from the action, never asked; it is kept with the check so the report sends it.
  if (reading.action) codes.action = reading.action.code;
  return { codes, confirmed: true };
}

/** One field changed: everything shown so far counts as checked, the changed one as the person set it. */
export function choose(
  draft: CodesDraft,
  reading: FaultReading,
  kind: ShownKind,
  code: string,
): CodesDraft {
  const next = confirmAll(draft, reading);
  next.codes[kind] = code;
  return next;
}

/**
 * The report's `codes`: only once the person checked them, with what was done read from the action beside them.
 * Not checked, nothing is sent and the server keeps only the codes it is sure of.
 */
export function codesBody(draft: CodesDraft, reading: FaultReading): ReportCodesBody | undefined {
  if (!draft.confirmed) return undefined;
  const body: ReportCodesBody = Object.fromEntries(
    Object.entries(draft.codes).filter(([, code]) => code !== ''),
  );
  if (Object.keys(body).length === 0) return undefined;
  if (body.action === undefined && reading.action) body.action = reading.action.code;
  return body;
}

/** The codes of one kind, in the list's order, each once. */
export function codesOfKind(kind: ShownKind): string[] {
  return [...new Set(CODE_LISTS[kind].map((entry) => entry.code))];
}
