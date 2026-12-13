import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diagnosisReplySchema } from '@uptimo/shared';
import { diagnosisReply } from '../src/modules/ai/routes.js';
import { A, B, M_B, M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * `GET /api/v1/tickets/:id/diagnosis` (slice 72c): the stored AI diagnosis of a breakdown, read-only. Plant A has
 * breakdowns (closed: the read does not depend on status) in each state of the row; plant B has one closed ticket that A's diagnosis cites (never shown to A).
 */

let f: Fixture;
let n = 0;
let past = '';
const T = {} as Record<
  'none' | 'running' | 'retry' | 'failed' | 'invalid' | 'ready' | 'old' | 'other',
  string
>;
const url = (id: string) => `/api/v1/tickets/${id}/diagnosis`;
const COVERAGE = {
  thisMachine: 3,
  withNotes: 2,
  sameModel: 4,
  sameModelMachines: 2,
  templatesLeftOut: 1,
};

async function ticket(tenant: string, machine: string, status = 'closed'): Promise<string> {
  n += 1;
  return (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity)
       VALUES ($1, $2, 'stopped', $3, $4, 'Spindle noise', now(), 'S1') RETURNING id`,
      [tenant, `DG-${n}`, status, machine],
    )
  ).rows[0].id as string;
}

async function suggestion(
  ticketId: string,
  status: string,
  o: { output?: object; outcome?: string; modelRef?: string; version?: string; at?: string } = {},
): Promise<void> {
  await f.admin.query(
    `INSERT INTO ai_suggestion (tenant_id, feature, subject_type, subject_id, ticket_id, prompt_version, model_ref,
                                status, outcome, output, created_at)
     VALUES ($1, 'diagnosis', 'ticket', $2::text, $2::uuid, $3, $4, $5, $6, $7, $8)`,
    [
      A,
      ticketId,
      o.version ?? 'v1',
      o.modelRef ?? 'claude-sonnet-5-5',
      status,
      o.outcome ?? (status === 'ready' ? 'ok' : status === 'failed' ? 'provider_error' : null),
      o.output === undefined ? null : JSON.stringify(o.output),
      o.at ?? new Date().toISOString(),
    ],
  );
}

const output = (evidence: string[]) => ({
  v: 1,
  safetyFlagged: true,
  safetyReason: 'Notes mention a hydraulic leak.',
  safetyWords: ['leak'],
  candidates: [
    {
      cause: 'Worn spindle bearing, last changed by [P1]',
      firstCheck: 'Listen at the bearing housing',
      expectedFix: 'Replace the bearing',
      evidenceTicketIds: evidence,
      isGuess: false,
    },
    {
      cause: 'Loose belt',
      firstCheck: 'Check tension',
      expectedFix: 'Tighten',
      evidenceTicketIds: [],
      isGuess: true,
    },
  ],
  coverage: COVERAGE,
});

beforeAll(async () => {
  f = await startFixture();
  past = await ticket(A, M_FREE, 'closed');
  T.other = await ticket(B, M_B, 'closed');
  for (const key of ['none', 'running', 'retry', 'failed', 'invalid', 'ready', 'old'] as const)
    T[key] = await ticket(A, M_FREE);
  await suggestion(T.running, 'running');
  await suggestion(T.retry, 'retry_wait', { outcome: 'overloaded' });
  await suggestion(T.failed, 'failed');
  await suggestion(T.invalid, 'ready', { output: { v: 2, anything: true } });
  await suggestion(T.ready, 'ready', { output: output([past, T.other]) });
  // Two prompt versions: the newer row wins.
  await suggestion(T.old, 'ready', {
    output: output([]),
    version: 'v0',
    at: '2026-01-01T00:00:00Z',
  });
  await suggestion(T.old, 'ready', {
    output: { ...output([]), safetyFlagged: false },
    version: 'v1',
    modelRef: 'fake',
  });
}, 180_000);

afterAll(async () => f.stop());

describe('GET /tickets/:id/diagnosis', () => {
  it('needs a signed-in user', async () => {
    const res = await f.app.inject({
      method: 'GET',
      url: url(T.ready),
      headers: { host: 'plant-a.localhost' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('refuses operators, technicians and the board screen', async () => {
    for (const role of ['operator', 'technician', 'board'])
      expect((await f.call('GET', url(T.ready), f.tokens[role]!)).statusCode).toBe(403);
  });

  it('serves supervisors, heads, the plant head and admin', async () => {
    for (const role of ['supervisor', 'head', 'plant_head', 'admin'])
      expect((await f.call('GET', url(T.ready), f.tokens[role]!)).statusCode).toBe(200);
  });

  it('says 404 for a bad id, an unknown ticket and another plant’s ticket', async () => {
    const head = f.tokens.head!;
    expect((await f.call('GET', url('not-a-uuid'), head)).statusCode).toBe(404);
    expect(
      (await f.call('GET', url('00000000-0000-4000-8000-000000000000'), head)).statusCode,
    ).toBe(404);
    expect((await f.call('GET', url(T.ready), f.tokens['b-admin']!)).statusCode).toBe(404);
    expect((await f.call('GET', url(T.other), head)).statusCode).toBe(404);
  });

  it('says none, pending or failed without a diagnosis', async () => {
    const state = async (id: string) => (await f.call('GET', url(id), f.tokens.head!)).json();
    expect(await state(T.none)).toEqual({ state: 'none', diagnosis: null });
    expect(await state(T.running)).toEqual({ state: 'pending', diagnosis: null });
    expect(await state(T.retry)).toEqual({ state: 'pending', diagnosis: null });
    expect(await state(T.failed)).toEqual({ state: 'failed', diagnosis: null });
    expect(await state(T.invalid)).toEqual({ state: 'failed', diagnosis: null });
  });

  it('shows a ready diagnosis with its safety line, causes and the refs behind them', async () => {
    const res = await f.call('GET', url(T.ready), f.tokens.supervisor!);
    const body = res.json();
    expect(diagnosisReplySchema.safeParse(body).success).toBe(true);
    expect(body.state).toBe('ready');
    const d = body.diagnosis;
    expect(d.sample).toBe(false);
    expect(d.safetyFlagged).toBe(true);
    expect(d.safetyWords).toEqual(['leak']);
    expect(d.coverage).toEqual(COVERAGE);
    expect(d.candidates).toHaveLength(2);
    // Placeholders stay; the other plant's cited ticket is left out.
    expect(d.candidates[0].cause).toBe('Worn spindle bearing, last changed by [P1]');
    expect(d.candidates[0].evidence).toEqual([
      { ticketId: past, ref: expect.stringMatching(/^DG-/) },
    ]);
    expect(d.candidates[1]).toMatchObject({ isGuess: true, evidence: [] });
  });

  it('reads the newest row and marks a test-provider answer as a sample', async () => {
    const d = (await f.call('GET', url(T.old), f.tokens.admin!)).json().diagnosis;
    expect(d.safetyFlagged).toBe(false);
    expect(d.sample).toBe(true);
  });
});

describe('diagnosisReply', () => {
  const NOW = new Date('2026-12-13T10:00:00Z');
  const stored = {
    status: 'ready' as const,
    mode: 'shadow' as const,
    modelRef: 'claude-sonnet-5-5',
    output: output([]),
    createdAt: NOW,
    updatedAt: NOW,
  };

  it('shows nothing in production until a row is live', () => {
    expect(diagnosisReply(stored, true, new Map(), NOW)).toEqual({
      state: 'none',
      diagnosis: null,
    });
    expect(diagnosisReply({ ...stored, mode: 'live' }, true, new Map(), NOW).state).toBe('ready');
    expect(diagnosisReply(stored, false, new Map(), NOW).state).toBe('ready');
  });

  it('calls a job silent for 15 minutes failed, so the card stops asking', () => {
    const at = (min: number) => new Date(NOW.getTime() - min * 60_000);
    for (const status of ['running', 'retry_wait'] as const) {
      const row = { ...stored, status, output: null };
      expect(diagnosisReply({ ...row, updatedAt: at(14) }, false, new Map(), NOW).state).toBe(
        'pending',
      );
      expect(diagnosisReply({ ...row, updatedAt: at(16) }, false, new Map(), NOW).state).toBe(
        'failed',
      );
    }
  });
});
