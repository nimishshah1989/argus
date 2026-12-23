// ADR 0316: production's requests print on the PM report sheet with maintenance's answers. Made-up plant and people.
import { describe, expect, it } from 'vitest';
import { renderPmReportHtml, type PmPdfInput } from '../src/modules/reports/pm-pdf-template.js';

const AT = '2026-12-22T06:30:00.000Z';
const sheet = (requests?: PmPdfInput['requests']) =>
  renderPmReportHtml({
    ...{ tenant: { name: 'Demo Works', timeZone: 'Asia/Kolkata' }, ref: 'PM-7', numbered: true },
    ...{ machine: { code: 'TC-9', category: 'Turning Center', cell: '2' }, planTitle: 'PM' },
    ...{ plannedOn: '2026-12-20', doneOn: '2026-12-22', items: [], doneBy: [], requests },
    report: { total: 0, undone: [], readings: {}, comments: '', doneBy: null },
    generatedAt: new Date(AT),
  });

describe('requests on the PM report PDF', () => {
  it('prints each request with who and when, and its answer or that it has none', () => {
    const html = sheet([
      {
        ...{ id: 'r1', text: 'Leak <near> the chuck', by: 'Operator One', at: AT },
        answer: { text: 'Hose changed', by: 'Tech One', at: AT },
      },
      { id: 'r2', text: 'Door is hard to slide', by: 'Operator One', at: AT, answer: null },
    ]);
    expect(html).toContain('Request from production');
    expect(html).toContain('Leak &lt;near&gt; the chuck');
    expect(html).toContain('Hose changed');
    expect(html).toContain('Tech One, 22 Dec 2026');
    expect(html.match(/Not answered/g)).toHaveLength(1);
  });

  it('a PM without requests has no block', () => {
    expect(sheet([])).not.toContain('Request from production');
    expect(sheet()).not.toContain('Request from production');
  });
});
