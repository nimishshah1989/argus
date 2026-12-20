// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { fill } from '../../../i18n/fill.js';
import { machinesReply } from '../../../gallery/v2-machines-reply.js';
import type { Translate } from '../figures/read.js';
import { rankSignals } from '../fix-signals.js';
import { registersModel } from './adapter.js';
import { hoursByMachine } from './fix.js';
import { RegistersView } from './View.js';

const t: Translate = (key, values) =>
  fill((en as Record<string, string>)[key] ?? key, values ?? {});
const reply = machinesReply();
const model = registersModel(reply, t)!;
const cnc = model.pages.find((page) => page.id === 'machines')!;
const says = (point: { text: string }[]) => point.map((s) => s.text).join('');

describe('the Machines register as an issues-first page (ADR 0072, S03)', () => {
  it('reads each machine’s breakdown hours from the age figure the reply already carries', () => {
    const hours = hoursByMachine(reply);
    expect(hours.size).toBe(125);
    expect(hours.get('TC-5')).toBe(175.1);
  });

  it('says in the verdict how many machines lose twice the fleet average, keeping the count first', () => {
    expect(says(cnc.verdict.headline)).toBe(
      'CNC Machines: 126 machines on the register. 21 of the 125 measured lose at least twice the fleet’s average breakdown hours.',
    );
  });

  it('cards machines, never categories: the heaviest five, then the old ones that also lose hours', () => {
    const [hours, old] = rankSignals(cnc.fix!.signals);
    expect(hours!.entities?.map((e) => e.label)).toEqual([
      'TMC-2',
      'TC-5',
      'VC-28',
      'TC-7',
      'TC-13',
    ]);
    expect(hours!.sizeSub).toBe('the top 5 of 21 · fleet average 24.5 h a machine');
    expect(old!.title).toBe('TC-5: 22 years old, 175.1 h of breakdowns');
    expect(old!.entities?.[0]).toMatchObject({ kind: 'machine', id: 'TC-5' });
    expect(JSON.stringify(cnc.fix!.signals)).not.toMatch(/target/i);
  });

  it('ranks every measured machine worst first, each a chip, its cell a chip', () => {
    const worst = cnc.fix!.worst!;
    expect(worst.rows).toHaveLength(125);
    expect(worst.rows[0]![0]!.chip).toMatchObject({ kind: 'machine', id: 'TMC-2' });
    expect(worst.rows[0]!.find((cell) => cell.chip?.kind === 'cell')).toBeDefined();
  });

  it('shows the five worst machines first, as the S03 wireframe does, with Show all for the rest', () => {
    expect(cnc.fix!.top).toBe(5);
    expect(cnc.fix!.showAll).toBe('Show all 125 machines');
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        // The breakdown layers live on the register's parked view (Bhaven's review row 25).
        { initialEntries: ['/analytics/machines?screen=registers&show=breakdowns'] },
        createElement(RegistersView, { model, nav: [], title: 'R' }),
      ),
    );
    const list = html.slice(html.indexOf('Machines, worst first'), html.indexOf('v2-show-detail'));
    expect(list.match(/<tr[\s>]/g)).toHaveLength(1 + 5);
    expect(list).toContain('>TMC-2<');
    expect(list).toContain('Show all 125 machines');
  });

  it('claims nothing about a register the age figure did not measure', () => {
    const dg = model.pages.find((page) => page.id === 'dg')!;
    expect(dg.fix).toBeUndefined();
    expect(says(dg.verdict.headline)).toBe('DG Sets: 3 machines on the register.');
  });

  it('keeps every table it had: the Fix-first layer adds, never replaces', () => {
    expect(cnc.tables.map((table) => table.id)).toEqual(
      expect.arrayContaining(['controllers', 'makes', 'list']),
    );
  });

  it('with no age figure in the reply, no page has a Fix-first layer', () => {
    const bare = { ...reply, figures: reply.figures.filter((f) => f.key !== 'a8-age') };
    expect(registersModel(bare, t)!.pages.every((page) => page.fix === undefined)).toBe(true);
  });

  it('measures from what the live engine emits: a8-age with bands only, the hours in the machine-page records', () => {
    const hours = hoursByMachine(reply);
    const age = reply.figures.find((f) => f.key === 'a8-age')!;
    const bandsOnly = {
      pages: [{ page: 'a8', title: 'Age Analysis', kpis: [], tables: [] }],
    };
    const byMachine = Object.fromEntries(
      [...hours].map(([code, h], i) => [
        `uuid-${i}`,
        { machine: { id: `uuid-${i}`, code }, breakdowns: { count: 1, hours: h } },
      ]),
    );
    byMachine['uuid-off'] = {
      machine: { id: 'uuid-off', code: 'DG-1' },
      breakdowns: null,
    } as never;
    const engine = {
      ...reply,
      figures: [
        ...reply.figures.filter((f) => f.key !== 'a8-age'),
        { ...age, value: bandsOnly },
        { ...age, key: 'machine-page', screen: 'machine-page', value: { byMachine } },
      ],
    };
    expect(hoursByMachine(engine).size).toBe(125);
    const live = registersModel(engine, t)!.pages.find((page) => page.id === 'machines')!;
    expect(live.fix!.worst!.rows).toHaveLength(125);
    expect(live.fix!.signals.length).toBeGreaterThan(0);
    expect(says(live.verdict.headline)).toBe(says(cnc.verdict.headline));
  });

  it('with neither source in the reply no machine is measured, so no card and no all-clear', () => {
    const none = {
      ...reply,
      figures: reply.figures.map((f) =>
        f.key === 'a8-age' ? { ...f, value: { pages: [{ page: 'a8', kpis: [], tables: [] }] } } : f,
      ),
    };
    expect(hoursByMachine(none).size).toBe(0);
    expect(registersModel(none, t)!.pages.every((page) => page.fix === undefined)).toBe(true);
  });
});
