import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_MAX_BYTES,
  DASHBOARD_MAX_ITEMS,
  DASHBOARD_OWNER_ROLES,
  EMPLOYMENT_TYPES,
  FILE_KINDS,
  FILE_NAME_MAX,
  GLOSSARY_DIRECTIONS,
  MESSAGE_BODY_MAX,
  MESSAGE_KINDS,
  PM_ASSIGNMENT_ROLES,
  PM_OCCURRENCE_OPEN_STATES,
  PM_OCCURRENCE_SOURCES,
  PM_OCCURRENCE_STATES,
  POSITION_KINDS,
  ROSTER_SHIFT_CODE,
  SPARE_OVERRIDE_REASONS,
  THREAD_KINDS,
  THREAD_MEMBER_ROLES,
  dashboardItemsSchema,
  directKey,
  messagePayloadSchema,
  positionRequiredSchema,
  rosterShiftsSchema,
  snapshotPlacementSchema,
  spareAliasSchema,
} from '../packages/shared/src/work-model.js';

/**
 * The shared words of ADR 0082 and the CHECKs of migration 0017 are one list written twice. This reads the migration
 * and fails when the two differ, so a module can trust the contract without a database.
 */
const SQL = readFileSync('packages/db/migrations/0017_work_foundation.sql', 'utf8');
/** Migration 0060 (ADR 0125) widened the thread kinds and added the attachment limits. */
const SQL_0060 = readFileSync('packages/db/migrations/0060_conversation_files_direct.sql', 'utf8');

/** The body of `CREATE TABLE <table> ( ... );` */
function table(name: string): string {
  const body = new RegExp(`CREATE TABLE ${name} \\(\\n([\\s\\S]*?)\\n\\);`).exec(SQL)?.[1];
  if (!body) throw new Error(`0017 has no table ${name}`);
  return body;
}

/** The values of the `IN (...)` list that follows `anchor` in `text`. */
function listAfter(text: string, anchor: string): string[] {
  const at = text.indexOf(anchor);
  if (at === -1) throw new Error(`0017 has no "${anchor}"`);
  const list = /IN \(([^)]*)\)/.exec(text.slice(at))?.[1] ?? '';
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
}

describe('work-model contract and migration 0017', () => {
  it('lists the same words as each CHECK', () => {
    const pairs: [readonly string[], string[]][] = [
      [PM_OCCURRENCE_STATES, listAfter(table('pm_occurrence'), 'state text')],
      [PM_OCCURRENCE_SOURCES, listAfter(table('pm_occurrence'), 'source text')],
      [PM_ASSIGNMENT_ROLES, listAfter(table('pm_assignment'), 'role text')],
      [EMPLOYMENT_TYPES, listAfter(SQL, 'ADD COLUMN employment_type')],
      [POSITION_KINDS, listAfter(table('position'), 'kind text')],
      [THREAD_KINDS, listAfter(SQL_0060, 'ADD CONSTRAINT thread_kind_check')],
      [MESSAGE_KINDS, listAfter(table('message'), 'kind text')],
      [THREAD_MEMBER_ROLES, listAfter(table('thread_member'), 'role text')],
      [FILE_KINDS, listAfter(SQL, 'ADD CONSTRAINT file_kind_check')],
      [DASHBOARD_OWNER_ROLES, listAfter(table('dashboard'), 'owner_role text')],
      [GLOSSARY_DIRECTIONS, listAfter(SQL, 'ADD CONSTRAINT glossary_term_direction_check')],
    ];
    for (const [contract, check] of pairs) expect([...contract]).toEqual(check);
  });

  it('uses the same limits', () => {
    expect(SQL).toContain(`jsonb_array_length(items) <= ${DASHBOARD_MAX_ITEMS}`);
    expect(table('message')).toContain(`char_length(body) <= ${MESSAGE_BODY_MAX}`);
    expect(SQL_0060).toContain(
      `kind IN ('photo', 'document') AND octet_length(content) <= ${ATTACHMENT_MAX_BYTES}`,
    );
    expect(SQL_0060).toContain(`char_length(name) <= ${FILE_NAME_MAX}`);
    const pattern = ROSTER_SHIFT_CODE.source;
    expect(table('placement')).toContain(`shift_code ~ '${pattern}'`);
    expect(SQL).toContain(`fixed_shift ~ '${pattern}'`);
  });

  it('keeps done, missed and cancelled out of the open states', () => {
    expect(
      PM_OCCURRENCE_STATES.filter((s) => !PM_OCCURRENCE_OPEN_STATES.includes(s as never)),
    ).toEqual(['done', 'missed', 'cancelled']);
  });
});

