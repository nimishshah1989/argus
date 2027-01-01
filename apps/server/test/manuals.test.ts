import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AiSuggestPayload, Manual, ManualAnswerReply, ManualQuestion } from '@uptimo/shared';
import {
  aiConfigFromEnv,
  createFakeProvider,
  manualAnswerFeature,
  manualHintFeature,
  type AiFeatures,
} from '../src/modules/ai/index.js';
import { runIngest } from '../src/modules/ai/manuals/ingest.js';
import { runSuggest, type AiRuntime } from '../src/modules/ai/suggest.js';
import { renderPdf } from '../src/modules/reports/pdf.js';
import {
  A,
  M_FREE,
  M_USED,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

/**
 * Machine manuals (ADR 0165). Every name and value is invented. The provider is the fake one, given the answer a
 * model would give; what is tested is everything around it: who may upload and ask, the reading into passages, which
 * passages are sent, and that only points quoted from those passages are kept.
 */
let f: Fixture;
let manual: Buffer;
let scan: Buffer;

const page = (body: string) =>
  `<!doctype html><html><body style="font-family: sans-serif">${body}</body></html>`;
const breakPage = '<div style="page-break-after: always"></div>';

beforeAll(async () => {
  f = await startFixture();
  manual = await renderPdf(
    page(
      `<h1>4.2 Spindle lubrication</h1>
       <p>Check the spindle oil level at the start of every shift. Top up with ISO VG 32 oil to the upper mark.</p>
       ${breakPage}
       <h1>ALARM LIST</h1>
       <p>SV0401 servo alarm on the X axis. Switch off the main power and lock out the machine before opening the
       electrical cabinet. Check the motor cable of the X axis for damage.</p>`,
    ),
  );
  scan = await renderPdf(page('<div style="height:200px;border:1px solid"></div>'));
  await f.admin.query("UPDATE machine SET make = 'Acme', model = 'VMC 850' WHERE id = $1", [
    M_FREE,
  ]);
}, 240_000);
afterAll(async () => {
  await f.stop();
});

function upload(bytes: Buffer, query: string, token = f.tokens.head!): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/manuals?${query}`,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/pdf',
      'x-file-name': encodeURIComponent('vmc manual.pdf'),
      authorization: `Bearer ${token}`,
    },
    payload: bytes,
  });
}

async function answer(
  feature: 'manual_answer' | 'manual_hint',
  subjectId: string,
  output: unknown,
) {
  const provider = createFakeProvider([{ output }]);
  const payload: AiSuggestPayload = {
    v: 1,
    tenantId: A,
    feature,
    subjectType: feature === 'manual_answer' ? 'document_question' : 'ticket',
    subjectId,
    promptVersion: manualAnswerFeature.promptVersion,
  };
  const runtime: AiRuntime = {
    pool: f.db.app,
    boss: f.boss!,
    config: { ...aiConfigFromEnv({}), apiKey: null, model: 'fake' },
    provider,
    features: { manual_answer: manualAnswerFeature, manual_hint: manualHintFeature } as AiFeatures,
    now: () => new Date(),
    log: () => undefined,
  };
  return { outcome: await runSuggest(payload, runtime), provider };
}

let manualId = '';

describe('uploading and reading a manual', () => {
  it('is the head’s and admin’s, takes only a PDF, and needs a make and model or a machine', async () => {
    expect(
      (await upload(manual, 'title=Manual&make=Acme&model=VMC%20850', f.tokens.operator!))
        .statusCode,
    ).toBe(403);
    expect(
      (await upload(Buffer.from('not a pdf'), 'title=Manual&make=Acme&model=VMC%20850')).statusCode,
    ).toBe(422);
    expect((await upload(manual, 'title=Manual&make=Acme')).statusCode).toBe(422);
  });

  it('reads a text manual page by page into passages', async () => {
    const res = await upload(manual, 'title=VMC%20operator%20manual&make=Acme&model=VMC%20850');
    expect(res.statusCode).toBe(201);
    const made = res.json() as Manual;
    expect(made.status).toBe('reading');
    manualId = made.id;
    expect(await runIngest(f.db.app, { tenantId: A, documentId: manualId })).toBe('ready');
    const read = (
      await f.call('GET', `/api/v1/manuals/${manualId}`, f.tokens.operator!)
    ).json() as Manual;
    expect(read).toMatchObject({ status: 'ready', pages: 2, textPages: 2, replaced: false });
    const passages = await f.admin.query(
      'SELECT page, section FROM document_chunk WHERE document_id = $1 ORDER BY seq',
      [manualId],
    );
    expect(passages.rows.map((r) => r.page)).toEqual([1, 2]);
    expect(passages.rows[1].section).toBe('ALARM LIST');
  });

  it('says plainly when every page is a scan', async () => {
    const res = await upload(scan, `title=Scan&machineId=${M_USED}`);
    const id = (res.json() as Manual).id;
    expect(await runIngest(f.db.app, { tenantId: A, documentId: id })).toBe('failed');
    const read = (await f.call('GET', `/api/v1/manuals/${id}`, f.tokens.head!)).json() as Manual;
    expect(read.status).toBe('failed');
    expect(read.problem).toContain('scan');
  });

  it('lists a machine’s manuals by its make and model, and keeps them to the plant', async () => {
    const list = await f.call('GET', `/api/v1/manuals?machineId=${M_FREE}`, f.tokens.technician!);
    expect((list.json().manuals as Manual[]).map((m) => m.id)).toEqual([manualId]);
    expect(
      (await f.call('GET', `/api/v1/manuals/${manualId}`, f.tokens['b-admin']!)).statusCode,
    ).toBe(404);
    expect((await f.call('GET', '/api/v1/manuals', f.tokens.board!)).statusCode).toBe(403);
  });
});

describe('asking the manual', () => {
  let question: ManualQuestion;

  it('refuses a machine with no manual that has been read', async () => {
    const res = await f.call(
      'POST',
      `/api/v1/machines/${M_USED}/manual-questions`,
      f.tokens.operator!,
      {
        question: 'How do I clear the alarm?',
      },
    );
    expect(res.statusCode).toBe(409);
  });

  it('stores the question and sends only the matching passages of that machine’s manual', async () => {
    const res = await f.call(
      'POST',
      `/api/v1/machines/${M_FREE}/manual-questions`,
      f.tokens.operator!,
      {
        question: 'What does alarm SV0401 mean?',
      },
    );
    expect(res.statusCode).toBe(201);
    question = res.json() as ManualQuestion;
    expect(question.reply.state).toBe('pending');
    const { outcome, provider } = await answer('manual_answer', question.id, {
      asked: 'alarm SV0401',
      matches: ['P1'],
      found: true,
      safety: [
        {
          key: 'P1',
          text: 'Lock out the machine first.',
          quote: 'Switch off the main power and lock out the machine',
        },
      ],
      steps: [
        {
          key: 'P1',
          text: 'Check the X axis motor cable.',
          quote: 'Check the motor cable of the X axis',
        },
        { key: 'P1', text: 'Reset the drive.', quote: 'Press RESET twice to clear the alarm' },
      ],
    });
    expect(outcome).toBe('ok');
    const sent = provider.calls[0]!.input as {
      passages: { key: string; page: number; text: string }[];
    };
    expect(sent.passages.map((p) => [p.key, p.page])).toEqual([['P1', 2]]);
    expect(sent.passages[0]!.text).toContain('SV0401');
  });

  it('keeps only the points quoted from the manual, with their page', async () => {
    const read = (
      await f.call('GET', `/api/v1/manual-questions/${question.id}`, f.tokens.operator!)
    ).json() as ManualQuestion;
    expect(read.reply.state).toBe('ready');
    const out = read.reply.answer!;
    expect(out.found).toBe(true);
    expect(out.steps.map((s) => [s.text, s.page, s.documentId])).toEqual([
      ['Check the X axis motor cable.', 2, manualId],
    ]);
    expect(out.safety).toHaveLength(1);
    expect(out.closest).toEqual([{ documentId: manualId, title: 'VMC operator manual', page: 2 }]);
  });

  it('records whether it helped, from the asker only', async () => {
    const url = `/api/v1/manual-questions/${question.id}/helped`;
    expect((await f.call('PUT', url, f.tokens.head!, { helped: false })).statusCode).toBe(404);
    expect((await f.call('PUT', url, f.tokens.operator!, { helped: true })).statusCode).toBe(204);
    const list = await f.call('GET', `/api/v1/machines/${M_FREE}/manual-questions`, f.tokens.head!);
    expect((list.json().questions as ManualQuestion[])[0]).toMatchObject({
      id: question.id,
      helped: true,
    });
  });
});

describe('the ticket’s points from the manual', () => {
  it('reads the breakdown’s problem against the machine’s manual', async () => {
    const ticket = (
      await f.admin.query(
        `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity)
         VALUES ($1, 'BD-0900', 'stopped', 'open', $2, 'Spindle oil level low, oil topping needed', now(), 'S3')
         RETURNING id`,
        [A, M_FREE],
      )
    ).rows[0].id as string;
    const { outcome, provider } = await answer('manual_hint', ticket, {
      asked: 'spindle oil level low',
      matches: ['P1'],
      found: true,
      safety: [],
      steps: [
        {
          key: 'P1',
          text: 'Top up the oil.',
          quote: 'Top up with ISO VG 32 oil to the upper mark',
        },
      ],
    });
    expect(outcome).toBe('ok');
    const sent = provider.calls[0]!.input as { breakdown: string; passages: { page: number }[] };
    expect(sent.breakdown).toContain('Spindle oil');
    expect(sent.passages[0]!.page).toBe(1);
    const hint = (
      await f.call('GET', `/api/v1/tickets/${ticket}/manual-hint`, f.tokens.technician!)
    ).json() as ManualAnswerReply;
    expect(hint.state).toBe('ready');
    expect(hint.answer!.steps.map((s) => s.page)).toEqual([1]);
    expect(hint.answer!.sample).toBe(true);
  });
});

describe('a newer manual', () => {
  it('replaces the older one for the same make and model once it is read', async () => {
    const res = await upload(manual, 'title=VMC%20manual%20rev%20B&make=acme&model=vmc%20850');
    const id = (res.json() as Manual).id;
    await runIngest(f.db.app, { tenantId: A, documentId: id });
    const old = (
      await f.call('GET', `/api/v1/manuals/${manualId}`, f.tokens.head!)
    ).json() as Manual;
    expect(old.replaced).toBe(true);
    const list = await f.call('GET', `/api/v1/manuals?machineId=${M_FREE}`, f.tokens.head!);
    expect((list.json().manuals as Manual[]).map((m) => m.id)).toEqual([id]);
  });
});
