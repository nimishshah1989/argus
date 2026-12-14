// ADR 0105 item 10 (migration 0041): the breakdown report keeps the technician's own words beside the English, as the
// ticket keeps the floor worker's; and when a person is erased their name leaves those words too.
import { randomUUID } from 'node:crypto';
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { erasePerson } from '../src/modules/identity/index.js';
import {
  A,
  B,
  M_B,
  SEG_A,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

const HOST = 'plant-a.localhost';
const FLOOR_WORDS = 'સ્પિન્ડલ અવાજ કરે છે';
const TECH_WORDS = 'બેરિંગ બદલ્યું';
/** Built at runtime so no test file carries a key-shaped literal. */
const KEY = ['spoken', 'words', 'plant'].join('-').padEnd(40, 'x');

let f: Fixture;
let n = 0;

function post(url: string, payload: object): Promise<Res> {
  n += 1;
  return f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${f.tokens.technician!}`,
      'idempotency-key': `sw-${n}`,
    },
    payload,
  });
}

/** A started breakdown on a machine of its own, raised with the floor worker's approved words. */
async function started(): Promise<string> {
  const machineId = randomUUID();
  await f.admin.query(
    "INSERT INTO machine (id, tenant_id, code, segment_id, cell) VALUES ($1, $2, $3, $4, 'Cell 1')",
    [machineId, A, `SW-${(n += 1)}`, SEG_A],
  );
  const res = await post('/api/v1/tickets', {
    machineId,
    kind: 'stopped',
    problem: 'Spindle noise',
    problemLang: FLOOR_WORDS,
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().ticket.id as string;
  expect((await post(`/api/v1/tickets/${id}/start`, {})).statusCode).toBe(200);
  return id;
}

async function closed(report: object): Promise<Record<string, string | null>> {
  const id = await started();
  const res = await post(`/api/v1/tickets/${id}/close`, {
    kind: 'report',
    report: { failureComponent: 'E', ...report },
  });
  expect(res.statusCode, res.body).toBe(200);
  const row = await f.admin.query(
    `SELECT problem, problem_lang, corrective_action, corrective_action_lang
       FROM breakdown_report WHERE ticket_id = $1`,
    [id],
  );
  return row.rows[0];
}

beforeAll(async () => {
  process.env.ERASURE_HASH_KEY = KEY;
  f = await startFixture();
  await f.admin.query(
    "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'failure_code', 'E', 'Electrical')",
    [A],
  );
}, 120_000);

afterAll(async () => {
  delete process.env.ERASURE_HASH_KEY;
  await f.stop();
});

describe('the words as spoken stay on the breakdown report', () => {
  it('stores what the technician said beside the English, and carries the floor worker’s words for an unchanged problem', async () => {
    expect(
      await closed({ correctiveAction: 'Bearing badalyun', correctiveActionLang: TECH_WORDS }),
    ).toEqual({
      problem: 'Spindle noise',
      problem_lang: FLOOR_WORDS,
      corrective_action: 'Bearing badalyun',
      corrective_action_lang: TECH_WORDS,
    });
  });

  it('a report typed in English has no second text, and a rewritten problem drops the floor words', async () => {
    expect(await closed({ problem: 'Spindle bearing worn', correctiveAction: 'Changed' })).toEqual({
      problem: 'Spindle bearing worn',
      problem_lang: null,
      corrective_action: 'Changed',
      corrective_action_lang: null,
    });
  });

  it('the technician’s own words for the problem win, and words with no action beside them are not kept', async () => {
    expect(
      await closed({
        problem: 'Spindle noise Bearing kharab',
        problemLang: 'બેરિંગ ખરાબ',
        correctiveActionLang: TECH_WORDS,
      }),
    ).toMatchObject({ problem_lang: 'બેરિંગ ખરાબ', corrective_action_lang: null });
  });

  it('blank words are none: the floor worker’s words are still carried over', async () => {
    expect(
      await closed({ correctiveAction: 'Changed', problemLang: '  ', correctiveActionLang: '' }),
    ).toMatchObject({
      problem_lang: FLOOR_WORDS,
      corrective_action_lang: null,
    });
  });

  it('an action of spaces only is no action, so its words are not kept', async () => {
    expect(
      await closed({ correctiveAction: '   ', correctiveActionLang: 'બેરિંગ બદલ્યું' }),
    ).toMatchObject({
      corrective_action_lang: null,
    });
  });

  it('refuses words longer than the box they belong to', async () => {
    const id = await started();
    const res = await post(`/api/v1/tickets/${id}/close`, {
      kind: 'report',
      report: {
        failureComponent: 'E',
        correctiveAction: 'x',
        correctiveActionLang: 'ક'.repeat(4001),
      },
    });
    expect(res.statusCode).toBe(422);
  });
});

describe('erasing a person takes their name out of the spoken words', () => {
  it('scrubs the ticket, the report and the voice notes of this plant only', async () => {
    const person = randomUUID();
    await f.admin.query(
      "INSERT INTO person (id, tenant_id, name, short_name, team) VALUES ($1, $2, 'Testperson Leaver', 'Leaverbhai', 'maintenance')",
      [person, A],
    );
    const ticket = await started();
    await f.admin.query('UPDATE ticket SET problem_lang = $2 WHERE id = $1', [
      ticket,
      'Leaverbhai ne bolavo, મશીન બંધ છે',
    ]);
    await f.admin.query(
      `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, problem_lang,
                                     corrective_action, corrective_action_lang)
       SELECT tenant_id, id, machine_id, '2026-12-14', '1', 'p', 'Testperson Leaver e joyu', 'a', $2
         FROM ticket WHERE id = $1`,
      [ticket, `leaverbhai ${'ક'.repeat(3989)}`],
    );
    const note = (tenant: string, text: string) =>
      f.admin.query(
        `INSERT INTO ai_suggestion (tenant_id, feature, subject_type, subject_id, prompt_version, model_ref, mode,
                                    status, outcome, output, attempts)
         VALUES ($1, 'transcription', 'voice_note', $2, 'v1', 'browser', 'live', 'ready', 'ok', $3, 1)`,
        [
          tenant,
          randomUUID(),
          JSON.stringify({ heard: text, approved: text, english: null, loginId: 'leaverbhai' }),
        ],
      );
    await note(A, 'Leaverbhai e belt badlyo');
    await note(B, 'Leaverbhai e belt badlyo');
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, problem_lang, reported_at, severity)
       VALUES ($1, 'BD-0777', 'stopped', 'open', $2, 'p', 'Leaverbhai ne bolavo', now(), 'S3')`,
      [B, M_B],
    );

    await withTenant(f.db.router, A, (tx) =>
      erasePerson(tx, {
        tenantId: A,
        personId: person,
        requestRef: 'request-0041',
        operator: 'agent-test',
      }),
    );

    const one = async (sql: string, params: unknown[]) =>
      (await f.admin.query(sql, params)).rows[0];
    expect(await one('SELECT problem_lang FROM ticket WHERE id = $1', [ticket])).toEqual({
      problem_lang: 'Former staff ne bolavo, મશીન બંધ છે',
    });
    const report = await one(
      'SELECT problem_lang, corrective_action_lang FROM breakdown_report WHERE ticket_id = $1',
      [ticket],
    );
    expect(report.problem_lang).toBe('Former staff e joyu');
    // 'Former staff' is longer than the name: the text is cut to the column's limit instead of blocking the erasure.
    expect(report.corrective_action_lang).toBe(`Former staff ${'ક'.repeat(3987)}`);
    // Only the three texts of a note are rewritten; other keys and a null stay as they were.
    expect(
      await one(
        "SELECT output FROM ai_suggestion WHERE tenant_id = $1 AND feature = 'transcription' AND model_ref = 'browser'",
        [A],
      ),
    ).toEqual({
      output: {
        heard: 'Former staff e belt badlyo',
        approved: 'Former staff e belt badlyo',
        english: null,
        loginId: 'leaverbhai',
      },
    });
    // Another plant's words are never touched.
    expect(
      await one(
        "SELECT output->>'heard' AS heard FROM ai_suggestion WHERE tenant_id = $1 AND feature = 'transcription'",
        [B],
      ),
    ).toEqual({ heard: 'Leaverbhai e belt badlyo' });
    expect(await one("SELECT problem_lang FROM ticket WHERE ref = 'BD-0777'", [])).toEqual({
      problem_lang: 'Leaverbhai ne bolavo',
    });
  });
});
