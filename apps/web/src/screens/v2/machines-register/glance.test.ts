// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import '../../../i18n/index.js';
import { fill } from '../../../i18n/fill.js';
import { registerPages } from '../../analytics/machine-values.js';
import { realReply } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { registersModel } from './adapter.js';
import { hurtByMachine, listedOf } from './glance.js';
import { RegistersView } from './View.js';

/**
 * The Machines register, elevated (15 Dec 2026): every register opens on which of its OWN machines hurt, and "See the
 * machines" opens that register's machines, never every register's. Figures from the engine's own reply.
 */
const t: Translate = (key, values) =>
  fill((en as Record<string, string>)[key] ?? key, values ?? {});
const reply = realReply();
const model = registersModel(reply, t)!;
const engine = registerPages(reply.figures.find((f) => f.key === 'registers')?.value);
const hurt = hurtByMachine(reply)!;
const page = (id: string) => model.pages.find((p) => p.id === id)!;
const enginePage = (id: string) => engine.find((p) => p.id === id)!;
const tile = (id: string, tileId: string) => page(id).glance!.tiles.find((k) => k.id === tileId)!;
const words = (id: string) =>
  page(id)
    .verdict.headline.map((s) => s.text)
    .join('');

describe('each register says which of its own machines hurt', () => {
  it('reads every listed machine’s breakdowns from the registers figure', () => {
    expect(hurt.size).toBeGreaterThan(0);
  });

  it('adds up the CNC register’s own machines: how many broke down, breakdowns and hours', () => {
    const codes = listedOf(enginePage('machines')).map((m) => m.code);
    const hits = codes.flatMap((code) => (hurt.has(code) ? [hurt.get(code)!] : []));
    expect(tile('machines', 'glance-broke').value).toBe(String(hits.length));
    expect(tile('machines', 'glance-breakdowns').value).toBe(
      hits.reduce((s, h) => s + h.breakdowns, 0).toLocaleString('en-IN'),
    );
    const hours = hits.reduce((s, h) => s + h.hours, 0);
    expect(tile('machines', 'glance-hours').value).toBe(
      `${hours.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`,
    );
    expect(words('machines')).toContain(`${hits.length} of them broke down on record`);
  });

  it('gives every number a yardstick against the whole plant', () => {
    for (const p of model.pages)
      for (const kpi of p.glance?.tiles ?? []) expect(kpi.yardstick?.trim(), kpi.id).toBeTruthy();
    expect(tile('machines', 'glance-hours').yardstick).toMatch(/% of /);
  });

  it('ranks the register’s machines by hours lost, worst first, with the running share', () => {
    const ranked = page('machines').glance!.ranked!;
    const values = ranked.spec.series[0].values as number[];
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(ranked.spec.categories[0]).toBe(
      [...hurt.entries()]
        .filter(([code]) => listedOf(enginePage('machines')).some((m) => m.code === code))
        .sort((a, b) => b[1].hours - a[1].hours || a[0].localeCompare(b[0]))[0]![0],
    );
    expect(ranked.spec.cumulativeLabel).toBe('Running share');
    expect(page('machines').glance!.bubble!.model.dots.length).toBe(
      Number(tile('machines', 'glance-broke').value),
    );
  });

  it('says so in one line, and draws no ranking, when nothing on a register broke down', () => {
    for (const id of ['conv', 'proc', 'util', 'dg']) {
      const glance = page(id).glance;
      if (!glance || glance.quiet === null) continue;
      expect(glance.quiet, id).toContain('No breakdown is on record');
      expect(glance.tiles, id).toEqual([]);
      expect(page(id).fix, id).toBeUndefined();
      expect(glance.ranked, id).toBeNull();
      expect(glance.bubble, id).toBeNull();
      expect(words(id), id).toContain('None of them has a breakdown on record');
    }
  });

  it('draws the age profile of the register from its own list', () => {
    const age = page('conv').glance!.age!;
    const bars = age.spec.bars[0]!.values as number[];
    const aged = listedOf(enginePage('conv')).filter((m) => m.age !== null).length;
    expect(bars.reduce((s, n) => s + n, 0)).toBe(aged);
  });
});

describe('"See the machines" opens the register in view, not every register', () => {
  it('names each register’s own machines in its address and its words', () => {
    for (const id of ['machines', 'conv', 'proc', 'util', 'dg']) {
      const n = listedOf(enginePage(id)).length;
      expect(page(id).drill, id).toEqual({
        figure: `registers:register:${id}`,
        label: `See the ${n} machines`,
      });
    }
  });

  it('draws the open register’s button and its glance, and labels the insights plant-wide', () => {
    const nav = [
      { id: 'm', label: 'Machines', icon: 'machines' as const, href: '/a', current: true },
    ];
    const n = listedOf(enginePage('conv')).length;
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        // The breakdown layers live on the register's parked view (Bhaven's review row 25).
        { initialEntries: ['/analytics/machines?register=conv&show=breakdowns'] },
        createElement(RegistersView, {
          model,
          nav,
          title: 'R',
          insights: createElement('p', {}, 'insight'),
        }),
      ),
    );
    expect(html).toContain(`See the ${n} machines`);
    expect(html).toContain('No breakdown is on record for any of these');
    expect(html).toContain('Across the whole plant');
  });
});
