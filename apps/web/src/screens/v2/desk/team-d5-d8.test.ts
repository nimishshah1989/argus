// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Config, Ticket } from '../../../api.js';
import { realT } from '../printed-page/test-support.js';
import { attendingOf } from '../board/attend.js';
import { fixtureConfig } from '../board/fixture.js';
import { mineModel, teamModel } from './team-adapter.js';
import { mineFixture, teamFixture } from './team-fixture.js';
import { jobsOf } from './team-model.js';

/** Bhaven's demo-test notes (22 Dec) D5 and D8, ADR 0295. */
describe('D8: a closed or cancelled row never repeats its machine', () => {
  it('Mine and Team closed rows print the problem (and the repair time) under the machine', () => {
    const team = teamModel(teamFixture, realT);
    const rows = [
      ...mineModel(mineFixture, realT).closed,
      ...team.closed.rows,
      ...team.cancelled.rows,
    ];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.detail).not.toBe(row.machine);
  });

  it('a closed job with a repair time shows it after the problem', () => {
    const closed = mineFixture.mine.items.find((x) => x.status === 'closed')!;
    const withRepair: Ticket = {
      ...closed,
      problem: 'Spindle noise',
      figures: { ...closed.figures!, repairMin: 80 },
    };
    const model = mineModel(
      { ...mineFixture, mine: { ...mineFixture.mine, items: [withRepair] } },
      realT,
    );
    expect(model.closed.map((row) => row.detail)).toEqual(['Spindle noise · Repair 1 h 20 min']);
  });
});

describe('D5: Working now shows each job once, with everyone on it', () => {
  it('one card per job, the lead first, then the crew with their roles', () => {
    const { working, paused } = teamModel(teamFixture, realT);
    const jobs = jobsOf([...working, ...paused]);
    const refs = jobs.map((job) => job.ref);
    expect(new Set(refs).size).toBe(refs.length);
    const shared = jobs.find((job) => job.ref === 'TKT-0414')!;
    expect(shared.people).toEqual(['Tech B · Lead · 2 h 0 min', 'Tech A · Support · 0 min']);
    expect(shared.state).toBe('In progress');
  });

  it('the Live board names each person with their role', () => {
    const config = {
      ...fixtureConfig,
      people: [
        { id: 'p1', name: 'Asha Rao' },
        { id: 'p2', name: 'Vikram Shah' },
        { id: 'p3', name: 'Person C' },
      ],
    } as Config;
    const open = [{ id: 't1', leadPersonId: 'p1' }] as Ticket[];
    const crew = [
      { ticketId: 't1', personId: 'p2', role: 'support', joinedAt: '2026-12-22T04:00:00Z' },
      { ticketId: 't1', personId: 'p3', role: 'primary', joinedAt: '2026-12-22T04:10:00Z' },
      { ticketId: 't1', personId: 'p1', role: 'primary', joinedAt: '2026-12-22T03:00:00Z' },
    ] as never;
    expect(attendingOf(open, crew, config, realT).get('t1')).toBe(
      'Asha Rao (Lead), Vikram Shah (Support), Person C (Primary)',
    );
  });
});
