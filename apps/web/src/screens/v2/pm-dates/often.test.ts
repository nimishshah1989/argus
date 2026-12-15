import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { oftenOf } from './model.js';
import { pmDate, TODAY } from './sample.js';
import { DatesTable } from './Table.js';
import '../../../i18n/index.js';

describe('how often a plan comes round (Nimish, 15 Dec: frequency on PM dates)', () => {
  it.each([
    [7, 'pmdates.often.week'],
    [14, 'pmdates.often.fortnight'],
    [30, 'pmdates.often.month'],
    [61, 'pmdates.often.twoMonths'],
    [91, 'pmdates.often.quarter'],
    [182, 'pmdates.often.half'],
    [365, 'pmdates.often.year'],
    [45, 'pmdates.often.days'],
  ])('%i days reads as %s', (days, key) => {
    expect(oftenOf(days)).toEqual({ key, n: days });
  });

  it('says so when the plan has no day interval', () => {
    expect(oftenOf(null)).toEqual({ key: 'pmdates.often.none', n: null });
  });
});

describe('the PM dates table', () => {
  const html = renderToStaticMarkup(
    h(DatesTable, {
      rows: [
        pmDate({ intervalDays: 91, lastDoneOn: '2026-09-21' }),
        pmDate({
          id: '00000000-0000-4000-8000-000000000002',
          intervalDays: 45,
          lastDoneOn: null,
        }),
      ],
      today: TODAY,
      openId: null,
      onOpen: () => undefined,
    }),
  );

  it('has a how-often and a last-done column', () => {
    expect(html).toContain('How often');
    expect(html).toContain('Last done');
  });

  it('names the rhythm with the exact interval under it, and how long ago the last PM was', () => {
    expect(html).toContain('Quarterly');
    expect(html).toContain('Every 91 d');
    expect(html).toContain('85 d ago');
    expect(html).toContain('Every 45 d');
    expect(html).toContain('Not on record');
  });
});
