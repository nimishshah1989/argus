// ADR 0097: a checklist point may carry its text, a mandatory mark and, for a reading, limits. The change is
// additive: every item written before it still parses, unchanged.
import { describe, expect, it } from 'vitest';
import {
  PM_READING_UNITS,
  pmChecklistItemSchema,
  pmChecklistSchema,
  pmPlanPatchSchema,
} from '../src/pm.js';
import { pmReportSchema } from '../src/ticket.js';

const OLD_TICK = { id: '1', kind: 'tick', point: 1 };
const OLD_READING = {
  id: '4.bx',
  kind: 'reading',
  point: 4,
  metric: 'bx',
  label: 'Backlash X',
  unit: 'mm',
};

describe('a checklist item (ADR 0097)', () => {
  it('parses the items stored before the change, as they are', () => {
    expect(pmChecklistItemSchema.parse(OLD_TICK)).toEqual(OLD_TICK);
    expect(pmChecklistItemSchema.parse(OLD_READING)).toEqual(OLD_READING);
  });

  it('takes a text and a mandatory mark on a tick', () => {
    const item = { ...OLD_TICK, label: 'Check the lubrication oil level', mandatory: true };
    expect(pmChecklistItemSchema.parse(item)).toEqual(item);
    expect(pmChecklistItemSchema.safeParse({ ...OLD_TICK, label: '' }).success).toBe(false);
    expect(pmChecklistItemSchema.safeParse({ ...OLD_TICK, label: 'x'.repeat(201) }).success).toBe(
      false,
    );
    // Limits belong to a reading: a tick has nothing to measure.
    expect(pmChecklistItemSchema.safeParse({ ...OLD_TICK, max: 1 }).success).toBe(false);
  });

  it('takes a mandatory mark and one or both limits on a reading', () => {
    for (const limits of [{ min: 0, max: 0.02 }, { max: 0.02 }, { min: 4 }, { min: 2, max: 2 }]) {
      const item = { ...OLD_READING, mandatory: true, ...limits };
      expect(pmChecklistItemSchema.parse(item)).toEqual(item);
    }
  });

  it('refuses a lower limit above the upper one, naming the field', () => {
    const parsed = pmChecklistItemSchema.safeParse({ ...OLD_READING, min: 0.05, max: 0.02 });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(['min']);
  });

  it('keeps millimetres and takes only a unit of the fixed list', () => {
    expect(PM_READING_UNITS).toContain('mm');
    for (const unit of PM_READING_UNITS)
      expect(pmChecklistItemSchema.safeParse({ ...OLD_READING, unit }).success).toBe(true);
    expect(pmChecklistItemSchema.safeParse({ ...OLD_READING, unit: 'furlong' }).success).toBe(
      false,
    );
  });
});

describe('a whole checklist, as Settings writes it', () => {
  it('refuses an id used twice and the id of the meter reading', () => {
    expect(pmChecklistSchema.safeParse([OLD_TICK, OLD_READING]).success).toBe(true);
    const twice = pmChecklistSchema.safeParse([OLD_TICK, { ...OLD_TICK, point: 2 }]);
    expect(twice.success).toBe(false);
    expect(twice.error?.issues[0]?.path).toEqual([1, 'id']);
    expect(pmChecklistSchema.safeParse([{ ...OLD_TICK, id: 'meter' }]).success).toBe(false);
  });

  it('is a field of the plan edit', () => {
    const patch = pmPlanPatchSchema.parse({
      checklist: [{ ...OLD_READING, mandatory: true, max: 0.02 }],
    });
    expect(patch.checklist?.[0]).toMatchObject({ mandatory: true, max: 0.02 });
    expect(
      pmPlanPatchSchema.safeParse({ checklist: [{ ...OLD_READING, min: 2, max: 1 }] }).success,
    ).toBe(false);
  });
});

describe('the PM report (ADR 0097)', () => {
  const OLD = { total: 3, undone: ['2'], readings: { '4.bx': 0.01 }, comments: null, doneBy: null };

  it('parses a report stored before the change', () => {
    expect(pmReportSchema.parse(OLD)).toEqual(OLD);
  });

  it('takes the follow-up request and what the server records', () => {
    expect(pmReportSchema.parse({ ...OLD, followUp: true }).followUp).toBe(true);
    const stored = {
      ...OLD,
      outOfLimit: ['4.bx'],
      followUpTicketId: '10000000-0000-4000-8000-000000000001',
      followUpRef: 'WR-12',
    };
    expect(pmReportSchema.parse(stored)).toEqual(stored);
  });
});
