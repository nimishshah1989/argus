import type {
  ActionCenterBoardReply,
  BoardNudgeReply,
  NudgeSeverity,
  NudgeStatus,
} from '@uptimo/shared';
import { byStake, type InboxItem, type Tone } from '@uptimo/shared/issues-first';
import type { DecisionData, DecisionKind } from '../../../ui/v2/domain/decision-row.js';
import { fill } from '../../../i18n/fill.js';
import { rupees } from '../../../ui/v2/format.js';
import { stakeText, type FocusAction } from '../../analytics/team-focus-actions.js';
import { nudgeRef, plainTitle, type Names } from '../action-center/text.js';
import { KIND_OF } from '../team-focus/adapter.js';
import { entityHref } from '../entity/href.js';
import { machineChip, type Translate } from '../figures/read.js';
import { screenHref } from '../destinations.js';
import type { PlantMachine } from './model.js';

/**
 * Today's one action inbox (ADR 0072 decision 3): the Action Center's nudges and Team Focus' actions of the month as
 * `InboxItem`s, in one list ranked by stake. Pure: replies and words go in, items come out. Nothing here sizes an item
 * the source did not size: a nudge has no hours or rupees, so its size stays null and it ranks after sized items.
 */

/** A nudge's priority as a tone. Good news (`info`) is not an action, so it stays on the Action Center only. */
const NUDGE_TONE: Record<Exclude<NudgeSeverity, 'info'>, Tone> = {
  high: 'loss',
  med: 'risk',
  low: 'plan',
};

const NUDGE_STATUS: Record<NudgeStatus, InboxItem['status']> = {
  open: 'open',
  ack: 'acknowledged',
  snoozed: 'snoozed',
  resolved: 'resolved',
};

/** A Team Focus status as an inbox status: in progress reads as acknowledged, done and skipped as resolved. */
const FOCUS_STATUS: Record<string, InboxItem['status']> = {
  open: 'open',
  prog: 'acknowledged',
  done: 'resolved',
  skip: 'resolved',
};

const LANE_TONE: Record<DecisionKind, Tone> = {
  decide: 'decide',
  fix: 'loss',
  inspect: 'risk',
  plan: 'plan',
};

/** Only what the nudge text needs: a code for a machine id; no chips are built here. */
function namesOf(machines: readonly PlantMachine[], dash: string): Names {
  const byId = new Map(machines.map((m) => [m.id, m.code]));
  return {
    codeOf: (id) => byId.get(id) ?? null,
    machine: (code) => machineChip(code),
    person: () => null,
    cell: (name) => ({ kind: 'cell', id: name, label: name }),
    dash,
  };
}

/**
 * Every nudge on the Action Center board except good news, as inbox items. The machine ids become codes and the
 * address carries the nudge's ref, never its engine key (which holds database ids). A missing board is no items.
 */
export function nudgeItems(
  board: ActionCenterBoardReply | null,
  machines: readonly PlantMachine[],
  t: Translate,
): InboxItem[] {
  const names = namesOf(machines, t('v2m.none'));
  const nudges: readonly BoardNudgeReply[] = board?.nudges ?? [];
  return nudges.flatMap((nudge): InboxItem[] => {
    if (nudge.sev === 'info') return [];
    const ref = nudgeRef(nudge.key, names.codeOf);
    const codes = nudge.machines.flatMap((id) => names.codeOf(id) ?? []);
    return [
      {
        id: `nudge:${ref}`,
        kind: 'nudge',
        tone: NUDGE_TONE[nudge.sev],
        entities: codes.map((code) => ({ kind: 'machine' as const, id: code })),
        title: plainTitle(nudge.title, nudge.machines, names),
        why: t(`analytics.actionCenter.rule.${nudge.rule}`),
        size: { hoursMonth: null, rupeesYear: null },
        action: {
          label: t('v2d.strip.ac.open'),
          to: entityHref({ kind: 'decision', id: ref }),
        },
        owner: nudge.ack?.owner ? nudge.ack.owner : null,
        status: NUDGE_STATUS[nudge.status],
        source: 'action-center',
      },
    ];
  });
}

