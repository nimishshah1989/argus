// ADR 0276: only a PM's provisional PMD- reference is renumbered when its report is filed. A PM job raised before
// the change (WR- from the old generator, or a BD- job) keeps its number when it closes, so work already open on the
// day of the release opens and closes as before.
import { describe, expect, it } from 'vitest';
import { isUnnumberedPm } from '../src/modules/tickets/repo/pm-number.js';

describe('which PM references are renumbered on filing', () => {
  it('renumbers only the provisional PMD- reference', () => {
    expect(isUnnumberedPm('PMD-12')).toBe(true);
    expect(isUnnumberedPm('WR-51479')).toBe(false);
    expect(isUnnumberedPm('BD-0626')).toBe(false);
    expect(isUnnumberedPm('PM-4')).toBe(false);
  });
});
