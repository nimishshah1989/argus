// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { RankedBars, type RankedRow } from './ranked-bars.js';

/** ADR 0072 (S12 wireframe): the rows a page singles out, such as the Fix-first groups, are lit; the rest stay quiet. */
const row = (key: string, value: number, extra: Partial<RankedRow> = {}): RankedRow => ({
  key,
  label: key,
  value,
  valueText: `${value} h`,
  ...extra,
});
const html = (rows: RankedRow[]) =>
  renderToStaticMarkup(createElement(RankedBars, { rows, label: 'Hours' }));
const rowsOf = (markup: string) => markup.match(/<li class="v2-ranked-row"[^>]*>/g) ?? [];

describe('RankedBars lit rows', () => {
  it('marks the list and exactly the lit rows with data-lit, in ranked order', () => {
    const markup = html([row('C', 10), row('A', 50, { lit: true }), row('B', 30, { lit: true })]);
    expect(markup).toMatch(/<ol class="v2-ranked" aria-label="Hours" data-lit="">/);
    expect(rowsOf(markup).map((tag) => tag.includes('data-lit=""'))).toEqual([true, true, false]);
  });

  it('keeps the half marker and data-half when rows are lit', () => {
    const markup = html([row('A', 50), row('B', 30, { lit: true }), row('C', 20)]);
    expect(rowsOf(markup)[0]).toContain('data-half=""');
    expect(markup.match(/class="v2-half"/g)).toHaveLength(1);
  });

  it('draws nothing lit, and the list unmarked, when no row is lit', () => {
    const markup = html([row('A', 50), row('B', 30)]);
    expect(markup).not.toContain('data-lit');
  });

  it('paints lit bars bad and quiets the half’s bars only inside a lit list (tokens only)', () => {
    const css = readFileSync(new URL('./ranked-bars.css', import.meta.url), 'utf8');
    expect(css).toContain(
      '.v2-ranked[data-lit] .v2-ranked-row[data-half] .v2-ranked-track > span {\n  background: var(--color-v2-mark);',
    );
    expect(css).toContain(
      '.v2-ranked[data-lit] .v2-ranked-row[data-lit] .v2-ranked-track > span {\n  background: var(--color-v2-bad-fill);',
    );
    expect(css.indexOf('[data-lit] .v2-ranked-row[data-lit]')).toBeGreaterThan(
      css.indexOf('[data-lit] .v2-ranked-row[data-half]'),
    );
  });
});
