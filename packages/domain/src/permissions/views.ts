import type { ActorContext } from '../types.js';
import { has, type Grantee } from './capabilities.js';

export function canDayReport(ctx: ActorContext): boolean {
  // own only is enforced by the query, not this gate
  return (
    has(ctx, 'reports.day_own') || has(ctx, 'reports.day_anyone') || has(ctx, 'reports.day_team')
  );
}

/** The team day report (DOMAIN §3): the plant head's view, and an option for supervisors, heads and admins. */
export function canTeamDayReport(ctx: ActorContext): boolean {
  return has(ctx, 'reports.day_team');
}

/**
 * Whose day a login may ask for: `team_only` is the plant head's view (the team, never one person), `own_only` the
 * technician's, `anyone` the rest. Null when the day report is not theirs at all.
 */
export function dayReportReach(ctx: Grantee): 'anyone' | 'own_only' | 'team_only' | null {
  if (has(ctx, 'reports.day_anyone')) return 'anyone';
  if (has(ctx, 'reports.day_own')) return 'own_only';
  return has(ctx, 'reports.day_team') ? 'team_only' : null;
}

export function canLiveBoard(ctx: ActorContext, floorLive: boolean): boolean {
  return has(ctx, 'board.view') || (floorLive && has(ctx, 'board.view_if_floor_on'));
}

export function canMoney(ctx: ActorContext): boolean {
  return has(ctx, 'money.view');
}

export function canAnalytics(ctx: ActorContext): boolean {
  return has(ctx, 'analytics.view');
}

/**
 * Who sees and answers the Desk's Actions board (ADR 0350): the Action Center's nudges and Team Focus' actions, read
 * and handed out. Its own right, so a level can keep it with Analytics off; Analytics still carries it, as it always
 * did through the Action Center.
 */
export function canActionsBoard(ctx: ActorContext): boolean {
  return has(ctx, 'actions.board') || has(ctx, 'analytics.view');
}

/** Who sees every login's closed-without-report tickets; everyone else sees their own (DOMAIN §3). */
export function seesAllNeedReport(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'tickets.need_report_all');
}

/**
 * Who sees the AI diagnosis on a breakdown: supervisors, heads, the plant head and admin (DATA-MAP §8 question 22;
 * the plant head added by Nimish's S29 approval, 13 Dec 2026). The technician working it waits for that question.
 */
export function canSeeDiagnosis(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'tickets.diagnosis');
}

/** Who may ask a machine's manual a question (ADR 0165): everyone on the floor and at the desk, not the board login. */
export function canAskManual(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'manuals.ask');
}

/** Who uploads and replaces machine manuals (ADR 0165): the maintenance head and admin. */
export function canManageManuals(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'manuals.manage');
}

/** Who may raise an emergency (ADR 0185): every login, the wall board included. */
export function canRaiseEmergency(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'emergency.raise');
}

/** Who may answer "I'm going" to an emergency (ADR 0185): every person's login, not the wall board. */
export function canRespondEmergency(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'emergency.respond');
}

/**
 * Who may close an emergency and read the log (ADR 0185): supervisors and above. A safety officer named in the
 * plant's chain may close one too, whatever their role; the server checks that, as it needs the setting.
 */
export function canCloseEmergency(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'emergency.close');
}

/** Who sets the emergency chain (ADR 0185): the plant head and the admin. */
export function canSetEmergencyChain(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'emergency.settings');
}

/** Floor Mode (ADR 0340): the live page, a person's log and the Excel. */
export function canViewFloorPhones(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'floor.view');
}

/** Floor Mode: link and unlink phones, add notes, make code screens. */
export function canManageFloorPhones(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'floor.manage');
}

/** Floor Mode: the rules and the code key. */
export function canSetFloorRules(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'floor.settings');
}

/** Travel claims (ADR 0420): log one's own trips and send the month. */
export function canLogTravel(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'travel.log');
}

/** Travel claims: the team's months, each person's claim, the Excel; signing also needs the step's role. */
export function canSeeTeamTravel(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'travel.team');
}

/** Travel claims: the company's rates per km. */
export function canSetTravelRates(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'travel.rates');
}

/** What a login's header search looks through. */
export interface SearchScope {
  machines: boolean;
  tickets: boolean;
  people: boolean;
}

/**
 * Who may search for what (DOMAIN §3). Machines and tickets are what everyone on the floor and at the desk already
 * reads (the floor's machine picker, the ticket list), so every signed-in person finds them. People are found only by
 * those who read the figures, because a person's page is an analysis page. The TV board signs in to show, not to look
 * things up, so it searches nothing.
 */
export function searchScope(ctx: Pick<ActorContext, 'role' | 'grants'>): SearchScope {
  if (ctx.role === 'board' || !has(ctx, 'search.use')) {
    return { machines: false, tickets: false, people: false };
  }
  return { machines: true, tickets: true, people: has(ctx, 'analytics.view') };
}

// Spares (ADR 0090) -----------------------------------------------------------------------------------------------

/** Who reads the spare list and the picker: everyone who works a job or runs maintenance. */
export const canSeeSpares = (ctx: Grantee): boolean => has(ctx, 'spares.view');

/** Who writes a spare line on a job. The plant head starts and closes no ticket (DOMAIN §3), so writes none. */
export const canIssueSpares = (ctx: Grantee): boolean => has(ctx, 'spares.issue');

/**
 * Who runs the stock file, the consumption file, the storekeeper's queue and the critical list (ADR 0090). There is no
 * stores role yet: the stores person signs in as a supervisor.
 */
export const canManageSpares = (ctx: Grantee): boolean => has(ctx, 'spares.manage');

/** Who may speak a report or a breakdown into the mic: the floor and everyone who writes reports (ADR 0105). */
export const canSpeak = (ctx: Grantee): boolean => has(ctx, 'voice.use');
