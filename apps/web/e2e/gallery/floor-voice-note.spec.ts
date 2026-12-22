import { expect, test, type Page } from '@playwright/test';
import { mockFloor } from './floor-mock.js';

/**
 * Voice notes read on the server (ADR 0105): the phone records, sends the note, and shows what the server heard in
 * the worker's language for them to correct and approve. What was heard and what was approved are recorded as a
 * pair. When the server cannot read two notes in a row, the same sheet falls back to the phone's own recogniser and
 * says so. Words typed or corrected in the worker's language get their English from the server (`english` decides
 * what it answers: null makes it fail, so the word list is used).
 */
const HEARD = 'કુલર પાઇપ માંથી લીકેજ છે';
const APPROVED = 'કૂલન્ટ પાઇપ માંથી લીકેજ છે';

/** A recorder that yields four bytes of WebM header, and a recogniser the test can drive after a failed note. */
function doubles() {
  class FakeRecorder {
    static isTypeSupported = (type: string) => type === 'audio/webm';
    state = 'inactive';
    mimeType = 'audio/webm;codecs=opus';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])]) });
      setTimeout(() => this.onstop?.(), 0);
    }
  }
  class FakeRecogniser {
    lang = '';
    onstart: (() => void) | null = null;
    onresult: ((event: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    start() {
      (window as unknown as Record<string, unknown>).__say = (text: string) =>
        this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: true })] });
      setTimeout(() => this.onstart?.(), 0);
    }
    stop() {
      setTimeout(() => this.onend?.(), 0);
    }
    abort() {
      this.stop();
    }
  }
  Object.assign(window, {
    MediaRecorder: FakeRecorder,
    webkitSpeechRecognition: FakeRecogniser,
    SpeechRecognition: undefined,
  });
  const getUserMedia = () => Promise.resolve({ getTracks: () => [] });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
}

interface Seen {
  tickets: Record<string, unknown>[];
  notes: { url: string; type: string | undefined; bytes: number }[];
  pairs: Record<string, unknown>[];
  texts: Record<string, unknown>[];
}

/** The problem step for CNC-01 with the speech routes answered; `read` false makes the server fail the note. */
async function problemStep(
  page: Page,
  read: boolean,
  english: string | null = null,
): Promise<Seen> {
  const seen: Seen = { tickets: [], notes: [], pairs: [], texts: [] };
  await page.addInitScript(doubles);
  await mockFloor(page, {});
  await page.route('**/api/v1/speech**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/speech')) return route.fulfill({ json: { server: true } });
    if (path.endsWith('/speech/english')) {
      seen.texts.push(request.postDataJSON() as Record<string, unknown>);
      if (english === null)
        return route.fulfill({ status: 503, json: { error: { code: 'not_configured' } } });
      return route.fulfill({ json: { english } });
    }
    if (path.endsWith('/speech/approved')) {
      seen.pairs.push(request.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 204 });
    }
    seen.notes.push({
      url: request.url(),
      type: request.headers()['content-type'],
      bytes: request.postDataBuffer()?.length ?? 0,
    });
    if (!read) return route.fulfill({ status: 503, json: { error: { code: 'not_configured' } } });
    return route.fulfill({
      json: {
        noteId: '10000000-0000-4000-8000-000000000001',
        heard: HEARD,
        english: 'Cooler pipe leak',
      },
    });
  });
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/tickets'))
      seen.tickets.push(request.postDataJSON() as Record<string, unknown>);
  });
  await page.goto('/floor?m=CNC-01');
  await page.getByRole('button', { name: /^Machine has stopped/ }).click();
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  return seen;
}

test('a voice note is sent, shown in Gujarati, corrected, approved, and the pair is recorded', async ({
  page,
}) => {
  const seen = await problemStep(page, true);
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await sheet.getByRole('button', { name: 'Stop' }).click();

  const said = sheet.getByLabel('1. What you said (Gujarati)');
  await expect(said).toHaveValue(HEARD);
  expect(seen.notes).toHaveLength(1);
  expect(seen.notes[0]).toMatchObject({ type: 'audio/webm', bytes: 4 });
  expect(seen.notes[0]!.url).toContain('lang=gu-IN&field=problem');
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue('Cooler pipe leak');

  // The worker fixes one word; the English is made again from what they approved.
  await said.fill(APPROVED);
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByLabel('What is wrong?')).toHaveValue('Coolant pipe manthi leakage chhe');
  // The pair is sent without being waited for, so wait for it here.
  await expect.poll(() => seen.pairs.length).toBe(1);
  expect(seen.pairs).toEqual([
    {
      noteId: '10000000-0000-4000-8000-000000000001',
      lang: 'gu-IN',
      field: 'problem',
      heard: HEARD,
      approved: APPROVED,
      english: 'Coolant pipe manthi leakage chhe',
    },
  ]);

  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(seen.tickets[0]).toMatchObject({
    problem: 'Coolant pipe manthi leakage chhe',
    problemLang: APPROVED,
  });
});

test('when the server cannot read two notes in a row the sheet says so and the phone recogniser takes over', async ({
  page,
}) => {
  const seen = await problemStep(page, false);
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByRole('status')).toHaveText(
    'Could not read the voice note. Tap Start speaking and say it again.',
  );
  await expect(sheet.getByRole('note')).toHaveCount(0);

  // One failure is not enough to give up on the server: the second try is a voice note too.
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByRole('status')).toHaveText(
    "The voice service is not answering. This phone's own voice typing is used now: check the words carefully.",
  );
  expect(seen.notes).toHaveLength(2);
  await expect(sheet.getByRole('note')).toHaveText(/^Backup in use: this phone's own voice typing/);

  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await page.evaluate(
    (t) => (window as unknown as { __say: (t: string) => void }).__say(t),
    APPROVED,
  );
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue(
    'Coolant pipe manthi leakage chhe',
  );
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  expect(seen.notes).toHaveLength(2);
  await expect.poll(() => seen.pairs.length).toBe(1);
  // A pair from the phone's own recogniser carries no note id.
  expect(seen.pairs).toEqual([
    {
      lang: 'gu-IN',
      field: 'problem',
      heard: APPROVED,
      approved: APPROVED,
      english: 'Coolant pipe manthi leakage chhe',
    },
  ]);
});

test('corrected words get their English from the server, not from the word list', async ({
  page,
}) => {
  const seen = await problemStep(page, true, 'There is a leak from the coolant pipe');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue('Cooler pipe leak');
  await sheet.getByLabel('1. What you said (Gujarati)').fill(APPROVED);
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  expect(seen.texts).toEqual([{ text: APPROVED, lang: 'gu-IN' }]);
  await expect.poll(() => seen.pairs.length).toBe(1);
  expect(seen.pairs[0]).toMatchObject({
    approved: APPROVED,
    english: 'There is a leak from the coolant pipe',
  });
});

test('words typed before the note stay out of what the server is told it heard', async ({
  page,
}) => {
  const seen = await problemStep(page, true);
  const sheet = page.getByRole('dialog');
  const said = sheet.getByLabel('1. What you said (Gujarati)');
  await said.fill('સવારથી');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(said).toHaveValue(`સવારથી ${HEARD}`);

  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => seen.pairs.length).toBe(1);
  // The server matches the approval against its own transcript: `heard` is the note alone, `approved` the whole box.
  expect(seen.pairs[0]).toMatchObject({
    noteId: '10000000-0000-4000-8000-000000000001',
    heard: HEARD,
    approved: `સવારથી ${HEARD}`,
  });
});
