import type { Role } from '../types.js';

/**
 * The access map (ADR 0130). A capability is one thing a login may see or do; the list is the product's own and is
 * fixed here, because each one is a check somewhere in the server. What a plant decides is which role holds which
 * capability: its admin edits that on the Access screen, and the answer travels with every request as `grants`.
 *
 * `level` is what the admin's grid shows per module: `view` capabilities only read, `edit` ones change something.
 * "View" on a module ticks every view capability in it, "Edit" ticks all of them.
 */
export const CAPABILITIES = {
  // Breakdowns and jobs
  'tickets.raise': { module: 'tickets', level: 'edit' },
  'tickets.cancel_own': { module: 'tickets', level: 'edit' },
  'tickets.cancel_any': { module: 'tickets', level: 'edit' },
  'tickets.work': { module: 'tickets', level: 'edit' },
  'tickets.close_own': { module: 'tickets', level: 'edit' },
  'tickets.close_any': { module: 'tickets', level: 'edit' },
  'tickets.late_report': { module: 'tickets', level: 'edit' },
  'tickets.acknowledge': { module: 'tickets', level: 'edit' },
  'tickets.assign': { module: 'tickets', level: 'edit' },
  'tickets.acknowledge_escalation': { module: 'tickets', level: 'edit' },
  'tickets.handback_own': { module: 'tickets', level: 'edit' },
  'tickets.handback_any': { module: 'tickets', level: 'edit' },
  'tickets.restore': { module: 'tickets', level: 'edit' },
  'tickets.correct': { module: 'tickets', level: 'edit' },
  'tickets.need_report_all': { module: 'tickets', level: 'view' },
  'tickets.diagnosis': { module: 'tickets', level: 'view' },
  // Reports
  'reports.day_own': { module: 'reports', level: 'view' },
  'reports.day_anyone': { module: 'reports', level: 'view' },
  'reports.day_team': { module: 'reports', level: 'view' },
  'reports.breakdown_pdf_own': { module: 'reports', level: 'view' },
  'reports.breakdown_pdf_all': { module: 'reports', level: 'view' },
  // Live board
  'board.view': { module: 'board', level: 'view' },
  'board.view_if_floor_on': { module: 'board', level: 'view' },
  // Analytics and money
  'analytics.view': { module: 'analytics', level: 'view' },
  'money.view': { module: 'money', level: 'view' },
  // Settings
  'settings.lists': { module: 'settings', level: 'edit' },
  'settings.sla': { module: 'settings', level: 'edit' },
  'settings.failed_jobs': { module: 'settings', level: 'edit' },
  // Fill the company's setup lists: the setup sheet, the workbook and each list's upload (ADR 0365). Never logins or access.
  'setup.fill': { module: 'settings', level: 'edit' },
  // People and access
  'people.manage': { module: 'people', level: 'edit' },
  'people.support_access': { module: 'people', level: 'edit' },
  'people.access_map': { module: 'people', level: 'edit' },
  // AI
  'ai.settings': { module: 'ai', level: 'edit' },
  // Dashboards (ADR 0121): a person's own, and the ones shared with their role
  'dashboards.use': { module: 'dashboards', level: 'edit' },
  // Planned PM (ADR 0095)
  'pm.view': { module: 'pm', level: 'view' },
  'pm.answer': { module: 'pm', level: 'edit' },
  'pm.plan': { module: 'pm', level: 'edit' },
  'pm.start': { module: 'pm', level: 'edit' },
  // The owner's side of an assigned Action Center item (ADR 0111)
  'actions.mine': { module: 'actions', level: 'edit' },
  'actions.board': { module: 'actions', level: 'view' },
  // Speaking a report in the worker's own language (ADR 0105)
  'voice.use': { module: 'voice', level: 'edit' },
  // Machine manuals (ADR 0165): asking a question of them, and uploading or replacing them
  'manuals.ask': { module: 'manuals', level: 'edit' },
  'manuals.manage': { module: 'manuals', level: 'edit' },
  // The emergency button (ADR 0185): raise one, answer "I'm going", close one and see the log, set the chain
  'emergency.raise': { module: 'emergency', level: 'edit' },
  'emergency.respond': { module: 'emergency', level: 'edit' },
  'emergency.close': { module: 'emergency', level: 'edit' },
  'emergency.settings': { module: 'emergency', level: 'edit' },
  // Floor Mode phones (ADR 0340): see the live page, a person's log and the Excel; link phones, add notes, code screens;
  // set the rules and make a new code key
  'floor.view': { module: 'floor', level: 'view' },
  'floor.manage': { module: 'floor', level: 'edit' },
  'floor.settings': { module: 'floor', level: 'edit' },
  // Travel claims (ADR 0420): log one's own trips; see the team's claims and sign them; set the rates per km
  'travel.log': { module: 'travel', level: 'edit' },
  'travel.team': { module: 'travel', level: 'view' },
  'travel.rates': { module: 'travel', level: 'edit' },
  // The header search
  'search.use': { module: 'search', level: 'view' },
  // Spares (ADR 0090)
  'spares.view': { module: 'spares', level: 'view' },
  'spares.issue': { module: 'spares', level: 'edit' },
  'spares.manage': { module: 'spares', level: 'edit' },
  // Manpower planner (ADR 0100)
  'planner.view': { module: 'planner', level: 'view' },
  'planner.edit': { module: 'planner', level: 'edit' },
  'planner.approve': { module: 'planner', level: 'edit' },
  'planner.setup': { module: 'planner', level: 'edit' },
  // Conversation (ADR 0125): talk in rooms and one-to-one; make rooms and manage who is in them
  'conversation.use': { module: 'conversation', level: 'edit' },
  'conversation.manage': { module: 'conversation', level: 'edit' },
  // Audit trail
  'audit.read': { module: 'audit', level: 'view' },
  'audit.export': { module: 'audit', level: 'edit' },
} as const satisfies Record<string, { module: string; level: 'view' | 'edit' }>;

