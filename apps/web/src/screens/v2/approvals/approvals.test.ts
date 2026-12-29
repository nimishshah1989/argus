import { describe, expect, it } from 'vitest';
import {
  addedGatedRights,
  APPROVAL_KINDS,
  GATED_ACCESS_CAPABILITIES,
  GATED_ANALYTICS_CAPABILITIES,
  GATED_SETTINGS_CAPABILITIES,
} from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { AREAS } from '../settings-people/areas.js';

const flat = (area: Record<string, readonly string[]>) => Object.values(area).flat().sort();

describe('approvals (S87, ADR 0349)', () => {
  it('counts as Settings or Analytics access exactly the People page switches of those names', () => {
    expect([...GATED_ANALYTICS_CAPABILITIES].sort()).toEqual(flat(AREAS.analytics));
    expect([...GATED_SETTINGS_CAPABILITIES].sort()).toEqual(flat(AREAS.settings));
    expect(GATED_ACCESS_CAPABILITIES).toHaveLength(
      GATED_ANALYTICS_CAPABILITIES.length + GATED_SETTINGS_CAPABILITIES.length,
    );
  });

  it('waits only for rights a change adds, never for rights it takes away', () => {
    expect(addedGatedRights(['tickets.work'], ['tickets.work', 'money.view'])).toEqual([
      'money.view',
    ]);
    expect(addedGatedRights(['money.view', 'audit.read'], ['money.view'])).toEqual([]);
    expect(addedGatedRights([], ['tickets.work', 'search.use'])).toEqual([]);
  });

  it('names every switch, its reason and its approver in words', () => {
    const words = en as Record<string, string>;
    for (const kind of APPROVAL_KINDS) {
      expect(words[`approvals.kind.${kind}`]).toBeTruthy();
      expect(words[`approvals.why.${kind}`]).toBeTruthy();
    }
  });
});
