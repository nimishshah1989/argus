import { describe, expect, it } from 'vitest';
import type { ListItemReply } from '@uptimo/shared/plant-settings';
import type { CrudCtx } from '../../../patterns/crud-spec.js';
import { LIST_PAGES } from './lists-specs.js';

/** Live demo check, 23 Dec: each machine category row printed its register twice (under the label and in its column). */
describe('a machine category row', () => {
  it('names its register once, in the Register column', () => {
    const spec = LIST_PAGES.find((p) => p.page === 'machine_category')!.spec;
    const row = {
      id: 'x',
      code: 'VMC',
      label: 'Vertical machining centre',
      tag: 'CNC',
      active: true,
    } as unknown as ListItemReply;
    const ctx = {
      t: (k: string) => k,
      lookups: { segments: [{ code: 'CNC', name: 'CNC machines' }] },
    } as unknown as CrudCtx;
    expect(spec.look?.(row, ctx).sub ?? '').toBe('');
    expect(spec.columns?.map((col) => col.labelKey)).toEqual(['lists.field.register']);
  });
});
