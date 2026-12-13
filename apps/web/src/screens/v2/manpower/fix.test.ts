import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { answerKey, testT } from '../printed-page/test-support.js';
import { cardsAt, rankSignals } from '../fix-signals.js';
import { manpowerModel } from './adapter.js';
import { ManpowerView } from './View.js';

const model = manpowerModel(answerKey('a4-manpower', 'a4-manpower', 41), testT)!;
const { signals, explore } = model.issues;

describe('Team as an issues-first page (ADR 0072, S10)', () => {
  it('raises a card only for people at twice the team figure or more, heaviest in hours first', () => {
    const cards = rankSignals(signals);
    expect(cards.map((c) => c.tag)).toEqual(['Slow repairs', 'Too few hands', 'Hidden load']);
    expect(cards.every((c) => c.breach === 'peers')).toBe(true);
  });

  it('slow repairs: Person 49, 02 and 53 average at least twice the team’s 2.39 h a repair', () => {
    const slow = signals.find((s) => s.id === 'team-slow')!;
    expect(slow.entities?.map((e) => e.label)).toEqual(['Person 49', 'Person 02', 'Person 53']);
    expect(slow.size).toBe('8.67 h');
    expect(slow.sizeSub).toBe('Person 49 · team 2.39 h a repair');
    expect(slow.action.open).toMatchObject({ kind: 'person', id: 'person-49' });
  });

  it('few hands and hidden load come from the counts and the support hours the table prints', () => {
    const load = signals.find((s) => s.id === 'team-load')!;
    expect(load.entities?.map((e) => e.label)).toEqual(['Person 11']);
    const support = signals.find((s) => s.id === 'team-support')!;
    expect(support.entities?.map((e) => e.label)).toEqual(['Person 41', 'Person 02']);
    expect(support.size).toBe('120.03 h');
  });

  it('claims no target anywhere: no card says target', () => {
    expect(JSON.stringify(signals)).not.toMatch(/target/i);
  });

  it('draws one chart with four switches, the people past twice the team lit', () => {
    expect(
      explore!.measures.map((m) => [m.key, m.spec.kind === 'bar' && m.spec.highlight]),
    ).toEqual([
      ['done', 1],
      ['supported', 2],
      ['mttr', 3],
      ['pm', 0],
    ]);
    const done = explore!.measures[0]!.spec;
    expect(done.kind === 'bar' && done.categories[0]).toBe('Person 11');
  });

  it('a card’s action opens the person in the drawer on the page in view, keeping the address', () => {
    const [first] = cardsAt(signals, { pathname: '/gallery', search: '?view=v2-manpower' });
    expect(first!.action.href).toBe('/gallery?view=v2-manpower&drawer=person:person-49');
  });

  it('prints verdict, Fix first, the chart, then every table inside a closed All the numbers', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ManpowerView, { model, nav: [], title: 'Manpower' }),
      ),
    );
    const at = (text: string) => html.indexOf(text);
    expect(at('v2-verdict')).toBeLessThan(at('v2-fix-first'));
    expect(at('v2-fix-first')).toBeLessThan(at('v2-show-detail'));
    expect(html).toMatch(/<details class="v2-show-detail"><summary>All the numbers/);
    expect(html.indexOf('Manpower Table')).toBeGreaterThan(at('v2-show-detail'));
  });

  it('with nobody past twice the team, Fix first is one green line', () => {
    const quiet = { ...model, issues: { ...model.issues, signals: [] } };
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ManpowerView, { model: quiet, nav: [], title: 'M' }),
      ),
    );
    expect(html).toContain(model.issues.allNormal);
  });
});
