// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../../i18n/index.js';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import { CONFIG, DETAIL } from '../fixture.js';
import { PmClose } from './PmClose.js';

/** The plant's form on the PM close (ADR 0275): its words, under its sections. Made-up form. */
const FORM: PmChecklistItem[] = [
  { id: '1', kind: 'tick', point: 1, label: 'Clean the made-up slide.', section: 'Mechanical' },
  { id: '2', kind: 'tick', point: 2, label: 'Grease the made-up chain.', section: 'Mechanical' },
  {
    id: '3',
    kind: 'tick',
    point: 3,
    label: 'Clean the panel.',
    section: 'Electrical / Electronics',
  },
  { id: '4', kind: 'tick', point: 4 },
];

const html = renderToStaticMarkup(
  createElement(PmClose, {
    detail: {
      ...DETAIL,
      pmPlan: {
        id: '00000000-0000-4000-8000-000000000001',
        machineId: null,
        category: null,
        title: 'Made-up PM',
        intervalDays: 91,
        meterInterval: null,
        meterTolerance: null,
        lastMeterReading: null,
        lastDoneOn: null,
        checklist: FORM,
        active: true,
      } as never,
    },
    config: CONFIG,
    personId: 'p2',
    pending: false,
    error: null,
    command: async () => true,
    onExit: () => undefined,
  }),
);

describe('the PM close shows the plant form', () => {
  it('prints each point with its words under its section, in the form’s order', () => {
    expect(html).toContain('1. Clean the made-up slide.');
    expect(html).toContain('3. Clean the panel.');
    expect(html.indexOf('Mechanical')).toBeLessThan(html.indexOf('2. Grease'));
    expect(html.indexOf('Electrical / Electronics')).toBeLessThan(html.indexOf('3. Clean'));
    // A point the plan gives no words keeps its number.
    expect(html).toContain('Point 4');
  });
});
