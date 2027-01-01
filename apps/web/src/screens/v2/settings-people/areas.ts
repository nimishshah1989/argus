import { CAPABILITY_KEYS, type Capability } from '@uptimo/domain';

/**
 * The four access switches of the People page (S81, Bhaven's call 29 Dec): Floor, Desk, Analytics, Settings. Each
 * area is a master switch over a few plain sub-rights, and each sub-right stands for the server's own capabilities
 * (ADR 0130). Nothing here is a new right: switching a sub-right on or off adds or takes exactly its capabilities and
 * leaves every other one as it was, so a role that holds an odd mix keeps it until someone changes that sub-right.
 */
export const AREAS = {
  floor: {
    raise: ['tickets.raise', 'voice.use'],
    sos: ['emergency.respond'],
    board: ['board.view'],
    manual: ['manuals.ask'],
    // chat is on the Floor too (/floor/chat), and operators hold it today, so it sits with the Floor
    chat: ['conversation.use'],
  },
  desk: {
    work: [
      'tickets.work',
      'tickets.late_report',
      'tickets.acknowledge',
      'tickets.acknowledge_escalation',
      'pm.view',
      'pm.start',
      'reports.breakdown_pdf_all',
    ],
    spares: ['spares.view', 'spares.issue'],
    assign: [
      'tickets.assign',
      'tickets.cancel_any',
      'tickets.handback_any',
      'tickets.need_report_all',
      'reports.day_anyone',
      'reports.day_team',
      'pm.answer',
    ],
    actions: ['actions.board'],
    closeAny: ['tickets.close_any', 'emergency.close'],
    correct: ['tickets.restore', 'tickets.correct'],
    travel: ['travel.log'],
    travelTeam: ['travel.team'],
  },
  analytics: {
    // backticks: the screens' catalogue-key scan reads any quoted 'analytics.*' as a word to translate
    figures: [`analytics.view`],
    money: ['money.view'],
    planner: ['planner.view', 'planner.edit', 'planner.approve'],
    diagnosis: ['tickets.diagnosis'],
    phones: ['floor.view', 'floor.manage'],
  },
  settings: {
    people: ['people.manage', 'people.support_access', 'people.access_map'],
    lists: ['settings.lists', 'settings.sla', 'settings.failed_jobs', 'setup.fill', 'travel.rates'],
    pm: ['pm.plan', 'planner.setup'],
    spares: ['spares.manage', 'manuals.manage'],
    records: ['audit.read', 'audit.export'],
    rules: ['ai.settings', 'emergency.settings', 'floor.settings', 'conversation.manage'],
  },
} as const satisfies Record<string, Record<string, readonly Capability[]>>;

/**
 * Rights on no switch, kept exactly as each role holds them: what every login has (search, its own actions,
 * dashboards, the SOS button) and the "own only" rights a role gets in place of the "anyone's" ones (an operator
 * cancels their own report, a technician closes their own ticket). Putting them on a switch would read every role
 * above as "Part" for lacking a right it covers another way.
 */
export const ALWAYS: readonly Capability[] = [
  'search.use',
  'actions.mine',
  'dashboards.use',
  'emergency.raise',
  'tickets.cancel_own',
  'tickets.handback_own',
  'reports.breakdown_pdf_own',
  'tickets.close_own',
  'reports.day_own',
  'board.view_if_floor_on',
];

export type AreaId = keyof typeof AREAS;
export const AREA_IDS = Object.keys(AREAS) as AreaId[];
export type SwitchState = 'on' | 'part' | 'off';

export const subsOf = (area: AreaId): string[] => Object.keys(AREAS[area]);
const capsOfSub = (area: AreaId, sub: string): readonly Capability[] =>
  (AREAS[area] as Record<string, readonly Capability[]>)[sub] ?? [];
export const capsOfArea = (area: AreaId): Capability[] =>
  subsOf(area).flatMap((sub) => capsOfSub(area, sub));

function stateOf(held: ReadonlySet<string>, caps: readonly string[]): SwitchState {
  const n = caps.filter((cap) => held.has(cap)).length;
  if (n === 0) return 'off';
  return n === caps.length ? 'on' : 'part';
}

/** One sub-right: on when every capability under it is held, part when some are. */
export const subState = (grants: readonly string[], area: AreaId, sub: string): SwitchState =>
  stateOf(new Set(grants), capsOfSub(area, sub));

/** The master switch: on when the whole area is held, off when none of it is, part otherwise. */
export const areaState = (grants: readonly string[], area: AreaId): SwitchState =>
  stateOf(new Set(grants), capsOfArea(area));

/** Grants in the server's own order, so two equal sets compare equal. */
const ordered = (held: ReadonlySet<string>): string[] =>
  CAPABILITY_KEYS.filter((key) => held.has(key));

function withCaps(
  grants: readonly string[],
  caps: readonly string[],
  on: boolean,
  keep: readonly string[],
) {
  const held = new Set(grants);
  for (const cap of caps)
    if (on) held.add(cap);
    else if (!keep.includes(cap)) held.delete(cap);
  return ordered(held);
}

/** A sub-right switched on or off; `keep` is what can never be taken (the admin floor on an admin). */
export const withSub = (
  grants: readonly string[],
  at: { area: AreaId; sub: string },
  on: boolean,
  keep: readonly string[] = [],
): string[] => withCaps(grants, capsOfSub(at.area, at.sub), on, keep);

/** The master switch: on gives every sub-right of the area, off takes them all. */
export const withArea = (
  grants: readonly string[],
  area: AreaId,
  on: boolean,
  keep: readonly string[] = [],
): string[] => withCaps(grants, capsOfArea(area), on, keep);

/** Two grant lists hold the same capabilities. */
export function sameGrants(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  return left.size === new Set(b).size && b.every((cap) => left.has(cap));
}

/** The sub-rights whose state differs between two grant lists, as `area.sub`, for the "what changes" line. */
export function changedSubs(before: readonly string[], after: readonly string[]): string[] {
  return AREA_IDS.flatMap((area) =>
    subsOf(area)
      .filter((sub) => subState(before, area, sub) !== subState(after, area, sub))
      .map((sub) => `${area}.${sub}`),
  );
}
