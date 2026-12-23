import { describe, expect, it } from 'vitest';
import { codeLabels } from './live.js';

/** Coordinator, 23 Dec: "What is different" showed bare codes (ATC, M, E); they take the plant's names. */
describe('Compare code names', () => {
  it('takes the failure-code names, skips labels that only repeat the code, and cuts a long note', () => {
    expect(
      codeLabels({
        maint_code: [
          { code: 'E', label: 'E' },
          { code: 'ZZ', label: 'Zig zag' },
        ],
        failure_code: [
          { code: 'E', label: 'Electronics/Electrical' },
          { code: 'NO DT', label: 'No Downtime — attended outside production hours' },
        ],
      }),
    ).toEqual({ E: 'Electronics/Electrical', 'NO DT': 'No Downtime', ZZ: 'Zig zag' });
  });
});
