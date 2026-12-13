import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AiSuggestPayload } from '@uptimo/shared';
import { pickProvider, type AiConfig, type AiFeature } from '../src/modules/ai/index.js';
import { diagnosisFeature } from '../src/modules/ai/diagnosis.js';
import { runSuggest } from '../src/modules/ai/suggest.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Every free-text field the diagnosis feature reads, traced to the one outbound Claude request: the new ticket's
 * problem, and a past ticket's close note, corrective action, root cause and spare, on this machine and on a
 * same-model machine. Names, short names, usernames and phone numbers typed in any of them must not leave, and the
 * Why-Why answers and comments (ticket events) are never read at all.
 */
const A = '73c00000-0000-4000-8000-00000000000a';
const M = '73c00000-0000-4000-8000-000000000101';
const S = '73c00000-0000-4000-8000-000000000102';
const PHONE = '+919000000301';
const NOW = new Date('2026-11-13T10:00:00Z');
const config: AiConfig = {
  production: false,
  residencyRecord: null,
  apiKey: 'key-placeholder',
  model: 'claude-sonnet-5-5',
  priceInputUsdPerMtok: 1,
  priceOutputUsdPerMtok: 5,
  maxOutputTokens: 1024,
  defaultMonthlyCapUsd: 50,
  timeoutMs: 30_000,
};

describe('diagnosis: what typed text reaches the Claude request', () => {
  let db: TestDb;
  let n = 0;

  async function ticket(
    machine: string,
    reportedAt: string,
    o: { status: string; problem: string; closeNote?: string },
  ): Promise<string> {
    n += 1;
    return (
      await db.admin.query(
        `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, close_note, severity)
         VALUES ($1, $2, 'stopped', $3, $4, $5, $6, $7, 'S1') RETURNING id`,
        [A, `RP-${n}`, o.status, machine, o.problem, reportedAt, o.closeNote ?? null],
      )
    ).rows[0].id as string;
  }

  async function report(
    ticketId: string,
    machine: string,
    at: string,
    r: { action: string; rootCause?: string; spare?: string },
  ): Promise<void> {
    await db.admin.query(
      `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem,
         corrective_action, root_cause, spare_used, observed_by, handover_name, submitted_at)
       VALUES ($1, $2, $3, '2026-10-01', 'A', 'p', $4, $5, $6, 'Zorvan Fake', 'Zorvan Fake', $7)`,
      [A, ticketId, machine, r.action, r.rootCause ?? null, r.spare ?? null, at],
    );
  }

  async function event(ticketId: string, type: string, text: string | null, payload: object) {
    await db.admin.query(
      `INSERT INTO ticket_event (tenant_id, ticket_id, seq, type, text, payload)
       SELECT tenant_id, id, last_event_seq + 1, $2, $3, $4 FROM ticket WHERE id = $1`,
      [ticketId, type, text, JSON.stringify(payload)],
    );
    await db.admin.query('UPDATE ticket SET last_event_seq = last_event_seq + 1 WHERE id = $1', [
      ticketId,
    ]);
  }

  beforeAll(async () => {
    db = await startTestDb();
    await db.admin.query(
      `INSERT INTO tenant (id, slug, name) VALUES ($1, 'rp-a', 'Test Plant R')`,
      [A],
    );
    await db.admin.query(
      `INSERT INTO machine (id, tenant_id, code, make, model) VALUES
         ($1, $3, 'RM-1', 'Test Make', 'TM-100'), ($2, $3, 'RM-2', 'Test Make', 'TM-100')`,
      [M, S, A],
    );
    await db.admin.query(
      `INSERT INTO person (tenant_id, name, short_name, phone, active)
       VALUES ($1, 'Zorvan Fake', 'Zorvy', $2, true)`,
      [A, PHONE],
    );
    await db.admin.query(
      `INSERT INTO login (tenant_id, username, password_hash, role) VALUES ($1, 'zorvan.f', 'hash', 'technician')`,
      [A],
    );
    await db.admin.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'ai.consent', $2)`,
      [
        A,
        JSON.stringify({
          status: 'granted',
          signedOn: '2026-11-01',
          fileId: '73c00000-0000-4000-8000-0000000000f1',
          wordingVersion: 'v1',
          recordedByLoginId: '73c00000-0000-4000-8000-0000000000f2',
        }),
      ],
    );
  }, 120_000);

  afterAll(async () => {
    await db.stop();
  });

  it('removes names, usernames and phones from every field sent, and sends no Why-Why or comment', async () => {
    const own = await ticket(M, '2026-10-20T08:00:00Z', {
      status: 'closed',
      problem: 'Spindle noisy, Zorvy was told',
      closeNote: 'Zorvy swapped the fuse',
    });
    await report(own, M, '2026-10-20T09:00:00Z', {
      action: 'Zorvan Fake replaced bearing, vendor on +91 90000 00399',
      rootCause: 'zorvan.f says lube missed',
      spare: 'bearing from the ZORVAN FAKE store',
    });
    await event(own, 'why_why', null, {
      whys: ['Zorvan Fake WHYMARKER one', 'two', 'three', 'four', 'five'],
      conclusion: 'WHYMARKER conclusion by Zorvy',
    });
    await event(own, 'comment', 'COMMENTMARKER Zorvan Fake on 9000000301', {});
    const sibling = await ticket(S, '2026-09-01T08:00:00Z', {
      status: 'closed',
      problem: 'Belt slipping, ask Zorvy',
    });
    await report(sibling, S, '2026-09-01T09:00:00Z', {
      action: 'Tightened belt, call 90000-00301',
    });
    const subject = await ticket(M, '2026-11-13T09:00:00Z', {
      status: 'open',
      problem: 'Zorvan Fake (zorvan.f) at Test Plant R called from 90000 00301: spindle jam',
    });

    const sent: string[] = [];
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      return new Response(
        JSON.stringify({
          stop_reason: 'end_turn',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                safetyFlagged: false,
                safetyReason: 'None of the safety triggers shown.',
                candidates: [],
              }),
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const payload: AiSuggestPayload = {
      v: 1,
      tenantId: A,
      feature: 'diagnosis',
      subjectType: 'ticket',
      subjectId: subject,
      promptVersion: diagnosisFeature.promptVersion,
    };
    const outcome = await runSuggest(payload, {
      pool: db.app,
      boss: { send: (async () => 'job') as never },
      config,
      provider: pickProvider(config, fetchImpl),
      features: { diagnosis: diagnosisFeature as AiFeature<unknown> },
      now: () => NOW,
      log: () => {},
    });

    expect(outcome).toBe('ok');
    expect(sent).toHaveLength(1);
    const body = sent[0]!;
    // The fields were read: their non-personal words arrive.
    for (const kept of [
      'spindle jam',
      'swapped the fuse',
      'replaced bearing',
      'says lube missed',
      'Tightened belt',
      'store',
    ])
      expect(body).toContain(kept);
    expect(body).toContain('[PHONE]');
    // Nothing personal and nothing from ticket events.
    expect(body).not.toMatch(/zorvan|zorvy/i);
    for (const secret of ['00301', '00399', '90000', 'Test Plant R', 'WHYMARKER', 'COMMENTMARKER'])
      expect(body).not.toContain(secret);
  });
});
