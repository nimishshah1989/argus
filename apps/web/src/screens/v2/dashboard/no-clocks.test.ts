// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import type { Ticket } from '../../../api.js';
import type { Translate } from '../figures/read.js';
import { needsOf } from './tables.js';

const t: Translate = (key, values = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{?(\w+)\}?\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );

const NOW = '2026-11-11T09:00:00.000Z';
const ticket = (id: string, sla: unknown): Ticket =>
  ({
    id,
    ref: `TKT-${id}`,
    kind: 'stopped',
    status: 'open',
    machineId: null,
    problem: 'Spindle noise',
    reportedAt: '2026-11-10T08:00:00Z',
    waitSince: null,
    parentId: null,
    taskExpectedOn: null,
    sla,
  }) as unknown as Ticket;
const quietClock = { ack: { breached: false }, restore: { breached: false } };

describe('Open tickets past their clock, when no SLA time is set (29 Dec)', () => {
  it('says no clock can run out yet, instead of "Nothing needs you now"', () => {
    const needs = needsOf({ tickets: [ticket('1', null), ticket('2', null)], now: NOW }, [], t);
    expect(needs).toMatchObject({
      state: 'ready',
      table: null,
      empty: en['analytics.needsNow.noClocks'],
    });
  });

  it('keeps "Nothing needs you now" when clocks are set and none ran out, or nothing is open', () => {
    const set = needsOf({ tickets: [ticket('1', quietClock), ticket('2', null)], now: NOW }, [], t);
    expect(set).toMatchObject({ empty: 'Nothing needs you now.' });
    expect(needsOf({ tickets: [], now: NOW }, [], t)).toMatchObject({
      empty: 'Nothing needs you now.',
    });
  });
});
