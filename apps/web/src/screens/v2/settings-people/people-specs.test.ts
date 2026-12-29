import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loginsSpec, peopleSpec } from './people-specs.js';

/**
 * D05: a settings screen is config against the shared reply schema, and a test fails when a schema key
 * is neither a form field nor listed as hidden. `id` and `active` are the row's identity and switch,
 * which the pattern itself reads, so every other key must be accounted for.
 */
const STRUCTURAL = new Set(['id', 'active']);

describe('every people and logins spec accounts for its reply keys (D05)', () => {
  const specs = [
    ['people', peopleSpec],
    ['logins', loginsSpec],
  ] as const;

  for (const [page, spec] of specs) {
    it(`${page}: every reply key is a field or declared hidden with a reason`, () => {
      if (!spec.schema) throw new Error(`${page} has no reply schema to check`);
      const fields = new Set<string>(spec.fields.map((field) => field.name));
      const hidden = spec.hidden ?? {};
      const readOnly = spec.readOnly ?? {};
      const keys = Object.keys(spec.schema.shape);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        if (STRUCTURAL.has(key)) continue;
        expect(
          fields.has(key) || key in hidden || key in readOnly,
          `${page}.${key} is neither field, hidden nor readOnly`,
        ).toBe(true);
        if (key in hidden) expect(hidden[key]!.trim(), `${page}.${key} has no reason`).not.toBe('');
        if (key in readOnly)
          expect(readOnly[key]!.trim(), `${page}.${key} has no reason`).not.toBe('');
      }
    });
  }
});

const words = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key}:${String(Object.values(values)[0])}` : key) as never;
const asha = {
  id: 'p1',
  name: 'Asha',
  shortName: null,
  phone: null,
  team: 'maintenance' as const,
  title: 'Technician',
  cell: '4',
  defaultShift: 'A',
  active: true,
  pending: false,
  lastSignInAt: '2026-11-17T04:05:00.000Z',
};
const omi = {
  ...asha,
  id: 'p2',
  name: 'Omi',
  team: 'production' as const,
  title: null,
  cell: null,
  defaultShift: null,
};
const ctxWith = (logins: unknown[]) => ({
  t: words,
  lookups: { logins, shifts: [{ id: 's1', code: 'A', name: 'Shift A' }] },
});
const column = (key: string) => peopleSpec.columns!.find((c) => c.labelKey === key)!;
const html = (node: unknown) => renderToStaticMarkup(createElement(Fragment, null, node as never));

describe('the people list fits a laptop and says each thing once (29 Dec)', () => {
  // 29 Dec, second pass: the shift sits under the team, the mostly-empty Phone column is gone (the phone sits under the
  // name), and each of the four parts has its own column saying Full, Some or a dash.
  it('has the name, team, level and one column per part of the app (ticks and buttons apart)', () => {
    expect(peopleSpec.columns!.map((c) => c.labelKey)).toEqual([
      'people.teamCell',
      'people.level',
      'people.area.floor',
      'people.area.desk',
      'people.area.analytics',
      'people.area.settings',
    ]);
  });

  it('opens sorted by team, with a band per team', () => {
    expect(column('people.teamCell').initialSort).toBe('asc');
    expect(column('people.teamCell').group!(asha, ctxWith([]))).toBe('maintenance');
    expect(column('people.teamCell').group!({ ...asha, active: false }, ctxWith([]))).toBe('off');
  });

  it('puts a phone under the name when there is one, and says plainly when a name matches a removed person', () => {
    const look = peopleSpec.look!({ ...asha, phone: '+919876543210', pending: true }, ctxWith([]));
    expect(look.sub).toBe('Technician · +919876543210');
    expect(html(look.tag)).toContain('people.pending');
  });

  it("keeps only the job title under the name, never the row's own columns again", () => {
    const look = peopleSpec.look!(asha, ctxWith([]));
    expect(look.title).toBe('Asha');
    expect(look.sub).toBe('Technician');
    expect(look.subRepeats).toBeUndefined();
  });

  it('reads team and cell together, and leaves a missing cell out instead of writing "No cell"', () => {
    const ctx = ctxWith([]);
    expect(column('people.teamCell').sortKey!(asha, ctx)).toBe(
      'people.team.maintenance · people.cellN:4',
    );
    expect(column('people.teamCell').sortKey!(omi, ctx)).toBe('people.team.production');
    const row = peopleSpec.columns!.map((c) => html(c.cell(omi, ctx))).join(' | ');
    expect(row).not.toContain('people.cell.none');
    expect(row).not.toContain('people.shift.none');
    expect(row).not.toContain('people.phone.none');
  });

  it('shows the cell and the shift by its code under the team', () => {
    const cell = html(column('people.teamCell').cell(asha, ctxWith([])));
    expect(cell).toContain('people.cellN:4');
    expect(cell).toContain('people.shiftCode:A');
  });

  it("opens the person from the row's own button: Open with a login, Give login without", () => {
    const ctx = ctxWith([{ id: 'l1', personId: 'p1', role: 'technician', shared: false }]);
    expect(peopleSpec.open!.labelKey(asha, ctx)).toBe('people.open');
    expect(peopleSpec.open!.labelKey(omi, ctx)).toBe('people.giveLogin');
    expect(peopleSpec.open!.href(asha)).toBe('?person=p1');
    // 29 Dec: one button per row; the person's page edits the details.
    expect(peopleSpec.open!.only).toBe(true);
  });

  it('filters by team with a dropdown, not a chip per team', () => {
    expect(peopleSpec.filter).toBeUndefined();
    const team = peopleSpec.selects!(ctxWith([]) as never)[0]!;
    expect(team.key).toBe('team');
    expect(team.value(asha, ctxWith([]) as never)).toBe('people.team.maintenance');
  });
});

describe('the logins list keeps the last sign-in (ticket 21)', () => {
  it("shows a last sign-in on the plant's day, not the browser's", () => {
    const ctx = {
      t: ((key: string) => key) as never,
      lookups: { people: [], shifts: [] },
      timeZone: 'Asia/Kolkata',
    };
    const login = {
      id: 'l3',
      username: 'late',
      role: 'technician',
      accessRoleId: null,
      shared: false,
      personId: null,
      cell: null,
      active: true,
      lastSignInAt: '2026-11-16T19:00:00.000Z',
    };
    const cell = loginsSpec.columns!.find((c) => c.labelKey === 'people.lastSignIn')!;
    expect(String(cell.cell(login as never, ctx))).toContain('17 Nov');
  });
});

describe('the logins form asks for what a login holds (ticket 21)', () => {
  it('asks for a temporary password only when adding, and keeps username and person fixed', () => {
    const password = loginsSpec.fields.find((field) => field.name === 'temporaryPassword');
    expect(password?.requiredOnAdd).toBe(true);
    expect(loginsSpec.fields.find((field) => field.name === 'username')?.addOnly).toBe(true);
    expect(loginsSpec.fields.find((field) => field.name === 'shared')?.kind).toBe('choice');
    expect(loginsSpec.fields.find((field) => field.name === 'role')?.kind).toBe('choice');
  });
});
