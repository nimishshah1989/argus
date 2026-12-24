import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { rowTarget, type Cell } from '../../../ui/v2/domain/engine-table.js';
import { Tickets } from './InboxCard.js';

/** Desk > Open's "tickets past their clock" (24 Dec): the row is a ticket, and its Clock sentence may wrap. */
const cells: Cell[] = [
  { text: 'HC-02', sort: 'HC-02', chip: { kind: 'machine', id: 'HC-02', label: 'HC-02' } },
  { text: 'Open BD-0546', sort: 'BD-0546', href: '/desk/t1' },
  { text: 'Acknowledge and restore clocks breached', sort: 'both' },
];
const words = { search: '', all: 'All', open: 'Open', rows: '', none: '', sub: '' };
const draw = () =>
  renderToStaticMarkup(
    h(
      MemoryRouter,
      null,
      h(Tickets, {
        needs: {
          state: 'ready',
          title: 'Needs you',
          counts: '',
          empty: '',
          table: {
            id: 'needs',
            title: 'Needs you',
            header: ['Machine', 'Ticket', 'Clock'].map((label) => ({ label, numeric: false })),
            rows: [cells],
            chips: [],
            words: words as never,
          },
        },
      }),
    ),
  );

describe('the tickets past their clock', () => {
  it('opens the ticket a row links to, not the machine it names', () => {
    expect(rowTarget({ id: '0', cells }, true)).toEqual({ name: 'BD-0546', href: '/desk/t1' });
    expect(rowTarget({ id: '0', cells }, false)).toEqual({ name: 'HC-02' });
    expect(draw()).toContain('aria-label="Open BD-0546"');
  });

  it('lets a sentence that sorts by a short code wrap, so the Open button never covers it', () => {
    const clock = draw().match(/<td[^>]*>(?:<[^>]*>)*Acknowledge and restore/)?.[0];
    expect(clock).toContain('data-wide');
    expect(clock).not.toContain('data-short');
  });
});