export type Capability = keyof typeof CAPABILITIES;
export type AccessModule = (typeof CAPABILITIES)[Capability]['module'];
export type AccessLevel = 'none' | 'view' | 'edit' | 'custom';

export const CAPABILITY_KEYS = Object.keys(CAPABILITIES) as Capability[];

/** The modules in the order the grid shows them. */
export const ACCESS_MODULES: readonly AccessModule[] = [
  'tickets',
  'reports',
  'board',
  'analytics',
  'money',
  'settings',
  'people',
  'ai',
  'pm',
  'actions',
  'voice',
  'manuals',
  'emergency',
  'floor',
  'travel',
  'search',
  'spares',
  'planner',
  'dashboards',
  'conversation',
  'audit',
];

export function isCapability(key: string): key is Capability {
  return Object.hasOwn(CAPABILITIES, key);
}

export const capabilitiesOf = (module: AccessModule): Capability[] =>
  CAPABILITY_KEYS.filter((key) => CAPABILITIES[key].module === module);

const ALL_ROLES: readonly Role[] = [
  'operator',
  'technician',
  'supervisor',
  'head',
  'plant_head',
  'admin',
  'board',
];

/** Who holds each capability before a plant changes anything: DOMAIN §3, cell for cell. */
const HOLDERS: Record<Capability, readonly Role[]> = {
  'tickets.raise': ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'tickets.cancel_own': ['operator'],
  'tickets.cancel_any': ['technician', 'supervisor', 'head', 'admin'],
  'tickets.work': ['technician', 'supervisor', 'head', 'admin'],
  'tickets.close_own': ['technician'],
  'tickets.close_any': ['supervisor', 'head', 'admin'],
  'tickets.late_report': ['technician', 'supervisor', 'head', 'admin'],
  'tickets.acknowledge': ['technician', 'supervisor', 'head', 'plant_head'],
  // ADR 0162: name who should take a ticket, from its chat; supervisors and above (Nimish, 15 Dec)
  'tickets.assign': ['supervisor', 'head', 'admin'],
  // the level a role answers up to stays with its base (escalation.ts); this is whether it answers at all
  'tickets.acknowledge_escalation': ['technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'tickets.handback_own': ['operator'],
  'tickets.handback_any': ['supervisor', 'head', 'plant_head', 'admin'],
  'tickets.restore': ['admin'],
  'tickets.correct': ['admin'],
  'tickets.need_report_all': ['supervisor', 'head', 'admin'],
  'tickets.diagnosis': ['supervisor', 'head', 'plant_head', 'admin'],
  'reports.day_own': ['technician'],
  'reports.day_anyone': ['supervisor', 'head', 'admin'],
  'reports.day_team': ['supervisor', 'head', 'plant_head', 'admin'],
  'reports.breakdown_pdf_own': ['operator'],
  'reports.breakdown_pdf_all': ['technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'board.view': ['technician', 'supervisor', 'head', 'plant_head', 'admin', 'board'],
  'board.view_if_floor_on': ['operator'],
  'analytics.view': ['supervisor', 'head', 'plant_head', 'admin'],
  'money.view': ['head', 'plant_head', 'admin'],
  'settings.lists': ['head', 'admin'],
  'settings.sla': ['head', 'admin'],
  'settings.failed_jobs': ['head', 'admin'],
  'setup.fill': ['admin'],
  'people.manage': ['admin'],
  'people.support_access': ['admin'],
  'people.access_map': ['admin'],
  'ai.settings': ['admin'],
  'dashboards.use': ALL_ROLES,
  'pm.view': ['technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'pm.answer': ['supervisor', 'plant_head', 'admin'],
  'pm.plan': ['head', 'admin'],
  'pm.start': ['technician', 'head', 'admin'],
  'actions.mine': ALL_ROLES,
  // The Desk's Actions board (ADR 0350): what the Action Center asks of the plant, without the rest of Analytics.
  'actions.board': ['supervisor', 'head', 'plant_head', 'admin'],
  'voice.use': ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'manuals.ask': ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'manuals.manage': ['head', 'admin'],
  // Every login may raise one, the wall board too: in an emergency the nearest screen is the right one.
  'emergency.raise': ALL_ROLES,
  'emergency.respond': ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'emergency.close': ['supervisor', 'head', 'plant_head', 'admin'],
  'emergency.settings': ['plant_head', 'admin'],
  // Supervisors see who is off, on break or silent, never which apps (the phone sends none); HR and security get these
  // through a role the plant makes on the Access screen.
  'floor.view': ['supervisor', 'head', 'plant_head', 'admin'],
  'floor.manage': ['head', 'plant_head', 'admin'],
  'floor.settings': ['plant_head', 'admin'],
  // Anyone with a Desk login may go out on work; who signs a claim is the company's approval steps (ADR 0430).
  'travel.log': ['technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'travel.team': ['supervisor', 'head', 'plant_head', 'admin'],
  'travel.rates': ['head', 'admin'],
  'search.use': ALL_ROLES,
  'spares.view': ['technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'spares.issue': ['technician', 'supervisor', 'head', 'admin'],
  'spares.manage': ['supervisor', 'head', 'admin'],
  'planner.view': ['supervisor', 'head', 'plant_head', 'admin'],
  'planner.edit': ['supervisor', 'head', 'admin'],
  'planner.approve': ['head', 'plant_head', 'admin'],
  'planner.setup': ['head', 'admin'],
  'conversation.use': ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin'],
  'conversation.manage': ['admin'],
  'audit.read': ['head', 'admin'],
  'audit.export': ['admin'],
};

/** The built-in roles' capabilities: what a plant starts with, and what "Reset to default" restores. */
export const DEFAULT_GRANTS: Readonly<Record<Role, readonly Capability[]>> = Object.fromEntries(
  ALL_ROLES.map((role) => [role, CAPABILITY_KEYS.filter((key) => HOLDERS[key].includes(role))]),
) as Record<Role, Capability[]>;

/**
 * What an admin can never take from the admin role, so a plant cannot lock itself out of its own access map
 * or its logins.
 */
export const ADMIN_FLOOR: readonly Capability[] = ['people.manage', 'people.access_map'];

/** Whoever is asking: a role, and the capabilities its plant gave it when they differ from the built-in ones. */
export interface Grantee {
  role: Role;
  grants?: readonly string[] | null;
}

/** The one question every permission check asks. */
export function has(ctx: Grantee, capability: Capability): boolean {
  const held: readonly string[] = ctx.grants ?? DEFAULT_GRANTS[ctx.role] ?? [];
  return held.includes(capability);
}

/** What the grid shows for one module of one role. */
export function levelOf(grants: readonly string[], module: AccessModule): AccessLevel {
  const all = capabilitiesOf(module);
  const views = all.filter((key) => CAPABILITIES[key].level === 'view');
  const held = all.filter((key) => grants.includes(key));
  if (held.length === 0) return 'none';
  // a module where every capability is a "see" one (Money, Analytics) tops out at View: there is no Edit to hold
  const onlyViews = held.length === views.length && held.every((key) => views.includes(key));
  if (onlyViews) return 'view';
  return held.length === all.length ? 'edit' : 'custom';
}

/** The capabilities a level stands for in a module; a module with nothing to read has no "view". */
export function grantsFor(module: AccessModule, level: 'none' | 'view' | 'edit'): Capability[] {
  if (level === 'none') return [];
  const all = capabilitiesOf(module);
  return level === 'edit' ? all : all.filter((key) => CAPABILITIES[key].level === 'view');
}

/** A role's grants with one module set to a level, the other modules untouched. */
export function withLevel(
  grants: readonly string[],
  module: AccessModule,
  level: 'none' | 'view' | 'edit',
): Capability[] {
  const others = grants.filter(isCapability).filter((key) => CAPABILITIES[key].module !== module);
  const next = new Set<Capability>([...others, ...grantsFor(module, level)]);
  return CAPABILITY_KEYS.filter((key) => next.has(key));
}

/** Unknown keys dropped, duplicates removed, catalogue order. */
export function cleanGrants(keys: readonly string[]): Capability[] {
  const wanted = new Set(keys);
  return CAPABILITY_KEYS.filter((key) => wanted.has(key));
}