describe('work-model shapes', () => {
  it('writes a direct key the same way whoever starts the conversation, in the form 0060 checks', () => {
    const a = '10000000-0000-0000-0000-00000000000A';
    const b = '10000000-0000-0000-0000-000000000002';
    expect(directKey(a, b)).toBe(directKey(b, a));
    expect(directKey(a, b)).toBe(`${b}:${a.toLowerCase()}`);
    const pattern = /direct_key ~ '([^']+)'/.exec(SQL_0060)?.[1];
    expect(pattern).toBeDefined();
    expect(new RegExp(pattern as string).test(directKey(a, b))).toBe(true);
  });

  it('keeps names out of a message payload', () => {
    const person = '10000000-0000-0000-0000-000000000002';
    expect(messagePayloadSchema.safeParse({ mentions: [person] }).success).toBe(true);
    expect(
      messagePayloadSchema.safeParse({ event: 'paused', eventSeq: 4, reason: 'spare' }).success,
    ).toBe(true);
    expect(messagePayloadSchema.safeParse({ mentions: ['not an id'] }).success).toBe(false);
    expect(messagePayloadSchema.safeParse({ actorName: 'x' }).success).toBe(false);
  });

  it('normalises a spare alias and refuses an empty one', () => {
    expect(spareAliasSchema.parse('  Coolent PIPE ')).toBe('coolent pipe');
    expect(spareAliasSchema.safeParse('   ').success).toBe(false);
  });

  it('takes overlapping production shifts, each with its own code', () => {
    const shifts = [
      { code: '1', name: '1st', startsAt: '07:00', endsAt: '15:30' },
      { code: '2', name: '2nd', startsAt: '15:00', endsAt: '23:30' },
      { code: '3', name: '3rd', startsAt: '23:00', endsAt: '07:30' },
    ];
    expect(rosterShiftsSchema.parse(shifts)).toEqual(shifts);
    expect(rosterShiftsSchema.safeParse([shifts[0], shifts[0]]).success).toBe(false);
    expect(rosterShiftsSchema.safeParse([{ ...shifts[0], startsAt: '7am' }]).success).toBe(false);
    expect(rosterShiftsSchema.safeParse([]).success).toBe(false);
  });

  it('counts required heads per shift code', () => {
    expect(positionRequiredSchema.parse({ '1': 1, '2': 1, '3': 0 })).toEqual({
      '1': 1,
      '2': 1,
      '3': 0,
    });
    expect(positionRequiredSchema.safeParse({ 'third shift': 1 }).success).toBe(false);
    expect(positionRequiredSchema.safeParse({ '1': -1 }).success).toBe(false);
  });

  it('holds only ids in a snapshot line', () => {
    const line = {
      positionId: '10000000-0000-0000-0000-000000000034',
      shiftCode: '1',
      personId: '10000000-0000-0000-0000-000000000002',
      hours: null,
    };
    expect(snapshotPlacementSchema.parse(line)).toEqual(line);
    expect(snapshotPlacementSchema.safeParse({ ...line, name: 'A person' }).success).toBe(false);
  });

  it('caps a dashboard at the database limit and refuses an unknown field on a card', () => {
    const card = {
      widget: 'a3.mttr',
      shape: 'number',
      scope: { cell: '4' },
      w: 1,
      h: 1,
      x: 0,
      y: 0,
    };
    expect(dashboardItemsSchema.parse([card])).toEqual([card]);
    expect(dashboardItemsSchema.safeParse(Array(DASHBOARD_MAX_ITEMS + 1).fill(card)).success).toBe(
      false,
    );
    expect(dashboardItemsSchema.safeParse([{ ...card, formula: 'sum(x)' }]).success).toBe(false);
    expect(dashboardItemsSchema.safeParse([{ ...card, w: 0 }]).success).toBe(false);
  });
});

describe('work-model contract and migration 0025', () => {
  it('lists the same override reasons as the CHECK', () => {
    const sql = readFileSync('packages/db/migrations/0025_spares_bridge.sql', 'utf8');
    const list = /override_reason IN \(([^)]*)\)/.exec(sql)?.[1] ?? '';
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...SPARE_OVERRIDE_REASONS]);
  });
});
