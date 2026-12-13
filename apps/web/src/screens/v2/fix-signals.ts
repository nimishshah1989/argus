import type { BreachReason } from '../../../../../packages/domain/src/analytics/fix-first.js';
import type { EntityRef } from '../../ui/v2/entity-chip.js';
import type { FixCardView } from '../../ui/v2/fix-first.js';
import { searchWith } from './entity/url.js';

/**
 * One "Fix first" candidate, as a screen's adapter wrote it from a `fixFirstBreaches` result (ADR 0069 decision 6).
 * A screen's Fix-first input is a plain list of these: a new figure adds its own signals to the list and the page
 * keeps the three heaviest. `weight` ranks them (hours, as the ADR asks); `breach` says what was broken (`peers` is
 * at least 2× the plant or fleet figure, `trend` is worse than its own last three months), never a target.
 * The action opens a person, machine or cell in the drawer, so it works on whatever page the card is on.
 */
export type FixSignal = Omit<FixCardView, 'action'> & {
  weight: number;
  breach: BreachReason;
  action: { label: string; open: EntityRef };
};

/** The cards a page draws: the three heaviest signals, heaviest first (then id, so the order is stable). */
export function rankSignals(signals: readonly FixSignal[], max = 3): FixSignal[] {
  return [...signals].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)).slice(0, max);
}

/** Each ranked signal as the kit's card, its action a real link that opens the drawer on the page in view. */
export function cardsAt(
  signals: readonly FixSignal[],
  at: { pathname: string; search: string },
): FixCardView[] {
  return rankSignals(signals).map(({ action, weight: _w, breach: _b, ...card }) => ({
    ...card,
    action: { label: action.label, href: `${at.pathname}${searchWith(at.search, action.open)}` },
  }));
}
