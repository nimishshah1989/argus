import type { AuditPackSummary } from '@uptimo/shared';

const figures = { pmCompliance: 80, breakdowns: 4, mttr: null, mtbf: 120, availability: 97.5 };

/** A small, made-up summary: what the screen's tests and the card guard draw. */
export const auditPackFixture: AuditPackSummary = {
  from: '2026-11-01',
  to: '2026-11-30',
  previous: { from: '2026-10-02', to: '2026-10-31' },
  ready: 40,
  figures,
  previousFigures: { ...figures, pmCompliance: 70 },
  forms: {},
  registers: [
    {
      id: 'machines',
      title: 'Machine list',
      clauses: '7.1.3',
      rows: 12,
      headerMissing: ['Form no.'],
      gaps: [],
      ready: 50,
    },
    {
      id: 'pm',
      title: 'PM register',
      clauses: '8.5.1.5',
      rows: 3,
      headerMissing: [],
      gaps: ['No checklist on 2 machines'],
      ready: 50,
    },
  ],
};
