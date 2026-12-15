import { expect, test, type Page } from '@playwright/test';
import { mockFloor } from './floor-mock.js';

/**
 * Voice entry on the floor's problem step (ADR 0105), with the browser's recogniser replaced by a double: a worker
 * speaks Gujarati or Hindi, reads what was heard, approves it, and the report is sent with the English for the
 * office and the worker's own words. Without a recogniser, or with the microphone refused, typing does the same.
 */
const SAID_GU = 'કૂલન્ટ પાઇપ માંથી લીકેજ છે';
const ENGLISH_GU = 'Coolant pipe manthi leakage chhe';

/** A recogniser the test drives: `window.__say(text)` is a final result; `window.__heardLang` is what it was asked for. */
function fakeRecogniser(mic: string) {
  class Fake {
    lang = '';
    onstart: (() => void) | null = null;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    start() {
      const w = window as unknown as Record<string, unknown>;
      w.__heardLang = this.lang;
      w.__say = (text: string) =>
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
  const getUserMedia = () =>
    mic === 'allowed'
      ? Promise.resolve({ getTracks: () => [] })
      : Promise.reject(Object.assign(new Error('refused'), { name: 'NotAllowedError' }));
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
}

function noRecogniser() {
  Object.assign(window, { webkitSpeechRecognition: undefined, SpeechRecognition: undefined });
}

/** Open the problem step for CNC-01 and collect what Send posts. */
async function problemStep(page: Page): Promise<{ sent: Record<string, unknown>[] }> {
  const sent: Record<string, unknown>[] = [];
  await mockFloor(page, {});
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/tickets'))
      sent.push(request.postDataJSON() as Record<string, unknown>);
  });
  await page.goto('/floor?m=CNC-01');
  await page.getByRole('button', { name: /^Machine has stopped/ }).click();
  return { sent };
}

const say = (page: Page, text: string) =>
  page.evaluate((t) => (window as unknown as { __say: (t: string) => void }).__say(t), text);

test('a worker speaks Gujarati, approves what was heard, and both texts are saved', async ({
  page,
}) => {
  await page.addInitScript(fakeRecogniser, 'allowed');
  const { sent } = await problemStep(page);

  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Speak: What is wrong?' });
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  expect(
    await page.evaluate(() => (window as unknown as { __heardLang: string }).__heardLang),
  ).toBe('gu-IN');

  await say(page, SAID_GU);
  const said = sheet.getByLabel('1. What you said (Gujarati)');
  await expect(said).toHaveValue(SAID_GU);
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue(ENGLISH_GU);
  await expect(sheet.getByText('Words found: coolant, pipe, leakage')).toBeVisible();

  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByLabel('What is wrong?')).toHaveValue(ENGLISH_GU);

  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ problem: ENGLISH_GU, problemLang: SAID_GU, kind: 'stopped' });
});

test('the worker corrects what was heard before approving, and the correction is what is saved', async ({
  page,
}) => {
  await page.addInitScript(fakeRecogniser, 'allowed');
  const { sent } = await problemStep(page);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  await say(page, 'મોટર ગરબ છે');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await expect(sheet.getByLabel('2. English for the office')).toHaveValue('Motor garab chhe');

  await sheet.getByLabel('1. What you said (Gujarati)').fill('મોટર ગરમ છે');
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent[0]).toMatchObject({ problem: 'Motor hot chhe', problemLang: 'મોટર ગરમ છે' });
});

test('Hindi is one tap away, the recogniser is asked for it, and the phone remembers it', async ({
  page,
}) => {
  await page.addInitScript(fakeRecogniser, 'allowed');
  const { sent } = await problemStep(page);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Change/ })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hindi' }).click();
  const sheet = page.getByRole('dialog', { name: 'Speak: What is wrong?' });
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  expect(
    await page.evaluate(() => (window as unknown as { __heardLang: string }).__heardLang),
  ).toBe('hi-IN');
  await say(page, 'मोटर से आवाज़ आ रही है');
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(page.getByLabel('What is wrong?')).toHaveValue('Motor se noise a rahi hai');
  await expect(page.getByRole('button', { name: 'Speak', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent[0]).toMatchObject({ problemLang: 'मोटर से आवाज़ आ रही है' });
});

test('with no recogniser in the browser the worker types Gujarati in the same sheet and it saves', async ({
  page,
}) => {
  await page.addInitScript(noRecogniser);
  const { sent } = await problemStep(page);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toContainText('Voice is not available in this browser');

  await sheet.getByLabel('1. What you said (Gujarati)').fill('પંપ બંધ છે');
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(page.getByLabel('What is wrong?')).toHaveValue('Pump stopped chhe');
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent[0]).toMatchObject({ problem: 'Pump stopped chhe', problemLang: 'પંપ બંધ છે' });
});

test('a refused microphone says how to allow it, and nothing is used until there is text', async ({
  page,
}) => {
  await page.addInitScript(fakeRecogniser, 'refused');
  await problemStep(page);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toContainText('The microphone is blocked');
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Nothing to use yet. Speak or type first.');
  await expect(sheet).toBeVisible();
});

test('typing in the problem box needs no sheet, and sends no second text', async ({ page }) => {
  const { sent } = await problemStep(page);
  await page.getByLabel('What is wrong?').fill('coolant leakge');
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent[0]).toMatchObject({ problem: 'coolant leakge' });
  expect(sent[0]).not.toHaveProperty('problemLang');
});

test('a quick chip after speaking replaces the problem, and the spoken words are not sent with it', async ({
  page,
}) => {
  await page.addInitScript(fakeRecogniser, 'allowed');
  const { sent } = await problemStep(page);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Start speaking' }).click();
  await expect(sheet.getByRole('status')).toHaveText('Listening. Speak now.');
  // Nothing can be approved while it is still listening.
  await expect(sheet.getByRole('button', { name: 'Looks right, use it' })).toBeDisabled();
  await say(page, SAID_GU);
  await sheet.getByRole('button', { name: 'Stop' }).click();
  await sheet.getByRole('button', { name: 'Looks right, use it' }).click();
  await expect(page.getByLabel('What is wrong?')).toHaveValue(ENGLISH_GU);

  const chip = page.locator('.v2-floor-chip').first();
  const label = (await chip.textContent()) ?? '';
  await chip.click();
  await expect(page.getByLabel('What is wrong?')).toHaveValue(label);
  await page.getByRole('button', { name: 'Send: machine has stopped' }).click();
  await expect(page.getByRole('heading', { name: 'Sent to maintenance' })).toBeVisible();
  expect(sent[0]).toMatchObject({ problem: label });
  expect(sent[0]).not.toHaveProperty('problemLang');
});
