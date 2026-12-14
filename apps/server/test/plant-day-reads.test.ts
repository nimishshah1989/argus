import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '@uptimo/db';
import { diagnosisFeature } from '../src/modules/ai/diagnosis.js';
import { buildEvidence, plantDay } from '../src/modules/ai/diagnosis-rules.js';
import { notesSeenElsewhere, type HistoryRow } from '../src/modules/tickets/index.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * A ticket's day is the plant's day. Every moment here sits between the plant's midnight and UTC's (00:00 to 05:30
 * in India), where the UTC day is one day early, so these fail on any read that falls back to the UTC day.
 */
const A = '73000000-0000-4000-8000-00000000000a';
const id = (n: number): string => `73000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const [OWN, X1, X2, X3] = [id(1), id(2), id(3), id(4)];

describe('the plant day of a moment', () => {
  it('is the next day once the plant has passed midnight, though UTC has not', () => {
    const justAfterMidnight = new Date('2026-12-14T18:35:00Z');
    expect(plantDay(justAfterMidnight, 'Asia/Kolkata')).toBe('2026-12-15');
    expect(plantDay(new Date('2026-12-14T18:25:00Z'), 'Asia/Kolkata')).toBe('2026-12-14');
    expect(plantDay(justAfterMidnight)).toBe('2026-12-14');
  });

  it('dates each past ticket the model reads by the plant day', () => {
    const past: HistoryRow = {
      id: id(90),
      machineId: 'm-own',
      reportedAt: new Date('2026-10-01T19:00:00Z'),
      problem: 'Spindle jam',
      closeNote: null,
      action: 'Belt replaced',
      rootCause: null,
      spare: null,
      code: null,
      category: null,
    };
    const evidence = buildEvidence({
      problem: 'Spindle jam',
      reportedAt: new Date('2026-10-10T08:00:00Z'),
      own: [past],
      siblings: [],
      siblingCodes: new Map(),
      seenElsewhere: new Set(),
      timeZone: 'Asia/Kolkata',
    });
    expect(evidence.thisMachine[0]?.date).toBe('2026-10-02');
  });
});

describe('reads that group or name a ticket by its day', () => {
  let db: TestDb;
  let n = 0;

  async function ticket(
    machine: string,
    reportedAt: string,
    o: { status?: string; closeNote?: string } = {},
  ): Promise<string> {
    n += 1;
    const inserted = await db.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, close_note, severity)
       VALUES ($1, $2, 'stopped', $3, $4, 'Spindle stops', $5, $6, 'S3') RETURNING id`,
      [A, `PD-${n}`, o.status ?? 'closed', machine, reportedAt, o.closeNote ?? null],
    );
    return inserted.rows[0].id as string;
  }

  beforeAll(async () => {
    db = await startTestDb();
    await db.admin.query(
      "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'plant-day', 'Test Plant', 'Asia/Kolkata')",
      [A],
    );
    await db.admin.query(
      `INSERT INTO machine (id, tenant_id, code) VALUES
        ($1, $5, 'PD-1'), ($2, $5, 'PD-2'), ($3, $5, 'PD-3'), ($4, $5, 'PD-4')`,
      [OWN, X1, X2, X3, A],
    );
  }, 120_000);

  afterAll(async () => {
    await db.stop();
  });

  const seen = (notes: string[]) =>
    withTenant(db.app, A, (c) => notesSeenElsewhere(c, A, { notes, outsideMachineIds: [OWN] }));

  it('counts a stock note over one plant day, even when UTC splits that day in two', async () => {
    // 00:30, 04:30 and 15:30 on 4 October in India; 3 and 4 October in UTC.
    await ticket(X1, '2026-10-03T19:00:00Z', { closeNote: 'air pipe changed' });
    await ticket(X2, '2026-10-03T23:00:00Z', { closeNote: 'air pipe changed' });
    await ticket(X3, '2026-10-04T10:00:00Z', { closeNote: 'air pipe changed' });
    expect(await seen(['air pipe changed'])).toEqual(new Set(['air pipe changed']));
  });

  it('does not join two plant days that share one UTC day', async () => {
    // 22:30 on 7 October, then 00:30 and 01:30 on 8 October in India; all 7 October in UTC.
    await ticket(X1, '2026-10-07T17:00:00Z', { closeNote: 'fuse reset' });
    await ticket(X2, '2026-10-07T19:00:00Z', { closeNote: 'fuse reset' });
    await ticket(X3, '2026-10-07T20:00:00Z', { closeNote: 'fuse reset' });
    expect(await seen(['fuse reset'])).toEqual(new Set());
  });

  it('tells the diagnosis the plant day the stop was reported on', async () => {
    const open = await ticket(OWN, '2026-12-14T18:35:00Z', { status: 'open' });
    const loaded = await withTenant(db.app, A, (c) => diagnosisFeature.load(c, A, open));
    expect(loaded).toMatchObject({ input: { ticket: { reported: '2026-12-15' } } });
  });
});
