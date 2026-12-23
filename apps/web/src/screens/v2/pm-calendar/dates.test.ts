import type { TFunction } from 'i18next';
import type { PmCalendarItem, PmCalendarReply } from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pmCalendarModel } from './adapter.js';

/**
 * ADR 0148 on the calendar screen: a planned PM date is keyed by its own id (a machine can hold two in six weeks),
 * says its stage in words, and an ended one carries its own icon state and cannot be dragged. The write goes to the
 * date's own move; a plan's projection and a job no date holds keep the old move with its rules.
 */

const t = ((key: string, values: Record<string, unknown> = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values[name] ?? ''),
  )) as unknown as TFunction;

const ID = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const item = (over: Partial<PmCalendarItem>): PmCalendarItem => ({
  occurrenceId: ID(1),
  stage: 'proposed',
  planId: ID(50),
  machineId: ID(90),
  machineCode: 'VMC-01',
  title: 'Preventive maintenance (CE-MTN-F-02)',
  dueOn: '2026-12-21',
  scheduledOn: '2026-12-21',
  toleranceDays: 2,
  ticketId: null,
  status: 'planned',
  movable: true,
  crowded: false,
  suggestedOn: null,
  ...over,
});

const GRID = { from: '2026-11-30', to: '2027-01-10', today: '2026-12-15', cap: 1 };
const model = (items: PmCalendarItem[]) =>
  pmCalendarModel(
    {
      calendar: { ...GRID, items } as PmCalendarReply,
      compliance: undefined,
      asOf: '2026-12-15',
      canMove: true,
    },
    t,
  );

describe('planned PM dates on the calendar', () => {
  it('keys two dates of one machine apart, each with its own handle', () => {
    const shown = model([
      item({ occurrenceId: ID(1), scheduledOn: '2026-12-02', stage: 'done', movable: false }),
      item({ occurrenceId: ID(2), scheduledOn: '2026-12-30' }),
    ]);
    expect(shown.jobs.map((j) => j.id)).toEqual([ID(1), ID(2)]);
    expect(shown.events.map((e) => e.id)).toEqual([ID(1), ID(2)]);
    expect(shown.jobs[1]!.handle).toEqual({
      occurrenceId: ID(2),
      machineId: ID(90),
      planId: ID(50),
      ticketId: null,
    });
  });

  it('says a date’s stage in words, and marks a done or missed date so it is not drawn as still to do', () => {
    const shown = model([
      item({ occurrenceId: ID(1), stage: 'missed', movable: false }),
      item({ occurrenceId: ID(2), stage: 'done', movable: false, scheduledOn: '2026-12-22' }),
      item({ occurrenceId: ID(3), stage: 'confirmed', scheduledOn: '2026-12-23' }),
    ]);
    expect(shown.jobs.map((j) => j.statusWord)).toEqual(['Missed', 'Done', 'Approved']);
    expect(shown.events.map((e) => [e.ended, e.movable])).toEqual([
      ['missed', false],
      ['done', false],
      [undefined, true],
    ]);
    expect(shown.events[0]!.aria).toContain('Missed');
  });

  it('reads a raised job nobody has started as scheduled, and a started one as being worked', () => {
    const shown = model([
      item({ occurrenceId: ID(1), stage: 'in_progress', jobStatus: 'open' }),
      item({ occurrenceId: ID(2), stage: 'in_progress', jobStatus: 'working' }),
    ]);
    expect(shown.jobs.map((j) => j.statusWord)).toEqual(['Scheduled', 'Being worked']);
  });

  it('keeps the old words for a plan’s projection and a job no date holds', () => {
    const shown = model([
      item({ occurrenceId: null, stage: null }),
      item({
        occurrenceId: null,
        stage: null,
        planId: null,
        ticketId: ID(7),
        status: 'open',
        machineCode: 'TC-02',
        machineId: ID(91),
      }),
    ]);
    expect(shown.jobs.map((j) => [j.id, j.statusWord])).toEqual([
      ['VMC-01', t('pm.calendar.legend.planned')],
      [ID(7), t('pm.calendar.legend.open')],
    ]);
  });
});

