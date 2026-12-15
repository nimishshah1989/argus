import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workFlowReplySchema } from '@uptimo/shared/work-flow-reply';
import { A, M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * `GET /analytics/work-flow` (ADR 0110). Plant A, 8 Oct 2026 (plant time, UTC+5:30): one breakdown on VC-01 raised
 * at 09:00, started by the technician at 09:20, paused for a spare from 10:00 to 11:00, closed at 12:00 with the
 * supervisor helping from 11:00. The route must read exactly that back, and nothing it was not told.
 */
const URL = '/api/v1/analytics/work-flow';
const DAY = '2026-10-08';
const at = (clock: string): string => `${DAY}T${clock}:00+05:30`;

let f: Fixture;
let ticket: string;
const person: Record<string, string> = {};

const get = (query: string, token = f.tokens.head!) => f.call('GET', `${URL}${query}`, token);

beforeAll(async () => {
  f = await startFixture();
  for (const row of (await f.admin.query('SELECT id, name FROM person WHERE tenant_id = $1', [A]))
    .rows)
    person[String(row.name).replace('plant-a ', '')] = row.id as string;
  ticket = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, machine_snapshot, problem, reported_at,
                           closed_at, severity, raised_channel, response_min, active_min, wait_min, vendor_min,
                           handover_wait_min, downtime_min, last_event_seq)
       VALUES ($1, 'BD-9001', 'stopped', 'closed', $2, '{"code":"VC-01","category":"VMC"}', 'Spindle noise',
               $3, $4, 'S3', 'floor', 20, 100, 60, 0, 0, 180, 3) RETURNING id`,
      [A, M_FREE, at('09:00'), at('12:00')],
    )
  ).rows[0].id as string;
  const events: [number, string, string, unknown][] = [
    [1, 'pause', at('10:00'), { reason: 'spare' }],
    [2, 'resume', at('11:00'), {}],
    [3, 'close', at('12:00'), { handbackRequested: true }],
  ];
  for (const [seq, type, when, payload] of events)
    await f.admin.query(
      `INSERT INTO ticket_event (tenant_id, ticket_id, seq, type, at, payload, text)
       VALUES ($1, $2, $3, $4, $5, $6, 'a note that names somebody')`,
      [A, ticket, seq, type, when, JSON.stringify(payload)],
    );
  const stretches: [string, string, string, string, string][] = [
    [person.technician!, 'lead', at('09:20'), at('10:00'), 'pause'],
    [person.technician!, 'lead', at('11:00'), at('12:00'), 'close'],
    [person.supervisor!, 'support', at('11:00'), at('12:00'), 'close'],
  ];
  for (const [who, role, from, to, reason] of stretches)
    await f.admin.query(
      `INSERT INTO work_segment (tenant_id, ticket_id, person_id, role, started_at, ended_at, end_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [A, ticket, who, role, from, to, reason],
    );
}, 180_000);

afterAll(async () => f.stop());

