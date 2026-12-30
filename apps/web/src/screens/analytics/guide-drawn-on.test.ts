import { describe, expect, it } from 'vitest';
import { DRAWN_ON, GUIDE_ENTRIES, guideFigureLinks } from './guide-entries.js';

/**
 * ADR 0078 moved Today's other figures to the question pages ("All the numbers"). The Guide's "Open this figure"
 * must open the page that draws the figure now, not Today, where it is no longer shown (link check, 30 Dec).
 */
describe('the Guide opens the page that draws each moved figure', () => {
  const links = GUIDE_ENTRIES.flatMap((entry) => guideFigureLinks(entry));

  it('sends every moved Dashboard figure to its new page', () => {
    const moved = links.filter((link) => link.figure in DRAWN_ON);
    expect(moved.length).toBeGreaterThan(0);
    for (const link of moved) {
      expect(link.screen).toBe(DRAWN_ON[link.figure]);
      expect(link.href).toContain(`screen=${DRAWN_ON[link.figure]}`);
    }
  });

  it('sends the machine counts to the Machines register', () => {
    const total = links.find((link) => link.figure === 'dashboard.total-machines');
    expect(total?.href).toMatch(/screen=registers$/);
  });
});
