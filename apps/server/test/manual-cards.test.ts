import { describe, expect, it } from 'vitest';
import { cardOf, withCheck, type CheckedBefore } from '../src/modules/ai/manuals/cards.js';

/**
 * Repair cards written when a manual's rows are cut (ADR 0167). Made-up rows shaped like a bilingual alarm table;
 * no real manual text is in this file.
 */
const BODY =
  '| 3100 GRIPPER SENSOR ERROR (A7.4) | Cause(s): GRIPPER SENSOR ERROR Troubleshooting: 1.80 TOOL Check gripper middle and gripper left same time "1" X21.0=X21.4=1 2.Gripper in and out same time "1" X22.6=X23.0=1 |';
const alarm = { kind: 'alarm' as const, code: '3100', body: BODY, page: 7, restricted: false };

describe('the card written for a cut row', () => {
  it('writes none for a passage', () => {
    const k = cardOf({ ...alarm, kind: 'passage', code: null }, []);
    expect(k).toMatchObject({ card: null, status: 'read', blocked: [] });
  });

  it('writes an unchecked card for an alarm row, with its steps apart from its conditions', () => {
    const k = cardOf(alarm, []);
    expect(k.status).toBe('read');
    expect(k.card?.code).toBe('3100');
    expect(k.card?.page).toBe(7);
    expect(k.card?.steps.map((s) => s.group)).toEqual(['80 tools']);
    expect(k.card?.steps[0]?.power).toBeNull();
    expect(k.card?.conditions).toHaveLength(1);
  });

  it('writes none for a garbled row that has only a title', () => {
    const garbled = '| 1015 T CODE NO (A1.0) | sh / dis / ic / ne / it / an / 0 / 1 |';
    expect(cardOf({ ...alarm, code: '1015', body: garbled }, []).card).toBeNull();
  });

  it('writes a card for a short real row with no cause or steps', () => {
    const short =
      '| 2105 PALLET CLAMP FAULT (A4.2) | Clamp switch X7.4 not made | Clean and check the clamp switch |';
    expect(cardOf({ ...alarm, code: '2105', body: short }, []).card?.code).toBe('2105');
  });

  it('blocks the card when a signal on its page was seen by one reader only', () => {
    expect(cardOf(alarm, ['X21.4'])).toMatchObject({
      status: 'blocked',
      blocked: ['codes_unsure'],
    });
  });

  it('blocks a withheld row', () => {
    expect(cardOf({ ...alarm, restricted: true }, [])).toMatchObject({
      status: 'blocked',
      blocked: ['restricted'],
    });
  });

  describe('when the rows are cut again', () => {
    const fresh = cardOf(alarm, []).card!;
    const checked: CheckedBefore = {
      code: '3100',
      card: {
        ...fresh,
        page: 6,
        steps: fresh.steps.map((s) => ({
          ...s,
          power: 'locked_out' as const,
          role: 'fitter' as const,
          hazard: 'Pinch point at the gripper',
        })),
      },
      machineIds: ['00000000-0000-4000-8000-000000000001'],
      checkedBy: '00000000-0000-4000-8000-000000000002',
      checkedAt: '2027-01-02T08:00:00.000Z',
    };

    it('keeps a person’s checks on a card whose words did not change, at its new page', () => {
      const k = cardOf(alarm, [], [checked]);
      expect(k.status).toBe('checked');
      expect(k.card?.page).toBe(7);
      expect(k.card?.steps[0]).toMatchObject({ power: 'locked_out', role: 'fitter' });
      expect(k.machineIds).toEqual(checked.machineIds);
      expect(k.checkedAt).toBe(checked.checkedAt);
    });

    it('keeps the check on a card read back from the database, whose keys come back in another order', () => {
      const reorder = (v: unknown): unknown =>
        Array.isArray(v)
          ? v.map(reorder)
          : v !== null && typeof v === 'object'
            ? Object.fromEntries(
                Object.entries(v)
                  .reverse()
                  .map(([k, x]) => [k, reorder(x)]),
              )
            : v;
      const stored = { ...checked, card: reorder(checked.card) as CheckedBefore['card'] };
      expect(cardOf(alarm, [], [stored]).status).toBe('checked');
    });

    it('starts again unchecked when the words changed', () => {
      const k = cardOf(
        { ...alarm, body: BODY.replace('gripper left', 'gripper right') },
        [],
        [checked],
      );
      expect(k).toMatchObject({ status: 'read', machineIds: [], checkedAt: null });
      expect(k.card?.steps[0]?.power).toBeNull();
    });

    it('never keeps a check on a card that is now blocked', () => {
      expect(cardOf(alarm, ['X21.0'], [checked])).toMatchObject({
        status: 'blocked',
        machineIds: [],
      });
    });
  });
});

describe('a person checking a card', () => {
  const card = cardOf(alarm, []).card!;
  const set = {
    power: 'locked_out' as const,
    role: 'electrician' as const,
    hazard: ' Live terminals ',
  };

  it('sets power state, role and hazard on every step, in order', () => {
    const two = cardOf(
      {
        ...alarm,
        body: '| 3100 GRIPPER SENSOR ERROR (A7.4) | Cause(s): GRIPPER SENSOR ERROR Troubleshooting: 1. Check the gripper sensor X21.0 2. Replace the sensor cable |',
      },
      [],
    ).card!;
    expect(two.steps).toHaveLength(2);
    const checked = withCheck(two, [
      { power: 'powered_guards_closed', role: 'fitter', hazard: 'Moving gripper' },
      { power: 'locked_out', role: 'electrician', hazard: ' Live terminals ' },
    ]);
    expect(checked?.steps.map((s) => [s.text, s.power, s.role, s.hazard])).toEqual([
      [two.steps[0]!.text, 'powered_guards_closed', 'fitter', 'Moving gripper'],
      [two.steps[1]!.text, 'locked_out', 'electrician', 'Live terminals'],
    ]);
  });

  it('refuses a check that misses a step, names one too many, or leaves a hazard blank', () => {
    expect(withCheck(card, [])).toBeNull();
    expect(withCheck(card, [...card.steps.map(() => set), set])).toBeNull();
    expect(
      withCheck(
        card,
        card.steps.map(() => ({ ...set, hazard: '   ' })),
      ),
    ).toBeNull();
  });
});
