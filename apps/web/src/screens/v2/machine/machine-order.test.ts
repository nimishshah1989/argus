// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { ENGINE_DATA } from '../../../../../../packages/domain/test/answer-key/fixture.js';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { machinePageModel } from './adapter.js';
import { nameplateHtml, nameplateText } from './copy-nameplate.js';
import { MachineView } from './View.js';

const t = (key: string, values?: Record<string, string | number>) =>
  i18n.t(key, { ...values }) as string;

describe('copy nameplate (Bhaven review row 42)', () => {
  const facts = [
    { id: 'make', label: 'Make', value: 'Feeler <Taiwan>' },
    { id: 'serial', label: 'Serial no', value: 'H5B034' },
  ];

  it('is a two-column table, one row per field, escaped, with no colour named', () => {
    const html = nameplateHtml('HMC-2 · Nameplate', facts);
    expect(html.match(/<tr>/g)).toHaveLength(2);
    expect(html).toContain('<th style="border:1px solid;');
    expect(html).toContain('Feeler &lt;Taiwan&gt;');
    expect(html).toContain('<caption');
    expect(html).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
  });

  it('has a plain-text twin with a tab between field and value', () => {
    expect(nameplateText('HMC-2 · Nameplate', facts)).toBe(
      'HMC-2 · Nameplate\nMake\tFeeler <Taiwan>\nSerial no\tH5B034',
    );
  });
});

describe("the machine page in Bhaven's order (rows 41 to 48)", () => {
  const reply = realReply();
  const machines = ENGINE_DATA.machines.map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));
  const model = machinePageModel(
    reply,
    { param: 'HMC-2', machines, tickets: [], timeZone: 'Asia/Kolkata' },
    t,
  )!;
  const page = (address: string) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: [address] },
        createElement(MachineView, { model, nav: [], title: 'HMC-2' }),
      ),
    );

  it('reads nameplate, copy, key figures, PM, spares, and the breakdowns last', () => {
    const html = page('/analytics/machines/HMC-2');
    const at = (text: string) => html.indexOf(text);
    const order = [
      'Nameplate',
      'Copy nameplate',
      'aria-label="Age"',
      'aria-label="MTBF"',
      'Critical spares',
      'Breakdown history',
    ];
    for (const text of order) expect(at(text)).toBeGreaterThan(-1);
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b));
    // the breakdown sentence sits in the summary, under everything else
    expect(at(model.verdict.context)).toBeGreaterThan(at('Critical spares'));
    expect(model.keyFigures.map((k) => k.id)).toEqual([
      'age',
      'floor-area',
      'connected-load',
      'running-load',
      'breakdown-hours',
      'mttr',
      'mtbf',
      'pm-hours',
    ]);
  });

  it('draws a parked block again behind its address', () => {
    expect(page('/analytics/machines/HMC-2?park=reliability')).toContain('Reliability fit');
    expect(page('/analytics/machines/HMC-2?park=tasks')).toContain('Open tasks');
  });
});
