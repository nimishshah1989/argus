// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RaiseTicketBody } from '../../api.js';
import { realT } from '../../screens/v2/printed-page/test-support.js';
import { reportModel } from '../../screens/v2/floor/adapter.js';
import { FLOOR_OPERATOR, reportInput } from '../../screens/v2/floor/fixture.js';
import { clock } from './use-floor.js';
import {
  KEPT_FOR_MS,
  forgetKeptReport,
  keepReport,
  keptReportFor,
  keyFor,
  refusalEndsKeeping,
} from './kept-report.js';

/** Bug sweep 22 Dec: a floor report sent as the sign-in ended was lost; it comes back for the same person only. */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
});
afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

const asha = { loginId: 'floor-login', actingPersonId: 'p-asha', name: 'Asha' };
const body: RaiseTicketBody = {
  kind: 'stopped',
  machineId: 'm4',
  problem: 'Chuck not clamping',
  startNow: false,
};
const at = 1_000_000;

describe('a report cut off by the end of sign-in', () => {
  it('comes back for the same login and person while fresh', () => {
    keepReport({ who: asha, body, key: 'k1', at });
    expect(keptReportFor(asha, at + 60_000)).toMatchObject({ body, key: 'k1' });
  });

  it('never comes back for another person on the same shared phone, or for nobody chosen yet', () => {
    keepReport({ who: asha, body, key: 'k1', at });
    expect(keptReportFor({ ...asha, actingPersonId: 'p-ravi', name: 'Ravi' }, at)).toBeNull();
    expect(keptReportFor({ ...asha, actingPersonId: '' }, at)).toBeNull();
    expect(keptReportFor({ ...asha, loginId: 'other-login' }, at)).toBeNull();
    expect(keptReportFor(null, at)).toBeNull();
  });

  it('is dropped once stale, once sent, or when the store holds junk', () => {
    keepReport({ who: asha, body, key: 'k1', at });
    expect(keptReportFor(asha, at + KEPT_FOR_MS)).toBeNull();
    forgetKeptReport();
    expect(keptReportFor(asha, at)).toBeNull();
    store.set('uptimo_kept_report', '{not json');
    expect(keptReportFor(asha, at)).toBeNull();
  });

  it('is sent again under its first key, so a send that did land cannot make a second ticket', () => {
    keepReport({ who: asha, body, key: 'k1', at });
    const kept = keptReportFor(asha, at);
    expect(keyFor(kept, { ...body }, () => 'new')).toBe('k1');
    expect(keyFor(kept, { ...body, problem: 'Chuck slipping' }, () => 'new')).toBe('new');
    expect(keyFor(null, body, () => 'new')).toBe('new');
  });

  it('is kept through a 401 or a lost connection, and ends on any other answer', () => {
    expect(refusalEndsKeeping({ status: 401 })).toBe(false);
    expect(refusalEndsKeeping(new Error('Failed to fetch'))).toBe(false);
    expect(refusalEndsKeeping({ status: 409 })).toBe(true);
    expect(refusalEndsKeeping({ status: 422 })).toBe(true);
  });

  it('opens on Step 3 with a "not sent yet" note, and never on its own', () => {
    const t = realT;
    const machine = FLOOR_OPERATOR.config.machines.find((m) => m.id === 'm4')!;
    const keptAt = '2026-12-22T09:05:00.000Z';
    const input = reportInput({ machine, problem: body.problem, keptAt });
    const model = reportModel(FLOOR_OPERATOR, input, t);
    expect(model.start).toBe(2);
    expect(model.sent).toBeNull();
    expect(model.problem.problem).toBe('Chuck not clamping');
    expect(model.problem.kept?.title).toBe('Not sent yet');
    // The time it was typed shows, so an old stoppage is never sent as a new one.
    expect(model.problem.kept?.text).toContain(`Typed at ${clock(keptAt)}`);
    expect(reportModel(FLOOR_OPERATOR, reportInput({ machine }), t).problem.kept).toBeNull();
  });
});
