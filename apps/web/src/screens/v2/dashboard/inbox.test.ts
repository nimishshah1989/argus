// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { ActionCenterBoardReply, BoardNudgeReply } from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { inboxItemSchema, type InboxItem } from '@uptimo/shared/issues-first';
import { ENGINE_DATA } from '../../../../../../packages/domain/test/answer-key/fixture.js';
import '../../../i18n/index.js';
import type { FocusAction } from '../../analytics/team-focus-actions.js';
import { printed, realReply, UUID } from '../figures/real-reply.js';
import type { Translate } from '../figures/read.js';
import { dashboardModel } from './adapter.js';
import { byInbox, focusItems, inboxOf, nudgeItems, rowOf, statusCounts } from './inbox.js';
import type { PlantMachine } from './model.js';
import { Inbox } from './InboxCard.js';
import { DashboardView } from './View.js';

const t: Translate = (key, values = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{?(\w+)\}?\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );

const MACHINE_ID = '00000000-0000-4000-8000-000000000001';
const machines: PlantMachine[] = [{ id: MACHINE_ID, code: 'VC-67', category: 'CNC', cell: 'C1' }];

const nudge = (over: Partial<BoardNudgeReply>): BoardNudgeReply => ({
  key: `freq|${MACHINE_ID}`,
  rule: 'freq',
  sev: 'high',
  title: `${MACHINE_ID} broke down 12 times in 30 days`,
  machines: [MACHINE_ID],
  entries: 12,
  status: 'open',
  reopened: false,
  ev: '2026-11-10',
  excluded: false,
  ack: null,
  ...over,
});
const board = (nudges: BoardNudgeReply[]) => ({ nudges }) as unknown as ActionCenterBoardReply;

const action = (over: Partial<FocusAction>): FocusAction => ({
  key: 'fc|VC-67|2026-12',
  lane: 'B',
  machine: 'VC-67',
  title: 'Stop axis motor failures',
  stake: 48.1,
  status: 'open',
  owner: '',
  note: '',
  ...over,
});

const item = (over: Partial<InboxItem>): InboxItem => ({
  id: 'x',
  kind: 'nudge',
  tone: 'risk',
  entities: [],
  title: 'A thing',
  why: '',
  size: { hoursMonth: null, rupeesYear: null },
  action: { label: 'Open', to: '/analytics/today' },
  owner: null,
  status: 'open',
  source: 'test',
  ...over,
});

describe('nudges as inbox items', () => {
  it('maps each nudge but good news, with codes for ids, its status and no invented size', () => {
    const items = nudgeItems(
      board([
        nudge({}),
        nudge({ key: 'good|x', sev: 'info' }),
        nudge({
          key: `rise|${MACHINE_ID}`,
          sev: 'med',
          status: 'ack',
          ack: { status: 'ack', owner: 'Meera K', due: '', note: '', at: '2026-11-10T09:00:00Z' },
        }),
      ]),
      machines,
      t,
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: 'nudge:freq~VC-67',
      kind: 'nudge',
      tone: 'loss',
      entities: [{ kind: 'machine', id: 'VC-67' }],
      title: 'VC-67 broke down 12 times in 30 days',
      size: { hoursMonth: null, rupeesYear: null },
      action: { to: '/analytics/today/action-center?drawer=decision:freq~VC-67' },
      owner: null,
      status: 'open',
    });
    expect(items[1]).toMatchObject({ tone: 'risk', owner: 'Meera K', status: 'acknowledged' });
    expect(printed(items).some((text) => UUID.test(text))).toBe(false);
    for (const one of items) expect(inboxItemSchema.safeParse(one).success).toBe(true);
  });

  it('is no items when the board could not be read, or carries no nudge list', () => {
    expect(nudgeItems(null, machines, t)).toEqual([]);
    expect(nudgeItems({} as ActionCenterBoardReply, machines, t)).toEqual([]);
  });
});

describe('Team Focus actions as inbox items', () => {
  it('names an open unowned action, an owned one a decision, and lane E a record to fix', () => {
    const [unowned, owned, gap, done] = focusItems(
      [
        action({}),
        action({ key: 'b', lane: 'C', owner: 'Arjun V', status: 'prog' }),
        action({ key: 'e', lane: 'E', machine: null, stake: 0 }),
        action({ key: 'd', status: 'done' }),
      ],
      t,
    );
    expect(unowned).toMatchObject({
      kind: 'unowned-action',
      tone: 'loss',
      size: { hoursMonth: 48.1, rupeesYear: null },
      owner: null,
      status: 'open',
      action: {
        label: 'Open Team Focus',
        to: '/analytics/today?screen=team-focus&drawer=decision:fc%7CVC-67%7C2026-12',
      },
    });
    expect(owned).toMatchObject({
      kind: 'decision',
      tone: 'decide',
      owner: 'Arjun V',
      status: 'acknowledged',
    });
    expect(gap).toMatchObject({ kind: 'data-gap', entities: [] });
    expect(done!.status).toBe('resolved');
    for (const one of [unowned, owned, gap, done])
      expect(inboxItemSchema.safeParse(one).success).toBe(true);
  });
});

