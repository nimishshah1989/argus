import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { A, B, startFixture, type Fixture } from './plant-settings-fixture.js';

const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.from('a voice note')]);
const HEARD = 'કુલર પાઇપ માંથી લીકેજ છે';
const APPROVED = 'કૂલન્ટ પાઇપ માંથી લીકેજ છે';

interface Sent {
  mode: string;
  lang: string;
  terms: string[];
}
const sent: Sent[] = [];
let fail = false;

let f: Fixture;
beforeAll(async () => {
  // A key turns the Sarvam client on; its only way out (fetch) is replaced, so nothing leaves the test.
  process.env.SARVAM_API_KEY = 'test-key';
  process.env.SPEECH_DAILY_NOTES = '4';
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const form = init.body as FormData;
    const mode = String(form.get('mode'));
    sent.push({
      mode,
      lang: String(form.get('language_code')),
      terms: JSON.parse(String(form.get('keyterms') ?? '[]')) as string[],
    });
    if (fail) return new Response('{}', { status: 503 });
    const transcript = mode === 'translate' ? 'Leakage from the cooler pipe' : HEARD;
    return new Response(JSON.stringify({ transcript }));
  });
  f = await startFixture();
}, 180_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  delete process.env.SARVAM_API_KEY;
  delete process.env.SPEECH_DAILY_NOTES;
  await f.stop();
});

const operator = () => f.tokens.operator!;
const note = (
  token: string,
  body = WEBM,
  query = 'lang=gu-IN&field=problem',
  type = 'audio/webm',
) =>
  f.app.inject({
    method: 'POST',
    url: `/api/v1/speech/notes?${query}`,
    headers: {
      host: `${token === f.tokens['b-admin'] ? 'plant-b' : 'plant-a'}.localhost`,
      'content-type': type,
      authorization: `Bearer ${token}`,
    },
    payload: body,
  });
const consent = (tenant: string, keepAudio: boolean, status = 'granted') =>
  f.admin.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'speech.consent', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [tenant, JSON.stringify({ status, signedOn: '2026-12-14', keepAudio })],
  );
const rows = async (tenant = A) =>
  (
    await f.admin.query(
      `SELECT s.model_ref AS provider, s.output->>'heard' AS heard, s.output->>'english' AS english,
              s.output->>'approved' AS approved, s.decision, f.content IS NOT NULL AS kept,
              (s.output->>'audioBytes')::int AS audio_bytes
         FROM ai_suggestion s LEFT JOIN file f ON f.id = (s.output->>'fileId')::uuid
        WHERE s.tenant_id = $1 AND s.feature = 'transcription' ORDER BY s.created_at`,
      [tenant],
    )
  ).rows;

describe('the language the mic listens in (ADR 0146)', () => {
  const status = async () => (await f.call('GET', '/api/v1/speech', operator())).json();
  const putOwn = (lang: string | null) =>
    f.call('PUT', '/api/v1/speech/language', operator(), { lang });

  it("is Gujarati until the plant sets one, then the plant's, then the person's own, and null hands it back", async () => {
    expect(await status()).toMatchObject({ lang: 'gu-IN', plantLang: 'gu-IN', personLang: null });
    await f.call('PUT', '/api/v1/settings/speech.language', f.tokens['admin']!, { value: 'hi-IN' });
    expect(await status()).toMatchObject({ lang: 'hi-IN', plantLang: 'hi-IN', personLang: null });
    expect((await putOwn('en-IN')).statusCode).toBe(200);
    expect(await status()).toMatchObject({
      lang: 'en-IN',
      plantLang: 'hi-IN',
      personLang: 'en-IN',
    });
    expect((await putOwn('ta-IN')).statusCode).toBe(422);
    expect((await putOwn(null)).statusCode).toBe(200);
    expect(await status()).toMatchObject({ lang: 'hi-IN', personLang: null });
    expect(
      (await f.call('PUT', '/api/v1/settings/speech.language', operator(), { value: 'gu-IN' }))
        .statusCode,
    ).toBe(403);
  });
});

