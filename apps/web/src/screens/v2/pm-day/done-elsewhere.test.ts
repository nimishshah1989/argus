import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PmDayItem, PmDayReply } from '@uptimo/shared/pm-day';
import { DayTable } from './DayTable.js';
import { dayTiles } from './model.js';
import { PM_DAY_SAMPLE as sample } from './sample.js';
import '../../../i18n/index.js';

const t = (key: string, values?: Record<string, string | number>): string =>
  values ? `${key} ${Object.values(values).join('/')}` : key;
const tile = (reply: PmDayReply, id: string) => dayTiles(reply, t).find((one) => one.id === id)!;

const early: PmDayItem = {
  ...sample.items[0]!,
  stage: 'done',
  doneOn: '2026-12-23',
  people: [],
  standardMinutes: 210,
};
const only: PmDayReply = { ...sample, items: [early] };

describe('a PM closed before its planned day (live demo check, 23 Dec)', () => {
  it('is not work of the day, and the page never says it has its people', () => {
    expect(tile(only, 'pmday.pms')).toMatchObject({
      value: '0',
      sub: 'pmday.fig.pms.elsewhere 1',
    });
    expect(tile(only, 'pmday.time')).toMatchObject({ value: '–', sub: 'pmday.fig.time.nothing' });
  });

  it('is left out of the count beside the PMs still to do, and said so', () => {
    const both = tile({ ...sample, items: [early, sample.items[2]!] }, 'pmday.pms');
    expect(both).toMatchObject({
      value: '1',
      sub: 'pmday.fig.pms.sub 1. pmday.fig.pms.elsewhere 1',
      status: 'watch',
    });
  });

  it('stays in the list, with the day it was done', () => {
    const html = renderToStaticMarkup(
      h(
        MemoryRouter,
        null,
        h(DayTable, { reply: only, known: () => true, onOpen: () => undefined, t }),
      ),
    );
    expect(html).toContain('pmday.nobody.done');
    expect(html).toMatch(/pmday\.stage\.doneOn Wed/);
  });

  it('counts as before when it was done on the day itself', () => {
    const same = { ...only, items: [{ ...early, doneOn: sample.day }] };
    expect(tile(same, 'pmday.pms')).toMatchObject({ value: '1', sub: 'pmday.fig.pms.closed' });
    expect(tile(same, 'pmday.time').value).toBe('3 h 30 min');
  });
});
