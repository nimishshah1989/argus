import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { answerKey, realT } from '../printed-page/test-support.js';
import { whyWhyModel } from './adapter.js';
import { WhyWhyView } from './View.js';

const reply = answerKey('a6-why-why', 'a6-why-why', 41);
/** The engine computed Why-Why and found no breakdown past the limit: a ready figure with no value. */
const none = { ...reply, figures: [{ ...reply.figures[0]!, value: null }] };
const says = (point: { text: string }[]) => point.map((s) => s.text).join('');
const nav = [{ id: 'p', label: 'Problems', icon: 'machines' as const, href: '/a', current: true }];

describe('Why-Why with no breakdown past the limit', () => {
  it('draws the page and names the limit instead of saying "not computed"', () => {
    const model = whyWhyModel({ ...none, profile: { whyWhyThresholdHours: 12 } }, realT)!;
    expect(model.rows).toEqual([]);
    expect(says(model.verdict.headline)).toBe(
      'No breakdown in this period ran longer than the Why-Why limit of 12 hours, so none is waiting for a Why-Why. The limit is set in Settings.',
    );
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, {}, createElement(WhyWhyView, { model, nav, title: 'Why-Why' })),
    );
    expect(html).toContain('Why-Why limit of');
    expect(html).not.toMatch(/not computed/i);
  });

  it('still says so when the reply carries no profile', () => {
    const model = whyWhyModel(none, realT)!;
    expect(says(model.verdict.headline)).toMatch(/^No breakdown in this period ran longer/);
  });

  it('stays null when the engine has not computed the figure', () => {
    const notComputed = {
      ...reply,
      figures: [{ ...reply.figures[0]!, status: 'not_computed' as const, value: null }],
    };
    expect(whyWhyModel(notComputed, realT)).toBeNull();
  });
});
