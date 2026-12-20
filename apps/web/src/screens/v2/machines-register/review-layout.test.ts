// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { registersModel } from './adapter.js';
import { byCategorySize } from './layout.js';
import { RegistersView } from './View.js';

/**
 * Bhaven's review rows 25, 29, 32 and 37 (19 Dec): the Machines register as the plant's old tool laid it out. Three
 * tiles, the category row, then the category's list of machines first (biggest category first), its analytics on a
 * page of their own, and nothing about breakdowns; the breakdown view stays whole behind Park for later.
 */
const t: Translate = (key, values = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{?(\w+)\}?\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
const model = registersModel(realReply(), t)!;
const nav = [{ id: 'q', label: 'Q', icon: 'machines' as const, href: '/a', current: true }];
const draw = (at: string) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [at] },
      createElement(RegistersView, { model, nav, title: 'Machines register' }),
    ),
  );
const count = (id: string) =>
  Number(model.pages.find((page) => page.id === id)?.kpis[0]?.value ?? 0);

describe('the Machines register after Bhaven’s review', () => {
  it('opens on three tiles: total machines (all but utilities and DG sets), utilities and DG sets', () => {
    expect(model.tiles.map((tile) => tile.label)).toEqual([
      'Total machines',
      'Utilities',
      'DG sets',
    ]);
    const others = model.pages.filter((page) => page.id !== 'util' && page.id !== 'dg');
    const total = others.reduce((sum, page) => sum + count(page.id), 0);
    expect(model.tiles.map((tile) => Number(tile.value.replace(/,/g, '')))).toEqual([
      total,
      count('util'),
      count('dg'),
    ]);
    expect(model.tiles.map((tile) => tile.link?.href)).toEqual([
      '?register=machines',
      '?register=util',
      '?register=dg',
    ]);
  });

  it('lists the biggest category first, then by machine ID with numbers in order (row 32)', () => {
    const rows = byCategorySize(
      [
        ['VC-10', 'VMC'],
        ['TC-1', 'TC'],
        ['VC-2', 'VMC'],
        ['VTL-1', 'VTL'],
        ['VC-1', 'VMC'],
        ['TC-2', 'TC'],
      ],
      ['Machine ID', 'Category'],
    );
    expect(rows.map((row) => row[0])).toEqual(['VC-1', 'VC-2', 'VC-10', 'TC-1', 'TC-2', 'VTL-1']);
    const list = model.pages[0]!.list[0]!;
    const at = list.header.findIndex((h) => h.label === 'Category');
    const categories = list.rows.map((row) => row[at]?.text ?? '');
    const sizes = categories.map((c) => categories.filter((x) => x === c).length);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it('shows a category’s count and its list of machines first, and nothing about breakdowns (rows 25, 29)', () => {
    const page = draw('/analytics/machines?register=machines');
    expect(page).toContain('Total machines');
    expect(page).toContain(`CNC: ${count('machines')} machines`);
    expect(page).toContain('List of machines');
    expect(page).toContain('aria-label="Machines on this register"');
    for (const gone of ['Fix first', 'Broke down', 'All the numbers', 'Which machines lose'])
      expect(page, gone).not.toContain(gone);
    // Every table downloads (row 37).
    expect(page).toContain('Download Excel');
  });

  it('puts the controller, make and category splits on the register’s own analytics page (row 37)', () => {
    const page = draw('/analytics/machines?register=machines&show=analytics');
    expect(page).toContain('CNC analytics');
    expect(page).toContain('aria-label="Controller brand and series"');
    expect(page).toContain('aria-label="Make"');
    expect(page).not.toContain('aria-label="Machines on this register"');
  });

  it('keeps the breakdown view whole for Park for later (row 25)', () => {
    const page = draw('/analytics/machines?register=machines&show=breakdowns');
    expect(page).toContain('All the numbers');
    expect(page).not.toContain('Total machines');
  });
});
