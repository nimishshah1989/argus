import { describe, expect, it } from 'vitest';
import type { Segment } from '../../../api.js';
import { choiceGroups } from './GroupChoice.js';

const segment = (code: string, sort: number): Segment => ({
  id: code,
  code,
  name: `${code} machines`,
  sort,
  show_on_board: true,
  group_by: '',
});

// Bhaven's review row 57, 21 Dec: "unable to see this". The choice lists every category of the plant, not only the
// ones with breakdowns, so it is there to find on a plant whose other categories have none yet.
describe('the machine category choice', () => {
  it("lists the plant's categories other than CNC, in the plant's order, by the code the engine groups by", () => {
    const segments = [segment('Utilities', 3), segment('CNC', 1), segment('Conventional', 2)];
    expect(choiceGroups(segments, [])).toEqual(['Conventional', 'Utilities']);
  });

  it('adds a category the engine found breakdowns in that is not a segment, once', () => {
    const segments = [segment('CNC', 1), segment('DG', 2)];
    expect(choiceGroups(segments, ['DG', 'Robot'])).toEqual(['DG', 'Robot']);
  });

  it('is empty on a plant with CNC alone and no other breakdowns', () => {
    expect(choiceGroups([segment('CNC', 1)], [])).toEqual([]);
  });
});
