import { describe, expect, it } from 'vitest';
import {
  blockReasons,
  cardFromAlarm,
  isChecked,
  signalsIn,
  visibleCard,
  type AlarmCard,
} from './index.js';

// Made-up rows in the shape of a machine builder's alarm table (ADR 0167). No maker's text is kept in the repo.
const row = {
  code: '1234',
  title: 'Changer arm not ready',
  cause: 'The changer arm is not at a known position (X20.1=X20.2=1)',
  steps: [
    '40 tools: Changer arm not at middle',
    '80 tools: Changer arm not at spindle side',
    'Arm left and right same time "1" X20.1=X20.2=1',
    'Check the arm left proximity sensor and its cable',
    'Replace the solenoid valve if the arm does not move',
  ],
};

describe('cardFromAlarm', () => {
  const card = cardFromAlarm(row, { page: 26 });

  it('keeps code, title and page', () => {
    expect([card.version, card.code, card.title, card.page]).toEqual([
      1,
      '1234',
      'Changer arm not ready',
      26,
    ]);
  });

  it('reads the magazine a step is for in either form, and still sees the step', () => {
    const c = cardFromAlarm(
      {
        code: '4321',
        title: 'Pocket not ready',
        cause: null,
        steps: ['(80-tool magazine) Check the pocket sensor X9.1=1', '40 tools: Pocket not down'],
      },
      { page: 3 },
    );
    expect(c.steps.map((s) => [s.group, s.text])).toEqual([
      ['80 tools', 'Check the pocket sensor X9.1=1'],
    ]);
    expect(c.conditions.map((l) => [l.group, l.text])).toEqual([['40 tools', 'Pocket not down']]);
  });

  it('puts states under conditions and instructions under steps', () => {
    expect(card.conditions.map((c) => c.text)).toEqual([
      'Changer arm not at middle',
      'Changer arm not at spindle side',
      'Arm left and right same time "1" X20.1=X20.2=1',
    ]);
    expect(card.steps.map((s) => s.text)).toEqual([
      'Check the arm left proximity sensor and its cable',
      'Replace the solenoid valve if the arm does not move',
    ]);
  });

  it('reads a state that starts like a verb as a condition', () => {
    const c = cardFromAlarm(
      { ...row, steps: ['Ready signal from the magazine is off', 'Reconnect the sensor cable'] },
      { page: 1 },
    );
    expect([c.conditions.map((l) => l.text), c.steps.map((l) => l.text)]).toEqual([
      ['Ready signal from the magazine is off'],
      ['Reconnect the sensor cable'],
    ]);
  });

  it('keeps the magazine group of a condition apart from its words', () => {
    expect(card.conditions.map((c) => c.group)).toEqual(['40 tools', '80 tools', null]);
  });

  it('leaves power state, role and hazard empty for a person to set', () => {
    expect(card.steps.every((s) => s.power === null && s.role === null && s.hazard === null)).toBe(
      true,
    );
    expect(isChecked(card)).toBe(false);
  });

  it('marks a line translated from the Chinese and keeps its language', () => {
    const more = cardFromAlarm(row, {
      page: 26,
      translated: ['Check the magazine lock pin sensor'],
    });
    const last = more.steps.at(-1)!;
    expect([last.text, last.lang, last.translated]).toEqual([
      'Check the magazine lock pin sensor',
      'zh',
      true,
    ]);
    expect(more.steps[0]!.translated).toBe(false);
  });
});

describe('signalsIn', () => {
  it('reads a chain of signals sharing one value', () => {
    expect(signalsIn('X20.1=X20.2=1')).toEqual([
      { code: 'X20.1', sign: '=', value: 1 },
      { code: 'X20.2', sign: '=', value: 1 },
    ]);
  });

  it('keeps a not-equal sign', () => {
    expect(signalsIn('Arm time out (X15.2≠1)')).toEqual([{ code: 'X15.2', sign: '≠', value: 1 }]);
  });

  it('treats a value the scan dropped as unknown, never as 1', () => {
    expect(signalsIn('X16.4=X16.2')).toEqual([
      { code: 'X16.4', sign: null, value: null },
      { code: 'X16.2', sign: null, value: null },
    ]);
  });

  it('reads a bare address as a signal with no expected value', () => {
    expect(signalsIn('see X3.0 and Y12.5')).toEqual([
      { code: 'X3.0', sign: null, value: null },
      { code: 'Y12.5', sign: null, value: null },
    ]);
  });

  it('ignores a signal-like piece inside a longer name', () => {
    expect(signalsIn('part AX20.1 and X20.1A')).toEqual([]);
  });
});

