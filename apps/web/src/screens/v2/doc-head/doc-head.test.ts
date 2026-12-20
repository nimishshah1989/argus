import { describe, expect, it } from 'vitest';
import { headOf, mergedForms } from './model.js';

const FALLBACK = { formNo: 'CE-MTN-F-01', title: 'List of machinery & utilities' };

describe('headOf (Bhaven review row 24)', () => {
  it("shows the plant's own number and title, else the page's", () => {
    expect(headOf(undefined, FALLBACK)).toEqual(FALLBACK);
    expect(headOf({ formNo: 'QA-1' }, FALLBACK)).toEqual({ ...FALLBACK, formNo: 'QA-1' });
    expect(headOf({ formNo: '  ', title: 'Plant list' }, FALLBACK)).toEqual({
      formNo: 'CE-MTN-F-01',
      title: 'Plant list',
    });
  });
});

describe('mergedForms', () => {
  it('changes one register and keeps every other register and field as stored', () => {
    const stored = {
      machines: { formNo: 'OLD', revision: '2', preparedBy: 'A' },
      pm: { formNo: 'CE-MTN-F-02' },
    };
    expect(mergedForms(stored, 'machines', { formNo: ' QA-1 ', title: 'Plant list' })).toEqual({
      machines: { formNo: 'QA-1', title: 'Plant list', revision: '2', preparedBy: 'A' },
      pm: { formNo: 'CE-MTN-F-02' },
    });
  });

  it('drops blank fields, and the register when nothing is left', () => {
    expect(
      mergedForms({ machines: { formNo: 'OLD' } }, 'machines', { formNo: '', title: ' ' }),
    ).toEqual({});
    expect(mergedForms(null, 'breakdowns', { formNo: 'CE-4', title: '' })).toEqual({
      breakdowns: { formNo: 'CE-4' },
    });
  });
});
