import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionRow, type DecisionData, type DecisionWords } from './decision-row.js';

const decision = (over: Partial<DecisionData> = {}): DecisionData => ({
  id: 'd1',
  kind: 'fix',
  kindLabel: 'Fix for good',
  codes: [],
  title: 'Stop axis motor failures',
  keys: [],
  why: [],
  hours: '48.1 h',
  money: '₹ 10.38 lakh a year',
  days: [],
  stripLabel: '',
  action: 'Assign',
  doneText: 'Assigned',
  owner: [{ text: 'No owner yet' }],
  detail: [],
  decided: false,
  ...over,
});

const words = (perMonth: string): DecisionWords => ({ why: 'Why', perMonth, stripCaption: '' });

/** The words printed beside the size: the per-month word and the money, joined. */
const sizeLine = (d: DecisionData, w: DecisionWords) => {
  const html = renderToStaticMarkup(
    createElement(DecisionRow, { d, words: w, selected: false, onOpen: () => undefined }),
  );
  return /<span class="v2-num">[^<]*<\/span> <span class="v2-sub">([^<]*)<\/span>/.exec(html)?.[1];
};

describe('DecisionRow size line (ADR 0071 decision 3: inbox rows may carry no money)', () => {
  it('joins the per-month word and the money with one separator when both are present', () => {
    expect(sizeLine(decision(), words('a month'))).toBe('a month · ₹ 10.38 lakh a year');
  });

  it('prints no separator when there is no money', () => {
    expect(sizeLine(decision({ money: '' }), words('a month'))).toBe('a month');
  });

  it('prints the money alone, with no leading separator, when the per-month word is empty', () => {
    expect(sizeLine(decision(), words(''))).toBe('₹ 10.38 lakh a year');
  });

  it('prints an empty line, never a lone separator, when neither is present', () => {
    expect(sizeLine(decision({ money: '' }), words(''))).toBe('');
  });
});