describe('GET /analytics/work-flow', () => {
  it('answers the month in the published shape', async () => {
    const res = await get('?month=2026-10');
    expect(res.statusCode).toBe(200);
    const flow = workFlowReplySchema.parse(res.json());
    expect(flow.month).toBe('2026-10');
    expect(flow.dates).toHaveLength(31);
    expect(flow.months).toContain('2026-10');
    expect(flow.day).toBeNull();
    expect(flow.metrics).toMatchObject({
      raised: 1,
      closed: 1,
      pausedJobs: 1,
      pauses: 1,
      sharedJobs: 1,
      loggedMin: 160,
      peopleLogging: 2,
    });
    expect(flow.metrics.response).toEqual({
      avgMin: 20,
      medianMin: 20,
      p90Min: 20,
      coverage: { rows: 1, of: 1 },
    });
    expect(flow.anatomy).toMatchObject({
      coverage: { rows: 1, of: 1 },
      downMin: 180,
      waitingToStartMin: 20,
      handsOnMin: 100,
      waitingMin: 60,
      otherMin: 0,
    });
    expect(flow.pauses.reasons).toEqual([
      { code: 'spare', label: 'Waiting for spare', pauses: 1, jobs: 1 },
    ]);
    expect(flow.people.map((p) => p.name)).toEqual(['plant-a supervisor', 'plant-a technician']);
    expect(flow.fixes).toEqual({
      categories: ['VMC'],
      rows: [
        { personId: person.supervisor, name: 'plant-a supervisor', counts: [1], total: 1 },
        { personId: person.technician, name: 'plant-a technician', counts: [1], total: 1 },
      ],
    });
  });

  it('opens a day: each person midnight to midnight, 1,440 minutes, the pause shown with its reason', async () => {
    const res = await get(`?month=2026-10&day=${DAY}`);
    expect(res.statusCode).toBe(200);
    const day = workFlowReplySchema.parse(res.json()).day!;
    expect(day.minutes).toBe(1440);
    const tech = day.people.find((p) => p.personId === person.technician)!;
    expect(tech.blocks.reduce((total, b) => total + (b.to - b.from), 0)).toBe(1440);
    expect(tech.blocks.map((b) => [b.kind, b.from, b.to])).toEqual([
      ['nothing', 0, 560],
      ['work', 560, 600],
      ['paused', 600, 660],
      ['work', 660, 720],
      ['nothing', 720, 1440],
    ]);
    expect(tech.blocks[2]).toMatchObject({ ticketId: ticket, reason: 'spare' });
    expect(tech.totals).toMatchObject({
      workedMin: 100,
      pausedMin: 60,
      nothingMin: 1280,
      tickets: 1,
      crewTickets: 1,
    });
    expect(day.raised).toHaveLength(1);
    expect(day.raised[0]).toMatchObject({
      ref: 'BD-9001',
      place: 'VC-01',
      minute: 540,
      startedByPersonId: person.technician,
      active: 2,
    });
  });

  it('never carries a problem, a note or any other free text', async () => {
    const body = (await get(`?month=2026-10&day=${DAY}`)).body;
    expect(body).not.toContain('Spindle noise');
    expect(body).not.toContain('names somebody');
  });

  it('is empty, not an error, for a month with nothing in it', async () => {
    const flow = workFlowReplySchema.parse((await get('?month=2025-01')).json());
    expect(flow.metrics.raised).toBe(0);
    expect(flow.people).toEqual([]);
    expect(flow.metrics.response.coverage).toEqual({ rows: 0, of: 0 });
  });

  it("defaults to the plant's current month", async () => {
    const res = await get('');
    expect(res.statusCode).toBe(200);
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
    expect(workFlowReplySchema.parse(res.json()).month).toBe(month);
  });

  it('is for supervisors and above', async () => {
    expect((await get('', f.tokens.supervisor!)).statusCode).toBe(200);
    for (const role of ['operator', 'technician', 'board'])
      expect((await get('', f.tokens[role]!)).statusCode, role).toBe(403);
    expect((await f.app.inject({ method: 'GET', url: URL })).statusCode).toBe(401);
  });

  it('refuses a month or day it cannot read', async () => {
    for (const query of [
      '?month=2026-13',
      '?month=dec',
      '?day=2026-10-40',
      '?month=2026-11&day=2026-10-08',
      '?day=1999-01-01',
      '?month=1999-01',
      '?year=2026',
    ])
      expect((await get(query)).statusCode, query).toBe(422);
  });

  it('shows nothing of another plant', async () => {
    const res = await f.call('GET', `${URL}?month=2026-10&day=${DAY}`, f.tokens['b-admin']!);
    expect(res.statusCode).toBe(200);
    const flow = workFlowReplySchema.parse(res.json());
    expect(flow.metrics.raised).toBe(0);
    expect(flow.people).toEqual([]);
    expect(flow.day!.people).toEqual([]);
  });
});