describe('the one list', () => {
  it('ranks by stake, unknown sizes after known ones, records to fix last', () => {
    const list = inboxOf([
      item({ id: 'gap', kind: 'data-gap', size: { hoursMonth: 99, rupeesYear: 9e6 } }),
      item({ id: 'nudge' }),
      item({ id: 'small', size: { hoursMonth: 2, rupeesYear: null } }),
      item({ id: 'big', size: { hoursMonth: 1, rupeesYear: 400000 } }),
    ]);
    expect(list.map((x) => x.id)).toEqual(['big', 'small', 'nudge', 'gap']);
    expect(byInbox(list[0]!, list[3]!)).toBeLessThan(0);
  });

  it('takes extra items through the seam, in the same order, the page’s own item winning a shared id', () => {
    const own = [item({ id: 'a', title: 'Own', size: { hoursMonth: 3, rupeesYear: null } })];
    const extra = [
      item({ id: 'a', title: 'Server' }),
      item({ id: 'b', kind: 'bounce-back', size: { hoursMonth: 1, rupeesYear: 250000 } }),
    ];
    const list = inboxOf(own, extra);
    expect(list.map((x) => [x.id, x.title])).toEqual([
      ['b', 'A thing'],
      ['a', 'Own'],
    ]);
  });

  it('counts each status for the filter', () => {
    expect(
      statusCounts([item({}), item({ status: 'snoozed' }), item({ status: 'snoozed' })]),
    ).toEqual({ open: 1, acknowledged: 0, snoozed: 2, resolved: 0 });
  });
});

describe('an item as a decision row', () => {
  it('prints the kind, the size as given and the one action; nothing for an unknown size', () => {
    const sized = rowOf(
      item({
        kind: 'unowned-action',
        tone: 'loss',
        entities: [{ kind: 'machine', id: 'VC-67' }],
        size: { hoursMonth: 48.1, rupeesYear: 1038000 },
        status: 'acknowledged',
      }),
      t,
    );
    expect(sized).toMatchObject({
      kind: 'fix',
      kindLabel: 'No owner',
      codes: [{ kind: 'machine', id: 'VC-67', label: 'VC-67' }],
      hours: '48.1 h a month',
      keys: [{ text: 'Acknowledged' }],
      action: 'Open',
      owner: [{ text: 'Nobody owns it yet' }],
    });
    expect(sized.money).toContain('₹');
    const bare = rowOf(item({}), t);
    expect([bare.hours, bare.money]).toEqual(['', '']);
    expect(bare.keys).toEqual([]);
  });
});

describe('Today with the inbox', () => {
  const real = realReply();
  const plant: PlantMachine[] = ENGINE_DATA.machines.map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));
  const model = dashboardModel(
    {
      reply: real,
      open: { tickets: [], now: '2026-11-11T09:00:00.000Z' },
      board: null,
      machines: plant,
    },
    t,
  );
  const nav = [{ id: 'today', label: 'Today', icon: 'today' as const, href: '/a', current: true }];
  const today = () =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/analytics/today'] },
        createElement(DashboardView, { model, nav, title: 'Dashboard' }),
      ),
    );
  /** The inbox where Bhaven's review row 13 moved it: under the Action Center's tables, with its own heading. */
  const render = (extra?: InboxItem[]) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/analytics/today/action-center'] },
        createElement(Inbox, {
          items: model.inbox,
          title: 'What needs you now',
          ...(extra ? { extra } : {}),
        }),
      ),
    );

  it('builds the inbox from the Team Focus figure, every item valid, in Today’s order', () => {
    expect(model.inbox.length).toBeGreaterThan(0);
    expect(model.inbox.every((x) => inboxItemSchema.safeParse(x).success)).toBe(true);
    expect([...model.inbox].sort(byInbox)).toEqual(model.inbox);
  });

  it('leaves Today without the inbox, and with no fold of the figures that answer another question (review row 13, ADR 0078)', () => {
    const out = today();
    expect(out).not.toContain('What needs you now');
    expect(out).not.toContain('<summary>All the numbers</summary>');
    // Where the time goes is on the Breakdown explorer; Machine data and Machines by downtime on the Machines register.
    for (const heading of ['Where the time goes', 'Machine data', 'Machines by downtime'])
      expect(out, heading).not.toContain(heading);
    // The inbox keeps every status in the Action Center, under its own heading, with no tickets past their clock.
    const inbox = render();
    expect(inbox).toContain('What needs you now');
    expect(inbox).not.toContain('Open tickets past their clock');
  });

  it('shows the open items first and the server’s extra items through the seam', () => {
    const out = render([item({ id: 'srv', title: 'From the server', kind: 'bounce-back' })]);
    expect(out).toContain('From the server');
    expect(out).toContain('Came back');
    expect(out).toMatch(/aria-pressed="true"[^>]*>Open \(\d+\)/);
  });
});
