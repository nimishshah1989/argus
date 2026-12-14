import { expect, test, type Page } from '@playwright/test';
import { TICKETS, mockDesk } from './desk-mock.js';

/**
 * Voice entry on the breakdown report (ADR 0105), where the incumbent maintenance form has it: a "Speak in Gujarati"
 * button under Problem Description and under Corrective Action. The technician speaks, approves what was heard, and
 * the English is added to the box. The browser's recogniser is replaced by a double.
 */
const SAID = 'બેરિંગ બદલ્યું';
const ENGLISH = 'Bearing badalyun';

/** A recogniser the test drives: `window.__say(text)` is a final result. */
function fakeRecogniser() {
  class Fake {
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
  Object.assign(window, { webkitSpeechRecognition: Fake, SpeechRecognition: undefined });
  const getUserMedia = () => Promise.resolve({ getTracks: () => [] });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
}

async function reportForm(page: Page) {
  await page.addInitScript(fakeRecogniser);
  await mockDesk(page);
  await page.goto(`/desk/${TICKETS.closed}`);
  await page.getByRole('button', { name: 'Fill report' }).click();
  return page.getByRole('form', { name: 'Breakdown report' });
}

async function speak(page: Page, text: string) {
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await page.evaluate((t) => (window as unknown as { __say: (t: string) => void }).__say(t), text);
  await sheet.getByRole('button', { name: 'Stop' }).click();
  return sheet;
}

test.use({ viewport: { width: 360, height: 740 } });

test('both long boxes of the report have the button, and the keyboard hint is said once', async ({
  page,
}) => {
  const form = await reportForm(page);
  await expect(form.getByRole('button', { name: 'Speak in Gujarati' })).toHaveCount(2);
  await expect(form.getByText(/^Mic not working\?/)).toHaveCount(1);
});

test('a technician says what was done in Gujarati, approves it, and it is added after what was typed', async ({
  page,
}) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && !request.url().includes('/speech/'))
      writes.push(request.url());
  });
  const form = await reportForm(page);
  const action = form.getByLabel('Corrective Action');
  await action.fill('Part 6204.');
  await form.getByRole('button', { name: 'Speak in Gujarati' }).nth(1).click();
  await expect(
    page.getByRole('dialog', { name: 'Speak in Gujarati: Corrective Action' }),
  ).toBeVisible();
  const sheet = await speak(page, SAID);
  await expect(sheet.getByLabel('1. What you said (Gujarati)')).toHaveValue(SAID);
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue(ENGLISH);
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(sheet).toBeHidden();
  await expect(action).toHaveValue(`Part 6204. ${ENGLISH}`);
  // Nothing in the sheet sent the form: no write went to the server.
  expect(writes).toEqual([]);
});

test('the problem box is filled the same way, and Cancel leaves the box as it was', async ({
  page,
}) => {
  const form = await reportForm(page);
  const problem = form.getByLabel('Problem Description');
  const before = await problem.inputValue();
  await form.getByRole('button', { name: 'Speak in Gujarati' }).first().click();
  const sheet = await speak(page, SAID);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(problem).toHaveValue(before);

  await form.getByRole('button', { name: 'Speak in Gujarati' }).first().click();
  await (await speak(page, SAID)).getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(problem).toHaveValue(`${before} ${ENGLISH}`.trim());
});
