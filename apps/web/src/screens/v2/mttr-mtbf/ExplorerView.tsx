import type { ReactNode } from 'react';
import { PageActions } from '../../../ui/v2/button.js';
import { useTranslation } from 'react-i18next';
import { fill } from '../../../i18n/fill.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { FixFirst } from '../../../ui/v2/fix-first.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { AllNumbers } from './AllNumbers.js';
import { ExploreChart } from './ExploreChart.js';
import { ExplorerBubble } from './ExplorerBubble.js';
import { OldPage } from './OldPage.js';
import type { ExplorerModel } from './explorer.js';
import { PRESETS, type Preset } from './model.js';

/** The part of "All the numbers" each route's own old page is: a route whose page the engine has not computed says so. */
const OWN_PAGE = {
  'mttr-mtbf': 'mttr',
  'bd-pm': 'bd',
  'category-cell': 'cc',
  'shift-kpis': 'shift',
} as const satisfies Record<Preset, keyof ExplorerModel['numbers']>;

const NOT_COMPUTED = { state: 'notComputed', retry: () => {} } as const;

/**
 * The Breakdown explorer (ADR 0072, wireframe S09), in its four layers: the verdict; Fix first; one chart with
 * switches; All the numbers, closed. `preset` is the merged screen whose route drew it (S07 BD % by cell, S08 BD hours
 * by category, S20 BD hours by shift); the URL's switches win over it.
 *
 * `insights` is the place for engine insight blocks that are not a table (PR 892: failure modes, PM effect, handover;
 * response hours by shift joins the chart as a measure instead). They sit after the chart and before All the numbers.
 */
export function ExplorerView({
  model,
  nav,
  title,
  preset = 'mttr-mtbf',
  insights,
}: {
  model: ExplorerModel;
  nav: NavItem[];
  title: string;
  preset?: Preset;
  insights?: ReactNode;
}) {
  const { t } = useTranslation();
  // The explorer is drawn from the four pages together; with this route's own page missing it would be a different
  // screen under the old title, so the route says "not computed" as it did before the fold.
  if (!model.numbers[OWN_PAGE[preset]])
    return (
      <EntityShell nav={nav} title={title}>
        <ScreenStates loaded={NOT_COMPUTED}>{() => null}</ScreenStates>
      </EntityShell>
    );
  return (
    <EntityShell nav={nav} title={title}>
      {model.drill ? (
        <PageActions>
          <DrillAction drill={model.drill} bare />
        </PageActions>
      ) : null}
      {/* Opening the explorer (its MTTR and MTBF landing) shows the register's bubble chart first (row 85). */}
      {preset === 'mttr-mtbf' ? <ExplorerBubble /> : null}
      <OldPage numbers={model.numbers} preset={preset} />
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      <FixFirst
        title={t('v2r.ex.fix.title')}
        sub={fill(t('v2r.ex.fix.head'), { n: model.fixFirst.length })}
        cards={model.fixFirst}
        allNormal={t('v2r.ex.fix.normal')}
      />
      <ExploreChart explore={model.explore} lit={model.lit} preset={PRESETS[preset]} />
      {insights}
      <AllNumbers numbers={model.numbers} {...(model.time ? { time: model.time } : {})} />
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
