import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FixFirst, type FixCardView } from './fix-first.js';

const card = (id: string): FixCardView => ({
  id,
  tag: 'Slow repairs',
  tone: 'loss',
  title: `Card ${id}`,
  size: '6.15 h',
  sizeSub: 'MTTR · plant 2.39 h',
  why: 'Every other cell is under 3.3 h.',
  action: { label: 'See the longest repairs', href: '/analytics/breakdowns' },
});

describe('FixFirst (ADR 0072)', () => {
  it('draws each card with its size and one real link', () => {
    const html = renderToStaticMarkup(
      createElement(FixFirst, {
        title: 'Fix first',
        cards: [card('a')],
        allNormal: 'All within range',
      }),
    );
    expect(html).toContain('Card a');
    expect(html).toContain('6.15 h');
    expect(html).toContain('href="/analytics/breakdowns"');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain('All within range');
  });

  it('never draws more than three cards', () => {
    const html = renderToStaticMarkup(
      createElement(FixFirst, {
        title: 'Fix first',
        cards: ['a', 'b', 'c', 'd'].map(card),
        allNormal: 'x',
      }),
    );
    expect(html.match(/v2-fix-card"/g)).toHaveLength(3);
    expect(html).toContain('Card a');
    expect(html).toContain('Card c');
    expect(html).not.toContain('Card d');
  });

  it('says all is normal, as a status, when nothing breaches', () => {
    const html = renderToStaticMarkup(
      createElement(FixFirst, {
        title: 'Fix first',
        sub: 'Quiet sub line',
        cards: [],
        allNormal: 'All 9 cells within range',
      }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('All 9 cells within range');
    expect(html).not.toContain('Quiet sub line');
  });
});
