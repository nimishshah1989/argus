import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { navItems, onDeskSide } from './nav.js';

const english = (key: string) => (en as Record<string, string>)[key] ?? key;
const current = (role: string) =>
  onDeskSide(navItems('today', role, english))
    .filter((item) => item.current)
    .map((item) => item.id);

describe('the rail on the live board', () => {
  it('marks Live board for a floor login and Desk for a desk login, nothing else', () => {
    expect(current('operator')).toEqual(['board']);
    expect(current('board')).toEqual(['board']);
    expect(current('supervisor')).toEqual(['desk']);
  });
});
