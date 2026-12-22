// @vitest-environment node
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { answerKey, realT } from '../printed-page/test-support.js';
import { annualReportModel, FIGURE } from './adapter.js';

/** Demo test 22 Dec: a year with no machines added said "0 machines were added this year; X added the most (0)". */
type Table = { title: string; header: string[]; rows: string[][] };

function withNothingAdded(): ReturnType<typeof answerKey> {
  const reply = structuredClone(answerKey('annual-report', FIGURE, 42));
  const figure = reply.figures.find((f) => f.key === FIGURE)!;
  for (const page of (figure.value as { pages: { tables: Table[] }[] }).pages)
    for (const table of page.tables) {
      const at = table.header.indexOf('Added');
      if (at >= 0) for (const row of table.rows) row[at] = '0';
    }
  return reply;
}

describe('the machines-added line', () => {
  it('says nothing when no machine was added this year', () => {
    expect(annualReportModel(withNothingAdded(), realT)!.takeaways['added']?.text ?? '').toBe('');
  });
});