describe('the calendar’s write, by what the chip is', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('../pm-dates/api.js');
    vi.doUnmock('../../../api.js');
  });

  const load = async () => {
    const movePmDate = vi.fn(async () => ({ plannedOn: '2026-12-23' }));
    const schedulePm = vi.fn(async () => ({
      ticketId: ID(7),
      ref: 'PM-1',
      scheduledOn: '2026-12-25',
      created: false,
    }));
    vi.doMock('../pm-dates/api.js', () => ({ movePmDate }));
    vi.doMock('../../../api.js', () => ({ schedulePm }));
    const { sendPmMove } = await import('./send.js');
    return { sendPmMove, movePmDate, schedulePm };
  };
  const body = { machineId: ID(90), planId: ID(50), ticketId: null, scheduledOn: '2026-12-23' };

  it('moves a planned date itself, so production is asked again', async () => {
    const m = await load();
    expect(await m.sendPmMove({ ...body, occurrenceId: ID(1) }, 'k')).toEqual({
      scheduledOn: '2026-12-23',
    });
    expect(m.movePmDate).toHaveBeenCalledWith(ID(1), 'move', { plannedOn: '2026-12-23' });
    expect(m.schedulePm).not.toHaveBeenCalled();
  });

  it('moves a plan’s projection by the old move, so its Monday–Saturday and tolerance rules hold', async () => {
    const m = await load();
    await m.sendPmMove({ ...body, occurrenceId: null, scheduledOn: '2026-12-24' }, 'key-0');
    expect(m.schedulePm).toHaveBeenCalledWith(
      { machineId: ID(90), planId: ID(50), ticketId: null, scheduledOn: '2026-12-24' },
      'key-0',
    );
    expect(m.movePmDate).not.toHaveBeenCalled();
  });

  it('moves a job no date holds by the old move, under the attempt’s key and without the date id', async () => {
    const m = await load();
    const job = {
      ...body,
      occurrenceId: null,
      planId: null,
      ticketId: ID(7),
      scheduledOn: '2026-12-25',
    };
    await m.sendPmMove(job, 'key-1');
    expect(m.schedulePm).toHaveBeenCalledWith(
      { machineId: ID(90), planId: null, ticketId: ID(7), scheduledOn: '2026-12-25' },
      'key-1',
    );
  });
});

describe('the other PM types on the calendar (ADR 0278)', () => {
  const weekly = (day: string) =>
    item({
      occurrenceId: null,
      stage: null,
      planId: ID(60),
      title: 'Weekly round',
      typeName: 'Weekly round',
      scheduledOn: day,
      movable: false,
    });

  it('keys each round of one plan apart, names it on the chip, and leaves the full PM’s chip as it was', () => {
    const shown = model([weekly('2026-12-16'), weekly('2026-12-23'), item({})]);
    expect(new Set(shown.events.map((e) => e.id)).size).toBe(3);
    expect(shown.events.map((e) => e.kind)).toEqual(['Weekly round', 'Weekly round', undefined]);
  });

  it('waits for nobody when production is not asked', () => {
    const [asked, direct] = model([
      weekly('2026-12-16'),
      { ...weekly('2026-12-23'), direct: true },
    ]).events;
    expect([asked!.look?.icon, direct!.look?.icon]).toEqual(['clock', 'decision']);
  });

  it('counts the shown month’s checks per day, and has no table without them', () => {
    const check = (day: string) => ({ typeId: ID(70), name: 'Daily check', day, machines: 12 });
    const shown = pmCalendarModel(
      {
        calendar: { ...GRID, items: [], checks: [check('2026-12-16'), check('2027-01-02')] },
        compliance: undefined,
        asOf: '2026-12-15',
        canMove: true,
      },
      t,
    );
    expect(shown.checks).toMatchObject([
      { name: 'Daily check', machines: 12, day: { iso: '2026-12-16' } },
    ]);
    expect(model([]).checks).toEqual([]);
  });
});
