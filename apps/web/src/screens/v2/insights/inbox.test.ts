// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { InboxItem as ServerItem } from '@uptimo/domain/insights';
import { inboxItemSchema } from '@uptimo/shared/issues-first';
import { insightsFrom } from '../../../analytics-insights.js';
import { inboxOf } from '../dashboard/inbox.js';
import { insightsFixture } from './reply-fixture.js';
import { insightInbox } from './inbox.js';

const UUID = '00000000-0000-4000-8000-000000000001';
const item = (over: Partial<ServerItem>): ServerItem => ({ ...insightsFixture.inbox[0]!, ...over });

describe("the server's insight items on Today's inbox", () => {
  it('turns each into a valid Today item that names the machine by its code', () => {
    const [one] = insightInbox(insightsFixture.inbox);
    expect(inboxItemSchema.parse(one)).toEqual({
      id: 'insight:bounce-back:r2',
      kind: 'bounce-back',
      tone: 'loss',
      entities: [{ kind: 'machine', id: 'TC-12' }],
      title: 'Broke again 4 days after its Coolant leak fix',
      why: 'Fixed on 28-11-2026, down again on 02-12-2026 for the same fault.',
      size: { hoursMonth: 3.5, rupeesYear: null },
      action: { label: 'Open the machine', to: '/analytics/machines/TC-12' },
      owner: null,
      status: 'open',
      source: 'insights.first-fix',
    });
    expect(JSON.stringify(one)).not.toContain(UUID);
  });

  it('sends a link to a machine it does not name to the register, never to an id', () => {
    const [one] = insightInbox([
      item({ entities: [], action: { label: 'Open', destination: `/analytics/machines/${UUID}` } }),
    ]);
    expect(one?.action.to).toBe('/analytics/machines?screen=registers');
  });

  it('keeps tickets and people, and clips long words to the contract', () => {
    const [one] = insightInbox([
      item({
        kind: 'single-technician',
        entities: [
          { kind: 'person', id: 'p1', label: 'Person 11' },
          { kind: 'ticket', id: 't-9', label: 'BD-9' },
        ],
        title: 'x'.repeat(200),
        why: 'y'.repeat(300),
        action: { label: 'See the tickets', destination: '/desk/t-9' },
      }),
    ]);
    expect(inboxItemSchema.safeParse(one).success).toBe(true);
    expect(one?.entities).toEqual([
      { kind: 'person', id: 'person-11' },
      { kind: 'ticket', id: 't-9' },
    ]);
    expect(one?.title).toHaveLength(120);
    expect(one?.action.to).toBe('/desk/t-9');
  });

  it("joins the page's own items through the seam, ranked by stake", () => {
    const extra = insightInbox([
      item({ id: 'small', size: { hoursMonth: 1, rupeesYear: null } }),
      item({ id: 'big', size: { hoursMonth: 9, rupeesYear: null } }),
    ]);
    expect(inboxOf([], extra).map((i) => i.id)).toEqual(['insight:big', 'insight:small']);
  });
});

describe('the insights read follows the page’s years', () => {
  it('reads from the first day of the first year asked, and every row otherwise', () => {
    expect(insightsFrom('2024')).toBe('2024-01-01');
    expect(insightsFrom('2023-2025')).toBe('2023-01-01');
    expect(insightsFrom('all')).toBeNull();
    expect(insightsFrom(null)).toBeNull();
    expect(insightsFrom('nonsense')).toBeNull();
  });
});
