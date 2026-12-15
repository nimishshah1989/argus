import { describe, expect, it } from 'vitest';
import {
  ACCESS_MODULES,
  ADMIN_FLOOR,
  CAPABILITIES,
  CAPABILITY_KEYS,
  DEFAULT_GRANTS,
  canAnalytics,
  canCancel,
  canClose,
  canLiveBoard,
  canManageAccess,
  canMoney,
  canRaise,
  canSettingsLists,
  canWork,
  capabilitiesOf,
  cleanGrants,
  dayReportReach,
  grantsFor,
  has,
  levelOf,
  withLevel,
  type ActorContext,
  type Role,
  type TicketContext,
} from '../src/index.js';

/** ADR 0130: DOMAIN §3 is the built-in default, and a plant's own grants replace it for a role. */

const ROLES: Role[] = [
  'operator',
  'technician',
  'supervisor',
  'head',
  'plant_head',
  'admin',
  'board',
];
const actor = (role: Role, grants?: string[]): ActorContext => ({
  role,
  loginId: 'login-1',
  personId: 'person-1',
  shared: false,
  ...(grants ? { grants } : {}),
});
const ticket: TicketContext = {
  raisedLoginId: 'login-9',
  leadPersonId: 'person-1',
  startedAt: new Date('2026-12-01T06:00:00Z'),
  status: 'working',
  crew: [],
};
const who = (check: (ctx: ActorContext) => boolean): Role[] =>
  ROLES.filter((role) => check(actor(role)));

describe('the built-in defaults are DOMAIN §3', () => {
  it('every capability belongs to a listed module and has at least one holder', () => {
    for (const key of CAPABILITY_KEYS) {
      expect(ACCESS_MODULES, key).toContain(CAPABILITIES[key].module);
      expect(
        ROLES.some((role) => DEFAULT_GRANTS[role].includes(key)),
        key,
      ).toBe(true);
    }
    expect(ACCESS_MODULES.flatMap(capabilitiesOf).sort()).toEqual([...CAPABILITY_KEYS].sort());
  });

  it('answers the matrix rows a plant relies on most', () => {
    expect(who(canRaise)).toEqual([
      'operator',
      'technician',
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
    expect(who(canWork)).toEqual(['technician', 'supervisor', 'head', 'admin']);
    expect(who((ctx) => canClose(ctx, ticket))).toEqual([
      'technician',
      'supervisor',
      'head',
      'admin',
    ]);
    expect(who((ctx) => canCancel(ctx, ticket))).toEqual([
      'technician',
      'supervisor',
      'head',
      'admin',
    ]);
    expect(who(canAnalytics)).toEqual(['supervisor', 'head', 'plant_head', 'admin']);
    expect(who(canMoney)).toEqual(['head', 'plant_head', 'admin']);
    expect(who(canSettingsLists)).toEqual(['head', 'admin']);
    expect(who(canManageAccess)).toEqual(['admin']);
    expect(who((ctx) => canLiveBoard(ctx, false))).toEqual(ROLES.filter((r) => r !== 'operator'));
    expect(who((ctx) => canLiveBoard(ctx, true))).toEqual(ROLES);
  });

  it('the plant head starts and closes no ticket, and sees the team day report only', () => {
    const plantHead = actor('plant_head');
    expect(canWork(plantHead)).toBe(false);
    expect(canClose(plantHead, ticket)).toBe(false);
    expect(canCancel(plantHead, ticket)).toBe(false);
    expect(dayReportReach(plantHead)).toBe('team_only');
    expect(dayReportReach(actor('technician'))).toBe('own_only');
    expect(dayReportReach(actor('supervisor'))).toBe('anyone');
    expect(dayReportReach(actor('operator'))).toBeNull();
  });

  it('the admin floor is held by the built-in admin', () => {
    for (const key of ADMIN_FLOOR) expect(DEFAULT_GRANTS.admin).toContain(key);
  });
});

describe("a plant's own grants replace the defaults for a role", () => {
  it('an empty list takes everything, whatever the role', () => {
    const none = actor('admin', []);
    expect(canRaise(none)).toBe(false);
    expect(canAnalytics(none)).toBe(false);
    expect(canManageAccess(none)).toBe(false);
  });

  it('a technician-like role can be given analytics, and a supervisor can lose it', () => {
    expect(
      canAnalytics(actor('technician', [...DEFAULT_GRANTS.technician, 'analytics.view'])),
    ).toBe(true);
    const without = DEFAULT_GRANTS.supervisor.filter((key) => key !== 'analytics.view');
    expect(canAnalytics(actor('supervisor', without))).toBe(false);
  });

  it('the ticket rules stay: close_own still needs the lead or a primary, close_any does not', () => {
    const stranger = { ...ticket, leadPersonId: 'person-2' };
    expect(canClose(actor('operator', ['tickets.close_own']), ticket)).toBe(true);
    expect(canClose(actor('operator', ['tickets.close_own']), stranger)).toBe(false);
    expect(canClose(actor('operator', ['tickets.close_any']), stranger)).toBe(true);
    const crewOf = (role: 'primary' | 'support'): TicketContext => ({
      ...stranger,
      crew: [{ personId: 'person-1', role }],
    });
    expect(canClose(actor('operator', ['tickets.close_own']), crewOf('primary'))).toBe(true);
    expect(canClose(actor('operator', ['tickets.close_own']), crewOf('support'))).toBe(false);
  });

  it('the access map is edited on a personal login only', () => {
    expect(canManageAccess({ ...actor('admin'), shared: true })).toBe(false);
  });

  it('a key the product does not know grants nothing', () => {
    expect(cleanGrants(['tickets.fly', 'money.view', 'money.view'])).toEqual(['money.view']);
    expect(has({ role: 'board', grants: ['tickets.fly'] }, 'tickets.raise')).toBe(false);
  });
});

describe('levels on the grid', () => {
  it('reads None, View, Edit and Custom from a role’s capabilities', () => {
    expect(levelOf([], 'audit')).toBe('none');
    expect(levelOf(['audit.read'], 'audit')).toBe('view');
    expect(levelOf(['audit.read', 'audit.export'], 'audit')).toBe('edit');
    expect(levelOf(['audit.export'], 'audit')).toBe('custom');
    expect(levelOf(DEFAULT_GRANTS.technician, 'tickets')).toBe('custom');
    expect(levelOf(DEFAULT_GRANTS.admin, 'settings')).toBe('edit');
  });

  it('setting a level changes that module only', () => {
    const next = withLevel(DEFAULT_GRANTS.supervisor, 'tickets', 'view');
    expect(levelOf(next, 'tickets')).toBe('view');
    expect(next).toContain('analytics.view');
    expect(next).not.toContain('tickets.work');
    expect(withLevel(next, 'tickets', 'none').some((key) => key.startsWith('tickets.'))).toBe(
      false,
    );
  });

  it('a module with nothing to read has no view level: View grants nothing there', () => {
    expect(grantsFor('settings', 'view')).toEqual([]);
    expect(grantsFor('settings', 'edit')).toEqual(capabilitiesOf('settings'));
  });
});
