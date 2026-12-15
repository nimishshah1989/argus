import { describe, expect, it } from 'vitest';
import { workFlowSample } from './sample.js';
import { engaged, quietFacts } from './quiet.js';

describe('Work Flow without Start and Stop', () => {
  const m = workFlowSample(null).metrics;
  const none = { rows: 0, of: m.raised };

  it('keeps every figure that has data behind it', () => {
    expect(quietFacts(m).size).toBe(0);
  });

  it('drops the figures that only fill in from logged work', () => {
    const quiet = quietFacts({
      ...m,
      response: { ...m.response, coverage: none },
      handsOn: { ...m.handsOn, coverage: none },
      pausedJobs: 0,
      pauses: 0,
      loggedMin: 0,
      sharedJobs: 0,
    });
    expect([...quiet]).toEqual(['response', 'handsOn', 'paused', 'logged', 'shared']);
  });

  it('shows only people who logged work and counts the rest', () => {
    const rows = [{ person: { workedMin: 90 } }, { person: { workedMin: 0 } }];
    expect(engaged(rows)).toEqual({ shown: [rows[0]], idle: 1 });
  });
});
