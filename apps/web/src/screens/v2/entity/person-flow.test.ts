// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import type { Person } from '@uptimo/shared/config';
import { fill } from '../../../i18n/fill.js';
import { realReply } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { entityModel } from './adapter.js';

const t: Translate = (key, values) =>
  fill((en as Record<string, string>)[key] ?? key, values ?? {});
const people: Person[] = [
  { id: 'p-1', name: 'Person 51', team: 'Maintenance', title: 'Technician', active: true },
];

/** Bhaven's review row 70: a person's page links to their own work flow. */
describe('a person’s drawer', () => {
  it('links to their work flow by their id, worded for the reader', () => {
    const model = entityModel(
      { kind: 'person', id: 'person-51' },
      { machines: [], people, open: [], reply: realReply() },
      t,
    );
    if (model?.kind !== 'person') throw new Error('not a person');
    expect(model.person.flowHref).toBe('/analytics/work-flow?person=p-1');
    expect(model.words.flow).toBe('Their work flow');
  });
});
