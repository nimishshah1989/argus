import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PmDayItem } from '@uptimo/shared/pm-day';
import { DayTable } from './DayTable.js';
import { PM_DAY_SAMPLE as sample } from './sample.js';
import '../../../i18n/index.js';

const draw = (over: Partial<PmDayItem>): string =>
  renderToStaticMarkup(
    h(
      MemoryRouter,
      null,
      h(DayTable, {
        reply: { ...sample, items: [{ ...sample.items[0]!, stage: 'in_progress', ...over }] },
        known: () => true,
        onOpen: () => undefined,
        t: (key) => key,
      }),
    ),
  );

describe('where a PM of the day stands', () => {
  it('reads as every PM screen does: scheduled until somebody starts the job', () => {
    expect(draw({ jobStatus: 'open' })).toContain('Scheduled');
    expect(draw({ jobStatus: 'in_progress' })).toContain('Being worked');
    expect(draw({ jobStatus: 'waiting' })).toContain('Paused');
  });
});
