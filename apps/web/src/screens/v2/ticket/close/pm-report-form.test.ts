// @vitest-environment node
// ADR 0276 step b: the PM report form saves as it is filled, keeps a note per point and a comment per section, and
// shows who did the job. Made-up form, people and values.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../../i18n/index.js';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import {
  draftFromSaved,
  emptyDraft,
  pmCloseBody,
  pmDraftBody,
  setNote,
  setSectionComment,
} from '../../../../components/pmDraft.js';
import { CONFIG, DETAIL } from '../fixture.js';
import { PmClose } from './PmClose.js';
import { FinishCheck } from './pm-finish-check.js';

const FORM: PmChecklistItem[] = [
  { id: '1', kind: 'tick', point: 1, label: 'Clean the made-up slide.', section: 'Mechanical' },
  {
    id: '2.tx',
    kind: 'reading',
    point: 2,
    metric: 'tx',
    label: 'Taper X',
    unit: 'mm',
    section: 'Mechanical',
  },
  { id: '3', kind: 'tick', point: 3, label: 'Clean the panel.', section: 'Electrical' },
];
const PLAN = {
  id: '00000000-0000-4000-8000-000000000001',
  machineId: null,
  category: null,
  title: 'Made-up PM',
  intervalDays: 91,
  meterInterval: null,
  meterTolerance: null,
  lastMeterReading: null,
  lastDoneOn: null,
  checklist: FORM,
  active: true,
};
const SAVED = {
  undone: ['3'],
  readings: { '2.tx': 0.01 },
  notes: { '1': 'Slide wiper torn' },
  sectionComments: { Mechanical: 'Covers worn' },
  comments: 'Fan noisy',
  savedAt: '2026-12-22T05:30:00.000Z',
  savedByPersonId: 'p2',
};

const render = (pmDraft: unknown) =>
  renderToStaticMarkup(
    createElement(PmClose, {
      detail: { ...DETAIL, pmPlan: PLAN as never, pmDraft: pmDraft as never },
      config: CONFIG,
      personId: 'p2',
      pending: false,
      error: null,
      command: async () => true,
      onExit: () => undefined,
    }),
  );

describe('the PM report form', () => {
  it('offers a note on each point, a comment per section, the readings with units and who did it', () => {
    const html = render(null);
    expect(html).toContain('Add a note, no. 1');
    expect(html).toContain('0 of 2 ticked');
    expect(html).toContain('Tick all');
    // Nothing starts ticked: a point counts as done only when it is ticked.
    expect(html).not.toContain('checked=""');
    expect(html).toContain('Comment on Mechanical');
    expect(html).toContain('Comment on Electrical');
    expect(html).toContain('Taper X (mm)');
    expect(html).toContain('Who did it');
    expect(html).toContain('Tech A');
    expect(html).toContain('Tech B');
    expect(html).toContain('This report saves itself as you fill it.');
  });

  it('opens with what was saved on the job, and says when', () => {
    const html = render(SAVED);
    expect(html).toContain('Slide wiper torn');
    expect(html).toContain('Covers worn');
    expect(html).toContain('Fan noisy');
    expect(html).toContain('value="0.01"');
    // The plant's clock (Asia/Kolkata in the fixture): 05:30 UTC is 11:00 there.
    expect(html).toContain('Saved at 11:00');
    expect(html).toContain('1 of 2 ticked');
  });
});

describe('the report draft and its close', () => {
  it('reads a saved draft back as the form had it', () => {
    expect(draftFromSaved(SAVED as never)).toEqual({
      undone: ['3'],
      readings: { '2.tx': '0.01' },
      notes: { '1': 'Slide wiper torn' },
      sectionComments: { Mechanical: 'Covers worn' },
      comments: 'Fan noisy',
      undoneReason: '',
    });
    expect(draftFromSaved(null)).toEqual(emptyDraft());
    expect(draftFromSaved(null, PLAN as never).undone).toEqual(['1', '3']);
  });

  it('sends only the notes and comments that say something', () => {
    let draft = setNote(emptyDraft(), '1', '  Slide wiper torn ');
    draft = setNote(draft, '3', '   ');
    draft = setSectionComment(draft, 'Electrical', '');
    expect(pmDraftBody(PLAN as never, draft)).toMatchObject({
      notes: { '1': 'Slide wiper torn' },
      sectionComments: {},
    });
    const body = pmCloseBody(PLAN as never, draft, new Date()) as {
      report: { pmReport: Record<string, unknown> };
    };
    expect(body.report.pmReport.notes).toEqual({ '1': 'Slide wiper torn' });
    expect(body.report.pmReport).not.toHaveProperty('sectionComments');
  });
});

describe('the step before a report with gaps is filed', () => {
  const draft = { ...emptyDraft(), undone: ['3'] };
  const check = (reason: string, notes: Record<string, string> = {}) =>
    renderToStaticMarkup(
      createElement(FinishCheck, {
        undone: [FORM[2]!],
        emptyReadings: [FORM[1]!],
        total: 2,
        draft: { ...draft, undoneReason: reason, notes },
        onChange: () => undefined,
        pending: false,
        error: null,
        onBack: () => undefined,
        onFinish: () => undefined,
      }),
    );

  it('lists the unticked points and the empty readings, and asks why', () => {
    const html = check('');
    expect(html).toContain('1 of 2 points are not ticked');
    expect(html).toContain('3. Clean the panel.');
    expect(html).toContain('1 readings are empty');
    expect(html).toContain('Taper X (mm)');
    expect(html).toContain('Why were these points not done?');
  });

  it('files only once a reason is given', () => {
    expect(check('')).toMatch(/<button[^>]*disabled=""[^>]*>Finish PM/);
    expect(check('Spare not in stock')).not.toMatch(/<button[^>]*disabled=""[^>]*>Finish PM/);
  });

  it("takes a point's own note as its reason, so the box is then optional (coordinator review, 22 Dec)", () => {
    const html = check('', { '3': 'Panel locked by electrician' });
    expect(html).toContain('note: Panel locked by electrician');
    expect(html).toContain('Anything to add (optional)');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Finish PM/);
  });

  it('sends the reason with the close only when a point is not done', () => {
    const withGap = pmCloseBody(
      PLAN as never,
      { ...draft, undoneReason: ' Spare ' },
      new Date(),
    ) as {
      report: { pmReport: Record<string, unknown> };
    };
    expect(withGap.report.pmReport.undoneReason).toBe('Spare');
    const none = pmCloseBody(PLAN as never, { ...emptyDraft(), undoneReason: 'x' }, new Date()) as {
      report: { pmReport: Record<string, unknown> };
    };
    expect(none.report.pmReport).not.toHaveProperty('undoneReason');
  });
});
