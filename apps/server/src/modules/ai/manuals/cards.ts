/**
 * Repair cards for a manual's alarm rows (ADR 0167): built when the rows are cut, blocked while a code on the page is
 * unsure or the row is withheld, and a person's checks kept when a row is cut again with the same card.
 */
import {
  blockReasons,
  cardFromAlarm,
  isChecked,
  type AlarmCard,
  type BlockReason,
  type CardRole,
  type CardStatus,
  type PowerState,
} from '@uptimo/domain/repair-cards';
import { alarmParts, wordShare } from '@uptimo/shared/manual-text';
import type { LibraryChunk } from './library.js';

export interface ChunkCard {
  card: AlarmCard | null;
  status: CardStatus;
  blocked: BlockReason[];
  machineIds: string[];
  checkedBy: string | null;
  checkedAt: string | null;
}

/** A card a person checked before the rows were cut again. */
export interface CheckedBefore {
  code: string;
  card: AlarmCard;
  machineIds: string[];
  checkedBy: string | null;
  checkedAt: string | null;
}

/** Below this share of real words a row with no cause and no steps is a garbled scan, not an alarm (as shownRows). */
export const MIN_WORDS = 0.45;

const NONE: ChunkCard = {
  card: null,
  status: 'read',
  blocked: [],
  machineIds: [],
  checkedBy: null,
  checkedAt: null,
};

/** JSON with keys in one order: a card read back from jsonb has its keys reordered. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v !== null && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([k, x]) => [k, sorted(x)]),
        )
      : v;

/** A card's words and signals without its page or what a person set on its steps, to tell whether two cards say the same. */
const words = (card: AlarmCard): string =>
  JSON.stringify(
    sorted({
      ...card,
      page: null,
      steps: card.steps.map((s) => ({ ...s, power: null, role: null, hazard: null })),
    }),
  );

/**
 * The card for one cut row: none for a passage or signal row, an alarm row the reader could not split, or a garbled row with only a title. A card
 * whose words match one a person checked before takes that card's safety settings and machines; anything new starts
 * unchecked. A blocked card is never checked, whatever was checked before.
 */
export function cardOf(
  chunk: Pick<LibraryChunk, 'kind' | 'code' | 'body' | 'page' | 'restricted'>,
  unsure: readonly string[],
  before: readonly CheckedBefore[] = [],
): ChunkCard {
  if (chunk.kind !== 'alarm') return NONE;
  const row = alarmParts(chunk.body);
  if (!row) return NONE;
  if (row.cause === null && row.steps.length === 0 && wordShare(chunk.body) < MIN_WORDS)
    return NONE;
  const fresh = cardFromAlarm(row, { page: chunk.page });
  const blocked = blockReasons(fresh, { unsure, restricted: chunk.restricted });
  if (blocked.length > 0) return { ...NONE, card: fresh, status: 'blocked', blocked };
  const same = before.find((b) => b.code === fresh.code && words(b.card) === words(fresh));
  if (same && isChecked(same.card) && same.checkedAt !== null)
    return {
      card: { ...same.card, page: fresh.page },
      status: 'checked',
      blocked: [],
      machineIds: same.machineIds,
      checkedBy: same.checkedBy,
      checkedAt: same.checkedAt,
    };
  return { ...NONE, card: fresh };
}

/**
 * The card with a person's safety settings on its steps, in order; null when the check does not name every step
 * exactly once (a card read again since the screen opened has different steps).
 */
export function withCheck(
  card: AlarmCard,
  steps: readonly { power: PowerState; role: CardRole; hazard: string }[],
): AlarmCard | null {
  if (steps.length !== card.steps.length) return null;
  const checked = {
    ...card,
    steps: card.steps.map((s, i) => ({
      ...s,
      power: steps[i]!.power,
      role: steps[i]!.role,
      hazard: steps[i]!.hazard.trim(),
    })),
  };
  return isChecked(checked) ? checked : null;
}
