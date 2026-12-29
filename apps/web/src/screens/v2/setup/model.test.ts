import { describe, expect, it } from 'vitest';
import { SETUP_STEPS, type SetupPreview, type SetupRow } from '@uptimo/shared/setup';
import { loadable, previewRows, setupLead, stepCards } from './model.js';

const row = (n: number, state: SetupRow['state']): SetupRow => ({
  row: n,
  state,
  label: `M-${n}`,
  problem: state === 'error' ? 'Not set up yet' : null,
  cells: {},
  changed: [],
  page: null,
});

const preview = (rows: SetupRow[]): SetupPreview => ({
  batchId: '10000000-0000-4000-8000-000000000001',
  step: 'machines',
  fileName: 'machines.xlsx',
  headers: ['Machine code'],
  counts: {
    new: rows.filter((r) => r.state === 'new').length,
    change: rows.filter((r) => r.state === 'change').length,
    same: rows.filter((r) => r.state === 'same').length,
    error: rows.filter((r) => r.state === 'error').length,
  },
  rows,
});

describe('the setup checklist', () => {
  it('lists every step in its fixed order, numbered, even before the server has answered', () => {
    const cards = stepCards(undefined);
    expect(cards.map((c) => c.step)).toEqual([...SETUP_STEPS]);
    expect(cards.map((c) => c.n)).toEqual(SETUP_STEPS.map((_, i) => i + 1));
    expect(cards.find((c) => c.step === 'company')).toMatchObject({ template: false, count: null });
    expect(cards.find((c) => c.step === 'machines')).toMatchObject({
      template: true,
      href: '/settings/machines',
    });
  });

  it('counts only the lists a file can fill, and names the first empty one as next', () => {
    const steps = SETUP_STEPS.map((step) => ({
      step,
      count: step === 'segments' || step === 'groups' ? 3 : step === 'company' ? null : 0,
      lastLoadedAt: null,
    }));
    expect(setupLead(stepCards({ steps }))).toEqual({ done: 2, total: 14, next: 'machines' });
    const full = steps.map((s) => ({ ...s, count: s.count === null ? null : 1 }));
    expect(setupLead(stepCards({ steps: full }))).toEqual({ done: 14, total: 14, next: null });
  });
});

describe('a checked file', () => {
  it('shows the rows that cannot load first, each kind in the file’s own order', () => {
    const rows = [
      row(2, 'new'),
      row(3, 'error'),
      row(4, 'same'),
      row(5, 'error'),
      row(6, 'change'),
    ];
    expect(previewRows(preview(rows)).map((r) => r.row)).toEqual([3, 5, 2, 4, 6]);
  });

  it('loads only new and changed rows', () => {
    expect(
      loadable(preview([row(2, 'new'), row(3, 'change'), row(4, 'same'), row(5, 'error')])),
    ).toBe(2);
    expect(loadable(preview([row(2, 'same'), row(3, 'error')]))).toBe(0);
  });
});