/**
 * Team Focus' actions of the month (with the team's saved notes already laid over them) as inbox items: an open action
 * nobody owns is `unowned-action`, one that is owned is a `decision`, and the record's own gaps (lane E) are
 * `data-gap`, which the inbox puts last. The stake is the engine's hours a month; there is no rupee figure for it.
 */
export function focusItems(actions: readonly FocusAction[], t: Translate): InboxItem[] {
  return actions.map((action): InboxItem => {
    const status = FOCUS_STATUS[action.status] ?? 'open';
    const kind =
      action.lane === 'E' ? 'data-gap' : action.owner === '' ? 'unowned-action' : 'decision';
    return {
      id: `focus:${action.key}`,
      kind,
      tone: LANE_TONE[KIND_OF[action.lane]],
      entities: action.machine === null ? [] : [{ kind: 'machine', id: action.machine }],
      title: action.title,
      why: t(`analytics.teamFocus.hint.${action.lane}`),
      size: { hoursMonth: action.stake, rupeesYear: null },
      action: {
        label: t('v2d.tf.open'),
        to: `${screenHref('team-focus')}&drawer=decision:${encodeURIComponent(action.key)}`,
      },
      owner: action.owner === '' ? null : action.owner,
      status,
      source: 'team-focus',
    };
  });
}

/** Today's order: `byStake`, except that records to fix (`data-gap`) always come after every action. */
export function byInbox(a: InboxItem, b: InboxItem): number {
  const gap = (x: InboxItem) => (x.kind === 'data-gap' ? 1 : 0);
  return gap(a) - gap(b) || byStake(a, b);
}

/**
 * The seam: the page's own items plus any `extra` items (the server's `GET /api/v1/analytics/insights` `inbox`, when
 * it lands), one list in Today's order. An id seen twice keeps its first item, so the page's own items win over a
 * server item with the same id.
 */
export function inboxOf(own: readonly InboxItem[], extra: readonly InboxItem[] = []): InboxItem[] {
  const seen = new Set<string>();
  return [...own, ...extra]
    .filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)))
    .sort(byInbox);
}

/** How many items carry each status, for the filter. */
export function statusCounts(items: readonly InboxItem[]): Record<InboxItem['status'], number> {
  const counts = { open: 0, acknowledged: 0, snoozed: 0, resolved: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

const TONE_KIND: Record<Tone, DecisionKind> = {
  loss: 'fix',
  risk: 'inspect',
  decide: 'decide',
  plan: 'plan',
  gain: 'plan',
};

/**
 * One inbox item as the kit's decision row: its kind as the pill, its machines as chips, its size as printed, and its
 * one action. An unknown size prints nothing rather than a zero.
 */
export function rowOf(item: InboxItem, t: Translate): DecisionData {
  const why = item.why === '' ? [] : [[{ text: item.why }]];
  const { hoursMonth, rupeesYear } = item.size;
  return {
    id: item.id,
    kind: TONE_KIND[item.tone],
    kindLabel: t(`v2d.inbox.kind.${item.kind}`),
    // The chip shows a machine, cell, person or decision; a ticket opens on the desk and has no chip.
    codes: item.entities.flatMap((e): DecisionData['codes'] =>
      e.kind === 'machine'
        ? [machineChip(e.id)]
        : e.kind === 'ticket'
          ? []
          : [{ kind: e.kind, id: e.id, label: e.id }],
    ),
    title: item.title,
    keys:
      item.status === 'open' ? [] : [{ text: t(`v2d.inbox.status.${item.status}`), tone: 'plan' }],
    why,
    detail: why,
    hours:
      hoursMonth === null ? '' : fill(t('v2d.inbox.hoursMonth'), { hours: stakeText(hoursMonth) }),
    money: rupeesYear === null ? '' : fill(t('v2d.inbox.perYear'), { money: rupees(rupeesYear) }),
    days: [],
    stripLabel: '',
    action: item.action.label,
    doneText: item.action.label,
    owner: [{ text: item.owner ?? t('v2tf.ownerNone') }],
    decided: false,
  };
}
