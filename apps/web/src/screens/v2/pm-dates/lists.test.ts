// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { DateLists } from './Lists.js';
import { cardRowsOf, countsOf, type Scope } from './model.js';
import { SAMPLE, TODAY } from './sample.js';
import { TicketLink } from './TicketLink.js';

const actor = { role: 'supervisor' as const, loginId: 'l', personId: 'p', shared: false };
const scope: Scope = { actor, today: TODAY, noticeDays: SAMPLE.noticeDays };
const at = (entry: string) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [entry] },
      createElement(DateLists, {
        items: SAMPLE.items,
        scope,
        counts: countsOf(SAMPLE.items, scope),
        openId: null,
        onOpen: () => undefined,
      }),
    ),
  );

describe('the lists a headline card opens (Bhaven PM2)', () => {
  it('shows the card’s own rows, says which filter is on and offers the way back', () => {
    const html = at('/analytics/pm-dates?card=soon#pm-list');
    const rows = cardRowsOf(SAMPLE.items, 'soon', TODAY, SAMPLE.noticeDays);
    expect(html).toContain('id="pm-list"');
    expect(html).toContain('Showing');
    expect(html).toContain(`Due soon (${rows.length})`);
    expect(html).toContain('Show all lists');
    for (const row of rows) expect(html).toContain(row.machineCode);
    // The six lists' switch is not drawn while a card's filter is on.
    expect(html).not.toContain('Needs you');
  });

  it('draws the six lists when no card is chosen, and Locked says what it means (PM3)', () => {
    expect(at('/analytics/pm-dates?view=locked')).toContain('maintenance fixed it');
    expect(at('/analytics/pm-dates')).not.toContain('Show all lists');
  });
});

describe('a ticket opened from a PM page (Bhaven PM9)', () => {
  it('links to the Desk ticket', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/analytics/pm-dates?view=running'] },
        createElement(TicketLink, { id: 't-1', children: 'WR-1' }),
      ),
    );
    expect(html).toContain('href="/desk/t-1"');
  });
});
