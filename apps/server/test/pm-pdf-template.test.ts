// ADR 0276 rule 6: the PM report sheet follows the plant's own form (its number from `audit.forms`, `pmReport`) and, until everyone has signed, says what is missing.
// Made-up plant, machine, people and points.
import { describe, expect, it } from 'vitest';
import { renderPmReportHtml, type PmPdfInput } from '../src/modules/reports/pm-pdf-template.js';

const AT = '2026-12-22T06:30:00.000Z';
const SIGNER = { personId: '00000000-0000-4000-8000-000000000001', name: 'Tech One', at: AT };

function input(patch: Partial<PmPdfInput['report']> = {}): PmPdfInput {
  return {
    tenant: { name: 'Demo Works', timeZone: 'Asia/Kolkata' },
    ref: 'PM-7',
    numbered: true,
    machine: { code: 'TC-9', category: 'Turning Center', cell: '2' },
    planTitle: 'Preventive maintenance',
    plannedOn: '2026-12-20',
    doneOn: '2026-12-22',
    items: [
      {
        id: '1',
        kind: 'tick',
        point: 1,
        label: 'Check the lubrication oil level',
        section: 'Mechanical',
      },
      { id: '2', kind: 'tick', point: 2, section: 'Mechanical' },
      {
        id: '3.bx',
        kind: 'reading',
        point: 3,
        metric: 'bx',
        label: 'Backlash: X',
        unit: 'mm',
        section: 'Measurement',
      },
      {
        id: '3.bz',
        kind: 'reading',
        point: 3,
        metric: 'bz',
        label: 'Backlash: Z',
        unit: 'mm',
        section: 'Measurement',
      },
    ],
    report: {
      total: 2,
      undone: ['2'],
      readings: { '3.bx': 0.012 },
      comments: 'Panel fan noisy',
      doneBy: null,
      notes: { '1': 'Topped up' },
      sectionComments: { Mechanical: 'Way covers worn' },
      undoneReason: 'Spare not in stock',
      ...patch,
    },
    doneBy: ['Tech One', 'Tech Two'],
    generatedAt: new Date(AT),
  };
}

describe('the PM report sheet', () => {
  it('prints the form: doc no, machine, dates, points by section with notes, readings and remarks', () => {
    const html = renderPmReportHtml({ ...input(), formNo: 'QA-PM-10' });
    expect(html).toContain('Doc no: QA-PM-10');
    // A company that has typed no number prints none, never another company's.
    expect(renderPmReportHtml(input())).not.toContain('Doc no');
    expect(html).toContain('P.M report (Turning Center)');
    expect(html).toContain('20-12-2026');
    expect(html).toContain('Check the lubrication oil level');
    expect(html).toContain('Note: Topped up');
    expect(html).toContain('Point 2');
    // A measurement prints once, with its axes under it (the plant's sheet), not one numbered row per axis.
    expect(html.match(/Backlash \(mm\)/g)).toHaveLength(1);
    expect(html).toMatch(/X <strong class="reading">0\.012<\/strong>/);
    expect(html).toMatch(/Z <strong class="reading">—<\/strong>/);
    expect(html).toContain('<th class="axes">Reading</th>');
    expect(html).toContain('Way covers worn');
    expect(html).toContain('Spare not in stock');
    expect(html).toContain('Tech One, Tech Two');
  });

  it('carries a status line naming every missing signature, and none once all three have signed', () => {
    expect(renderPmReportHtml(input({ signoffs: {} }))).toContain(
      'Draft: Not signed by maintenance · Not handed over to production · Not reviewed',
    );
    // filed before sign-off was in the app: no draft line
    expect(renderPmReportHtml(input())).not.toContain('Draft:');
    const half = renderPmReportHtml(input({ signoffs: { maintenance: SIGNER } }));
    expect(half).toContain('Draft: Not handed over to production · Not reviewed');
    const all = renderPmReportHtml(
      input({
        signoffs: {
          maintenance: SIGNER,
          production: SIGNER,
          review: { ...SIGNER, remarks: 'Fine' },
        },
      }),
    );
    expect(all).not.toContain('Draft:');
    expect(all).toContain('Fine');
  });

  it('says a job is not numbered yet instead of printing its provisional reference', () => {
    const html = renderPmReportHtml({ ...input(), ref: 'PMD-3', numbered: false });
    expect(html).toContain('PM, not numbered yet');
    expect(html).not.toContain('PMD-3');
  });
});
