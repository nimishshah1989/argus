// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FiguresReply } from '@uptimo/shared/analytics';
import '../../../i18n/index.js';
import type { Provider } from '../data.js';
import { realReply } from '../figures/real-reply.js';
import { answerKey, testT } from '../printed-page/test-support.js';
import { problemAnalysisModel } from '../problem-analysis/adapter.js';
import { cleanupFromReply, cleanupOf } from '../problem-analysis/cleanup.js';
import { dataChecklistFixture } from './fixture.js';
import type { DataChecklistModel } from './model.js';
import { screen } from './register.js';
import { DataChecklistView } from './View.js';

/** ADR 0072 decision 7: Problem Analysis's cleaning tables print on the Data checklist, built and drawn as before. */
const live = vi.hoisted(() => ({ reply: undefined as unknown }));
vi.mock('../figures/live.js', async (actual) => ({
  ...(await actual<typeof import('../figures/live.js')>()),
  liveReply: async () => live.reply,
}));

const reply = answerKey('a10-problems', 'a10-problems', 41);
const pa = problemAnalysisModel(reply, testT)!;
const cleanup = cleanupOf(pa, testT)!;
const nav = [{ id: 'today', label: 'Today', icon: 'today' as const, href: '/a', current: true }];
const render = (model: DataChecklistModel) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/analytics/today/checklist'] },
      createElement(DataChecklistView, { model, nav, title: 'Data checklist' }),
    ),
  );
const provider = screen.provider as Provider<'data-checklist'>;

beforeEach(() => {
  live.reply = realReply();
});

describe('the cleaning tables on the Data checklist (ADR 0072 decision 7)', () => {
  it('are the very tables Problem Analysis built: unplaced, unrecognised words, the keyword list', () => {
    expect(cleanup.unplaced).toBe(pa.unplaced);
    expect(cleanup.unrecognised).toBe(pa.unrecognised);
    expect(cleanup.editor).toBe(pa.editor);
    expect(cleanup.unplaced!.rows).toHaveLength(31);
    expect(cleanup.unrecognised!.rows).toHaveLength(14);
    expect(cleanup.words.editorReadOnly).toMatch(/Read-only/);
  });

  it('come from the same figures reply the live checklist reads, and are absent when a10 is not computed', async () => {
    const model = (await provider({}, { client: undefined }))!;
    expect(model.cleanup).toEqual(cleanupFromReply(live.reply as FiguresReply, testT));
    const none = realReply();
    live.reply = {
      ...none,
      figures: none.figures.map((f) =>
        f.key === 'a10-problems' ? { ...f, status: 'not_computed' } : f,
      ),
    };
    expect((await provider({}, { client: undefined }))!.cleanup).toBeUndefined();
  });

  it('draw after the records, with the same titles, rows and read-only keyword list', () => {
    const html = render({ ...dataChecklistFixture, cleanup });
    expect(html).toContain('Problem groups to tidy');
    expect(html).toContain('Entries the system could not place');
    expect(html).toContain('Words not yet recognised');
    expect(html).toContain(cleanup.words.editorReadOnly.split(';')[0]);
    expect(html.indexOf('Problem groups to tidy')).toBeGreaterThan(html.indexOf('Records to fix'));
    expect(html.indexOf('Problem groups to tidy')).toBeLessThan(html.indexOf('Already trusted'));
  });

  it('leave the approved checklist exactly as it was when there are none', () => {
    expect(render({ ...dataChecklistFixture })).toBe(render(dataChecklistFixture));
    expect(render(dataChecklistFixture)).not.toContain('Problem groups to tidy');
  });
});
