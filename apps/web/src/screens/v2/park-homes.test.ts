import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { profileLinks } from './nav.js';
import { linksOf } from './settings/View.js';

/** Where Park for later's pages went when it left the menu (Nimish, 23 Dec 2026; ADR 0320). */
const english = (key: string) => (en as Record<string, string>)[key] ?? key;

describe('Park for later’s pages have homes off the menu', () => {
  it('puts My dashboard in the profile menu for the admin and the head, first, before Settings and the Guide', () => {
    for (const role of ['admin', 'head'])
      expect(
        profileLinks(role, english).map((link) => [link.label, link.to, link.kind]),
        role,
      ).toEqual([
        ['My dashboard', '/analytics/today/dashboards', 'dashboard'],
        ['Settings', '/settings', 'settings'],
        ['Guide', '/analytics/guide', 'guide'],
      ]);
    for (const role of ['supervisor', 'plant_head', 'technician', 'operator'])
      expect(
        profileLinks(role, english).map((link) => link.kind),
        role,
      ).not.toContain('dashboard');
  });

  it('lists Emergencies and the Data checklist under Records and system, each for who may open it', () => {
    const all = { sla: true, emergencies: true, checklist: true };
    expect(linksOf('records', all).map((link) => [english(link.key), link.to])).toEqual([
      ['Emergencies', '/analytics/emergencies'],
      ['Data checklist', '/analytics/today/checklist'],
    ]);
    expect(linksOf('records', { ...all, emergencies: false }).map((link) => link.to)).toEqual([
      '/analytics/today/checklist',
    ]);
    expect(linksOf('records', { ...all, checklist: false }).map((link) => link.to)).toEqual([
      '/analytics/emergencies',
    ]);
    expect(linksOf('upkeep', all).map((link) => link.to)).toEqual(['/desk/settings']);
    expect(linksOf('upkeep', { ...all, sla: false })).toEqual([]);
    expect(linksOf('plant', all)).toEqual([]);
  });
});
