import { afterEach, describe, expect, it } from 'vitest';
import { settingsAccess } from '../screens/v2/settings/model.js';
import { PLANT_PAGES } from '../screens/v2/settings/pages.js';
import { showsSettings } from '../screens/v2/desk/model.js';
import { mayReadMoney } from '../screens/v2/figures/read.js';
import { readsAnalytics } from '../roles.js';
import { forgetViewer, holds, rememberViewer } from './viewer.js';

const ROLES = ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board'];

describe('what the signed-in login holds (ADR 0130)', () => {
  afterEach(forgetViewer);

  it('keeps every built-in role on the rules it had before the access map', () => {
    const open = (rule: (role: string) => boolean) => ROLES.filter(rule);
    expect(open(readsAnalytics)).toEqual(['supervisor', 'head', 'plant_head', 'admin']);
    expect(open(mayReadMoney)).toEqual(['head', 'plant_head', 'admin']);
    expect(open(showsSettings)).toEqual(['head', 'admin']);
    expect(open((role) => settingsAccess(role) === 'allowed')).toEqual(['head', 'admin']);
    expect(settingsAccess(undefined)).toBe('waiting');
  });

  it('follows what the plant gave the role once the server has said so', () => {
    // a role made here that works like the technician, given analytics and the audit trail
    rememberViewer({ user: { grants: ['analytics.view', 'audit.read'] } });
    expect(readsAnalytics('technician')).toBe(true);
    expect(mayReadMoney('technician')).toBe(false);
    expect(settingsAccess('technician')).toBe('allowed');
    const listed = PLANT_PAGES.filter((p) => holds('technician', p.needs)).map((p) => p.page);
    expect(listed).toEqual(['audit', 'audit-pack']);
  });

  it('takes away what the plant took from a built-in role', () => {
    rememberViewer({ user: { grants: [] } });
    expect(readsAnalytics('head')).toBe(false);
    expect(settingsAccess('admin')).toBe('refused');
  });

  it('goes back to the built-in rules after signing out, and for a reply with no grants', () => {
    rememberViewer({ user: { grants: [] } });
    forgetViewer();
    expect(readsAnalytics('head')).toBe(true);
    rememberViewer({ user: {} });
    expect(readsAnalytics('head')).toBe(true);
  });

  it('gives every Settings page the right its routes ask for', () => {
    const needs = Object.fromEntries(PLANT_PAGES.map((p) => [p.page, p.needs]));
    expect(needs).toMatchObject({
      machines: 'settings.lists',
      ladder: 'settings.sla',
      logins: 'people.manage',
      audit: 'audit.read',
      jobs: 'settings.failed_jobs',
      access: 'people.access_map',
    });
  });
});
