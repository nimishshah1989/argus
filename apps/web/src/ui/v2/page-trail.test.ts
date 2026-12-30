import { beforeEach, describe, expect, it } from 'vitest';
import { cameFrom, forgetTrail, recordStop, stopAt, wayBack } from './page-trail.js';

/** The tab's sessionStorage, as a browser keeps it (the tests run outside one). */
class MemoryStore {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key(i: number) {
    return [...this.items.keys()][i] ?? null;
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}
Object.defineProperty(globalThis, 'sessionStorage', {
  value: new MemoryStore(),
  configurable: true,
});

const HOME = { to: '/desk', label: 'Open tickets' };

/** Bhaven's video, 30 Dec: Back from a ticket names the page it was opened from and goes there, not to the Desk. */
describe('the page trail behind Back', () => {
  beforeEach(() => forgetTrail());

  it('goes back through history to the page left, by its own name', () => {
    recordStop(3, { path: '/analytics/breakdowns?x=1', name: 'Breakdown log' });
    expect(stopAt(3)).toEqual({ path: '/analytics/breakdowns?x=1', name: 'Breakdown log' });
    expect(wayBack(4, HOME, 'Back')).toEqual({
      kind: 'history',
      to: '/analytics/breakdowns?x=1',
      label: 'Breakdown log',
    });
  });

  it('gives a page a clearer name where one is set, by its path', () => {
    recordStop(0, { path: '/desk', name: 'Open' });
    expect(wayBack(1, HOME, 'Back', { '/desk': 'Open tickets' }).label).toBe('Open tickets');
  });

  it("goes to the page's home list when nothing of the app is behind it", () => {
    recordStop(0, { path: '/analytics/breakdowns', name: 'Breakdown log' });
    expect(wayBack(0, HOME, 'Back')).toEqual({ kind: 'home', to: '/desk', label: 'Open tickets' });
  });

  it('still goes back, as plain Back, when the page left had no name kept', () => {
    expect(wayBack(2, HOME, 'Back')).toEqual({ kind: 'history', to: '/desk', label: 'Back' });
    recordStop(1, { path: '/analytics/today', name: '' });
    expect(wayBack(2, HOME, 'Back').label).toBe('Back');
  });

  it('forgets every stop when the tab opens the app afresh', () => {
    recordStop(5, { path: '/x', name: 'X' });
    forgetTrail();
    expect(stopAt(5)).toBeUndefined();
  });
});

/** Link check, 30 Dec: Back from a drawer opened by a link on another page returns to that page. */
describe('Back after a link from another page', () => {
  beforeEach(() => forgetTrail());

  it('names the other page a drawer came with, not the screen under it', () => {
    recordStop(2, { path: '/analytics/today', name: 'Today' });
    expect(cameFrom(3, '/analytics/today?screen=team-focus&drawer=decision:x')?.name).toBe('Today');
    recordStop(4, { path: '/settings/machines', name: 'Machines' });
    expect(cameFrom(5, '/analytics/machines?add=machine')?.name).toBe('Machines');
  });

  it('leaves a drawer opened on its own screen, or a list item beside its list, to close', () => {
    recordStop(2, { path: '/analytics/today?screen=team-focus', name: 'Team Focus' });
    expect(cameFrom(3, '/analytics/today?screen=team-focus&drawer=person:1')).toBeUndefined();
    recordStop(4, { path: '/desk', name: 'Open' });
    expect(cameFrom(5, '/desk/b1')).toBeUndefined();
    expect(cameFrom(0, '/desk/b1')).toBeUndefined();
  });
});