const checked = (card: AlarmCard): AlarmCard => ({
  ...card,
  steps: card.steps.map((s, i) => ({
    ...s,
    power: i === 0 ? 'locked_out' : 'powered_guards_closed',
    role: i === 0 ? 'fitter' : 'electrician',
    hazard: i === 0 ? 'Arm may move on stored air' : 'Live terminals in the cabinet',
  })),
});

describe('isChecked', () => {
  it('is true only when every step has power state, role and hazard', () => {
    const card = checked(cardFromAlarm(row, { page: 26 }));
    expect(isChecked(card)).toBe(true);
    expect(isChecked({ ...card, steps: [{ ...card.steps[0]!, hazard: '' }, card.steps[1]!] })).toBe(
      false,
    );
  });
});

describe('blockReasons', () => {
  const card = cardFromAlarm(row, { page: 26 });

  it('is empty when both readers agreed and nothing is restricted', () => {
    expect(blockReasons(card, { unsure: [], restricted: false })).toEqual([]);
  });

  it('blocks a card naming a code only one reader saw', () => {
    expect(blockReasons(card, { unsure: ['X20.2'], restricted: false })).toEqual(['codes_unsure']);
  });

  it('blocks a card whose own alarm number only one reader saw', () => {
    expect(blockReasons(card, { unsure: ['1234'], restricted: false })).toEqual(['codes_unsure']);
  });

  it("blocks a card when the readers read a code's sign differently", () => {
    expect(blockReasons(card, { unsure: [], unsureSigns: ['X20.1'], restricted: false })).toEqual([
      'sign_unsure',
    ]);
  });

  it('blocks a restricted row', () => {
    expect(blockReasons(card, { unsure: [], restricted: true })).toEqual(['restricted']);
  });

  it('blocks a step that switches off a guard or interlock', () => {
    const bad = cardFromAlarm(
      { ...row, steps: ['Bypass the door interlock with a jumper'] },
      { page: 1 },
    );
    expect(blockReasons(bad, { unsure: [], restricted: false })).toEqual(['interlock']);
    const off = cardFromAlarm({ ...row, steps: ['Set the door check ineffective'] }, { page: 1 });
    expect(blockReasons(off, { unsure: [], restricted: false })).toEqual(['interlock']);
  });
});

describe('visibleCard', () => {
  const machine = 'm-hmc2';
  const base = checked(cardFromAlarm(row, { page: 26 }));

  it('shows a blocked card as title and page only', () => {
    const v = visibleCard(
      base,
      { status: 'blocked', machineIds: [machine] },
      { role: 'fitter', machineId: machine },
    );
    expect([v.blocked, v.conditions.length, v.steps.length, v.page]).toEqual([true, 0, 0, 26]);
  });

  it('shows meaning and conditions of a card only read by machine, with no steps', () => {
    const v = visibleCard(
      base,
      { status: 'read', machineIds: [] },
      { role: 'fitter', machineId: machine },
    );
    expect([v.unchecked, v.conditions.length, v.steps.length]).toEqual([true, 3, 0]);
  });

  it('shows no steps on a machine the card was not checked on', () => {
    const v = visibleCard(
      base,
      { status: 'checked', machineIds: ['m-hmc3'] },
      { role: 'fitter', machineId: machine },
    );
    expect(v.steps).toEqual([]);
    expect(v.notCheckedHere).toBe(true);
  });

  it('shows a fitter an electrician step as a call, without its text', () => {
    const v = visibleCard(
      base,
      { status: 'checked', machineIds: [machine] },
      { role: 'fitter', machineId: machine },
    );
    expect(v.steps.map((s) => ('call' in s ? s : s.text))).toEqual([
      'Check the arm left proximity sensor and its cable',
      { call: 'electrician' },
    ]);
  });

  it('shows an electrician every step with its power state and hazard', () => {
    const v = visibleCard(
      base,
      { status: 'checked', machineIds: [machine] },
      { role: 'electrician', machineId: machine },
    );
    expect(v.steps.map((s) => ('call' in s ? null : s.power))).toEqual([
      'locked_out',
      'powered_guards_closed',
    ]);
  });

  it('shows no steps while any step lacks its safety fields, even if marked checked', () => {
    const raw = cardFromAlarm(row, { page: 26 });
    const v = visibleCard(
      raw,
      { status: 'checked', machineIds: [machine] },
      { role: 'electrician', machineId: machine },
    );
    expect(v.steps).toEqual([]);
  });
});
