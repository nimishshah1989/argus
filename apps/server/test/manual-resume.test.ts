import { describe, expect, it } from 'vitest';
import { stalledJobs } from '../src/modules/ai/manuals/resume.js';

/** Reading and vector jobs that used up their retries are sent again when the worker starts (made-up ids). */
const T = '00000000-0000-4000-8000-000000000001';
const at = (m: number) => new Date(Date.UTC(2027, 0, 1, 18, m));
const job = (doc: string, state: string, m: number, first = 1) => ({
  state: state as 'failed',
  createdOn: at(m),
  data: { tenantId: T, documentId: doc, first },
});

describe('stalled manual jobs', () => {
  it('sends again the newest job of a manual whose last job failed for good', () => {
    expect(stalledJobs([job('d1', 'completed', 1, 91), job('d1', 'failed', 2, 97)])).toEqual([
      { tenantId: T, documentId: 'd1', first: 97 },
    ]);
  });

  it('leaves a manual alone while one of its jobs still waits or runs', () => {
    for (const alive of ['created', 'retry', 'active'])
      expect(stalledJobs([job('d1', 'failed', 1, 97), job('d1', alive, 2, 97)])).toEqual([]);
    expect(stalledJobs([job('d1', 'active', 1, 97), job('d1', 'failed', 2, 97)])).toEqual([]);
  });

  it('leaves a manual whose newest job finished, and ignores jobs without a manual', () => {
    expect(stalledJobs([job('d1', 'failed', 1), job('d1', 'completed', 2)])).toEqual([]);
    expect(stalledJobs([{ state: 'failed', createdOn: at(1), data: { nope: 1 } }])).toEqual([]);
  });
});
