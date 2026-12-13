// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { explorerModel } from '../mttr-mtbf/explorer.js';
import { ExplorerView } from '../mttr-mtbf/ExplorerView.js';
import { realT } from '../printed-page/test-support.js';
import type { Translate } from '../figures/read.js';
import { blocksFor } from './blocks.js';
import { fixtureCodeOf, insightsFixture, thinFixture } from './reply-fixture.js';
import { InsightsSection } from './Insights.js';

const t = realT as unknown as Translate;
const nav = [{ id: 'm', label: 'Machines', icon: 'machines' as const, href: '/a', current: true }];
const draw = (node: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, node));

describe('"What the records also show" (ADR 0077)', () => {
  it('prints each finding as a title, a sentence and its rows in a closed "Show the numbers"', () => {
    const markup = draw(
      createElement(InsightsSection, {
        blocks: blocksFor('explorer', insightsFixture, fixtureCodeOf, t),
      }),
    );
    expect(markup).toContain('What the records also show');
    expect(markup.match(/<details class="v2-show-detail">/g)).toHaveLength(6);
    expect(markup).not.toContain('<details class="v2-show-detail" open');
    expect(markup.match(/<summary>Show the numbers<\/summary>/g)).toHaveLength(6);
    expect(markup).toContain('Waiting for spares or approval: 27% of the downtime');
  });

  it('prints one grey line per insight when the records are thin, and no fold', () => {
    const markup = draw(
      createElement(InsightsSection, {
        blocks: blocksFor('manpower', thinFixture, fixtureCodeOf, t),
      }),
    );
    expect(markup.match(/class="v2-sub" role="status"/g)).toHaveLength(2);
    expect(markup).not.toContain('Show the numbers');
  });

  it('sits on the explorer after the chart and before All the numbers', () => {
    const model = explorerModel(realReply(), realT)!;
    const markup = draw(
      createElement(ExplorerView, {
        model,
        nav,
        title: 'MTTR and MTBF',
        insights: createElement(InsightsSection, {
          blocks: blocksFor('explorer', insightsFixture, fixtureCodeOf, t),
        }),
      }),
    );
    const at = (needle: string) => markup.indexOf(needle);
    expect(at('Fix first')).toBeGreaterThan(-1);
    expect(at('What the records also show')).toBeGreaterThan(at('Fix first'));
    expect(at('<summary>All the numbers')).toBeGreaterThan(at('What the records also show'));
  });
});