describe('voice notes', () => {
  it('without the plant consent nothing is sent, and the phone is told to use its own recogniser', async () => {
    expect((await f.call('GET', '/api/v1/speech', operator())).json()).toMatchObject({
      server: false,
    });
    expect((await note(operator())).statusCode).toBe(503);
    await consent(A, false, 'withdrawn');
    expect((await note(operator())).statusCode).toBe(503);
    expect(sent).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it('with consent the note is read in the language spoken, hinted with the plant words, and stored unapproved', async () => {
    await consent(A, false);
    expect((await f.call('GET', '/api/v1/speech', operator())).json()).toMatchObject({
      server: true,
    });
    const reply = await note(operator());
    expect(reply.statusCode).toBe(200);
    const body = reply.json();
    expect(body).toMatchObject({ heard: HEARD, english: 'Leakage from the cooler pipe' });
    expect(sent.map((s) => s.mode).sort()).toEqual(['transcribe', 'translate']);
    expect(sent[0]!.lang).toBe('gu-IN');
    const own = await f.admin.query(
      'SELECT source FROM glossary_term WHERE tenant_id = $1 AND active',
      [A],
    );
    expect(sent[0]!.terms).toEqual(expect.arrayContaining(own.rows.map((r) => r.source)));
    expect(await rows()).toEqual([
      {
        provider: 'sarvam/saaras:v4',
        heard: HEARD,
        english: 'Leakage from the cooler pipe',
        approved: null,
        decision: null,
        kept: false,
        audio_bytes: WEBM.length,
      },
    ]);

    const approve = (token: string) =>
      f.call('POST', '/api/v1/speech/approved', token, {
        noteId: body.noteId,
        lang: 'gu-IN',
        field: 'problem',
        heard: HEARD,
        approved: APPROVED,
        english: 'Coolant pipe manthi leakage chhe',
      });
    // Another login cannot approve this worker's note; the worker can, once.
    expect((await approve(f.tokens.technician!)).statusCode).toBe(404);
    expect((await approve(operator())).statusCode).toBe(204);
    expect((await approve(operator())).statusCode).toBe(404);
    expect((await rows())[0]).toMatchObject({
      approved: APPROVED,
      decision: 'changed',
      english: 'Coolant pipe manthi leakage chhe',
    });
  });

  it('the recording is kept only when the consent says so', async () => {
    await consent(A, true);
    expect((await note(operator())).statusCode).toBe(200);
    expect((await rows()).map((r) => r.kept)).toEqual([false, true]);
  });

  it('refuses what is not a recording, an unknown language, and a body over the limit', async () => {
    expect((await note(operator(), Buffer.from('not audio at all'))).statusCode).toBe(422);
    expect((await note(operator(), WEBM, 'lang=fr-FR&field=problem')).statusCode).toBe(422);
    const big = Buffer.concat([WEBM, Buffer.alloc(2 * 1024 * 1024)]);
    expect((await note(operator(), big)).statusCode).toBe(413);
    expect((await note('nobody')).statusCode).toBe(401);
  });

  it("a failing service answers 503, and the call still uses one of the day's slots", async () => {
    const before = await rows();
    fail = true;
    expect((await note(operator())).statusCode).toBe(503);
    fail = false;
    const after = await rows();
    expect(after).toHaveLength(before.length + 1);
    // Nothing was heard, so there is nothing to approve or learn from.
    expect(after.at(-1)).toMatchObject({
      heard: null,
      approved: null,
      decision: null,
      kept: false,
    });
  });

  it('a pair from the phone recogniser is stored with no recording, and the learner counts corrections', async () => {
    const pair = (heard: string, approved: string) =>
      f.call('POST', '/api/v1/speech/approved', operator(), {
        lang: 'gu-IN',
        field: 'problem',
        heard,
        approved,
        english: '',
      });
    expect((await pair('કુલર ઓછું છે', 'કૂલન્ટ ઓછું છે')).statusCode).toBe(204);
    expect((await pair('ચક ઢીલો છે', 'ચક ઢીલો છે')).statusCode).toBe(204);
    expect((await pair('', 'x')).statusCode).toBe(422);
    expect((await f.call('GET', '/api/v1/speech/learned', operator())).statusCode).toBe(403);
    const learned = (await f.call('GET', '/api/v1/speech/learned', f.tokens.head!)).json();
    expect(learned).toEqual({
      notes: 3,
      unchanged: 1,
      corrections: [{ heard: 'કુલર', approved: 'કૂલન્ટ', count: 2 }],
    });
    // What the workers corrected to is now a hint on the next note.
    sent.length = 0;
    expect((await note(operator())).statusCode).toBe(200);
    expect(sent[0]!.terms).toContain('કૂલન્ટ');
  });

  it('the daily limit (4 here) counts the failed call too, and another plant sees none of this', async () => {
    // Three notes were read and one call failed: the four slots are used.
    expect((await note(operator())).statusCode).toBe(429);
    expect(sent).toHaveLength(2);
    expect((await f.call('GET', '/api/v1/speech', f.tokens['b-admin']!)).json()).toMatchObject({
      server: false,
    });
    expect((await f.call('GET', '/api/v1/speech/learned', f.tokens['b-admin']!)).json()).toEqual({
      notes: 0,
      unchanged: 0,
      corrections: [],
    });
    expect(await rows(B)).toEqual([]);
  });

  it('six notes sent at the same moment cannot take more than the four slots', async () => {
    await consent(B, false);
    sent.length = 0;
    const codes = await Promise.all(
      Array.from({ length: 6 }, async () => (await note(f.tokens['b-admin']!)).statusCode),
    );
    expect(codes.sort()).toEqual([200, 200, 200, 200, 429, 429]);
    // Two calls a note (as spoken, and English): only the four that had a slot reached the service.
    expect(sent).toHaveLength(8);
  });
});
