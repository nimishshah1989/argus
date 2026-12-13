// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { en } from '@uptimo/shared/i18n';
import '../../../i18n/index.js';
import type { Ticket } from '../../../api.js';
import type { Translate } from '../figures/read.js';
import type { PlantMachine } from './model.js';
import { downOf, teamLoadOf } from './side-cards.js';

const t: Translate = (key, values = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{?(\w+)\}?\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );

const NOW = '2026-11-11T09:00:00.000Z';
const machines: PlantMachine[] = Array.from({ length: 7 }, (_, i) => ({
  id: `m${i}`,
  code: `TC-${i}`,
  category: 'CNC',
  cell: `Cell ${i}`,
}));
const ticket = (n: number, over: Partial<Ticket> = {}): Ticket =>
  ({
    id: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    ref: `BD-${n}`,
    kind: 'stopped',
    status: 'open',
    machineId: `m${n}`,
    reportedAt: '2026-11-11T08:00:00.000Z',
    machineStoppedAt: null,
    machineRunningAt: null,
    location: null,
    figures: null,
    ...over,
  }) as unknown as Ticket;

describe('Down right now (wireframe S01)', () => {
  it('lists machines stopped on an open breakdown, longest down first, with cell, hours and the ticket', () => {
    const down = downOf(
      {
        tickets: [
          ticket(1),
          ticket(2, { reportedAt: '2026-11-10T09:00:00.000Z' }),
          ticket(3, { machineRunningAt: '2026-11-11T08:30:00.000Z' }),
          ticket(4, { kind: 'support' } as Partial<Ticket>),
        ],
        now: NOW,
      },
      machines,
      t,
    )!;
    expect(down.count).toBe(2);
    expect(down.sub).toBe('2 machines stopped on an open breakdown');
    expect(down.rows.map((r) => [r.machine[0]?.text, r.cell, r.hours, r.open])).toEqual([
      ['TC-2', 'Cell 2', '24.0 h', 'Open BD-2'],
      ['TC-1', 'Cell 1', '1.0 h', 'Open BD-1'],
    ]);
    expect(down.rows[0]!.href).toBe(`/desk/${ticket(2).id}`);
    expect(down.more).toBeNull();
  });

  it('shows five, then how many more; says so when none is down; and stays off when tickets were not read', () => {
    const six = downOf(
      { tickets: [1, 2, 3, 4, 5, 6].map((n) => ticket(n)), now: NOW },
      machines,
      t,
    )!;
    expect(six.rows).toHaveLength(5);
    expect(six.more).toBe('and 1 more on the desk');
    expect(downOf({ tickets: [], now: NOW }, machines, t)!.sub).toBe(
      'No machine is stopped on an open breakdown.',
    );
    expect(downOf(null, machines, t)).toBeNull();
  });
});

const focus = (extra: unknown[]): FiguresReply =>
  ({
    asOf: '2026-11-11',
    figures: [{ key: 'team-focus', status: 'ready', value: { period: '2026-11', extra } }],
  }) as unknown as FiguresReply;
const action = (key: string, stake: number) => ({ key, lane: 'B', title: key, stake });

describe('Team load (ADR 0072 decision 3)', () => {
  it('says who carries the open actions, from the saved notes, and how many have no owner', () => {
    const reply = focus([action('a', 10), action('b', 5), action('c', 2), action('d', 1)]);
    const load = teamLoadOf(
      reply,
      {
        a: { status: 'open', owner: 'Arjun V', note: '' },
        b: { status: 'prog', owner: 'Arjun V', note: '' },
        c: { status: 'done', owner: 'Meera K', note: '' },
      } as never,
      t,
    )!;
    expect(load.people.map((p) => [p.chip.label, p.text])).toEqual([
      ['Arjun V', '2 open actions · 15.0 h'],
    ]);
    expect(load.unowned).toBe('1 open action has no owner.');
    expect(load.takeaway).toBeNull();
    expect(load.link.href).toBe('/analytics/today?screen=team-focus');
  });

  it('is left out when the Team Focus figure is not computed', () => {
    expect(
      teamLoadOf({ asOf: '2026-11-11', figures: [] } as unknown as FiguresReply, null, t),
    ).toBeNull();
  });
});
