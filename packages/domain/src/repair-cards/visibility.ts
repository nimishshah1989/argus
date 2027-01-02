import {
  isChecked,
  type AlarmCard,
  type CardLine,
  type CardRole,
  type CardStep,
  type CardStatus,
} from './card.js';

/** A step a person may not do, shown as who to call instead of its text. */
export interface CallStep {
  call: CardRole;
}

export interface VisibleCard {
  code: string;
  title: string;
  page: number | null;
  meaning: string | null;
  conditions: CardLine[];
  steps: (CardStep | CallStep)[];
  blocked: boolean;
  /** Read by machine; no person has checked it yet. */
  unchecked: boolean;
  /** Checked, but not on this machine. */
  notCheckedHere: boolean;
}

/**
 * What one person sees of a card on one machine (ADR 0167): a blocked card gives its title and page; a card read by
 * machine gives its meaning and conditions; steps show only on a checked card, on a machine it was checked on, with
 * every step's safety fields set. A fitter sees an electrician's step as a call.
 */
export function visibleCard(
  card: AlarmCard,
  state: { status: CardStatus; machineIds: readonly string[] },
  viewer: { role: CardRole; machineId: string | null },
): VisibleCard {
  const head = { code: card.code, title: card.title, page: card.page };
  if (state.status === 'blocked') {
    return {
      ...head,
      meaning: null,
      conditions: [],
      steps: [],
      blocked: true,
      unchecked: false,
      notCheckedHere: false,
    };
  }
  const here = viewer.machineId !== null && state.machineIds.includes(viewer.machineId);
  const ready = state.status === 'checked' && here && isChecked(card);
  const steps = ready
    ? card.steps.map((s): CardStep | CallStep =>
        s.role === 'electrician' && viewer.role !== 'electrician' ? { call: 'electrician' } : s,
      )
    : [];
  return {
    ...head,
    meaning: card.meaning,
    conditions: card.conditions,
    steps,
    blocked: false,
    unchecked: state.status !== 'checked',
    notCheckedHere: state.status === 'checked' && !here,
  };
}
