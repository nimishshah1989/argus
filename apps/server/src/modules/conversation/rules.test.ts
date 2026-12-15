import { describe, expect, it } from 'vitest';
import { EDIT_WINDOW_MS, mayEdit, mayManageMembers, mayWithdraw, preview } from './rules.js';

const ME = 'a0000000-0000-0000-0000-000000000001';
const YOU = 'a0000000-0000-0000-0000-000000000002';
const sent = new Date('2026-12-15T06:00:00Z');
const later = (ms: number) => new Date(sent.getTime() + ms);
const text = { authorPersonId: ME, kind: 'text' as const, deleted: false, createdAt: sent };

describe('edit and withdraw (ADR 0125 decision 10)', () => {
  it('lets the author edit for 15 minutes, then never', () => {
    expect(mayEdit(text, ME, later(EDIT_WINDOW_MS))).toBe(true);
    expect(mayEdit(text, ME, later(EDIT_WINDOW_MS + 1))).toBe(false);
  });
  it('never lets anyone else edit, nor edit a withdrawn or system message', () => {
    expect(mayEdit(text, YOU, sent)).toBe(false);
    expect(mayEdit({ ...text, deleted: true }, ME, sent)).toBe(false);
    expect(mayEdit({ ...text, kind: 'system' }, ME, sent)).toBe(false);
  });
  it('lets an admin withdraw at any time, the author only inside the window', () => {
    const day = later(86_400_000);
    expect(mayWithdraw(text, { personId: YOU, isAdmin: true, now: day })).toBe(true);
    expect(mayWithdraw(text, { personId: ME, isAdmin: false, now: day })).toBe(false);
    expect(mayWithdraw(text, { personId: ME, isAdmin: false, now: sent })).toBe(true);
    expect(mayWithdraw(text, { personId: YOU, isAdmin: false, now: sent })).toBe(false);
    expect(
      mayWithdraw({ ...text, kind: 'system' }, { personId: YOU, isAdmin: true, now: sent }),
    ).toBe(false);
  });
});

describe('room members', () => {
  const member = { role: 'member' as const, lastReadSeq: 0, muted: false, joinedAt: sent };
  it('are changed by a plant admin or a room admin only', () => {
    expect(mayManageMembers(member, false)).toBe(false);
    expect(mayManageMembers({ ...member, role: 'admin' }, false)).toBe(true);
    expect(mayManageMembers(null, true)).toBe(true);
  });
});

describe('the chat list line', () => {
  it('is one line of at most 80 characters, and nothing for a withdrawn message', () => {
    expect(preview('a\n  b', false)).toBe('a b');
    expect(preview('x'.repeat(200), false)).toHaveLength(80);
    expect(preview('gone', true)).toBeNull();
  });
});
