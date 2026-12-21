import { describe, expect, it } from 'vitest';
import { body, parseJobs, reasons } from './alert.js';

const scored = (integrity: 'green' | 'red', extra: 'green' | 'missing' = 'green') => ({
  total: 60,
  areas: [
    { id: 'integrity', name: 'Data integrity', status: integrity, detail: '3 problem rows' },
    { id: 'links', name: 'Broken links', status: extra, detail: 'the link check' },
  ],
});
const ok = {
  code: 'success',
  sonar: 'success',
  stack: 'success',
  demo: 'success',
  score: 'success',
};

describe('nightly readiness alert (ADR 0243)', () => {
  it('stays quiet on a healthy night, whatever the score', () => {
    expect(reasons(scored('green'), ok)).toEqual([]);
  });

  it('alerts on a failed or cancelled check job', () => {
    expect(reasons(scored('green'), { ...ok, stack: 'failure', demo: 'cancelled' })).toEqual([
      'The `stack` job ended failure.',
      'The `demo` job ended cancelled.',
    ]);
  });

  it('alerts on red data integrity and on a check with no result', () => {
    const why = reasons(scored('red', 'missing'), ok);
    expect(why).toEqual([
      'Broken links: no result (the link check).',
      'Data integrity is red: 3 problem rows.',
    ]);
  });

  it('alerts when there is no score at all', () => {
    expect(reasons(undefined, ok)).toEqual(['The run produced no score.']);
  });

  it('reads the job results the workflow passes', () => {
    expect(parseJobs(' code=success  stack=failure ')).toEqual({
      code: 'success',
      stack: 'failure',
    });
  });

  it('links the run in the issue body', () => {
    expect(body(['x'], scored('green'), 'https://run')).toContain('https://run');
  });
});
