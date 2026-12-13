import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { fill } from '../../../i18n/fill.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { HeatMatrix } from '../../../ui/v2/domain/heat-matrix.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { rankSpec, heatOf, TOP } from './chart-data.js';
import {
  choose,
  fromSearch,
  GROUPS,
  MEASURES,
  searchFor,
  settle,
  VIEWS,
  type Explore,
  type ExploreState,
} from './model.js';

/** The three switches, each a row of choices with the chosen one pressed. */
function Switches({
  state,
  press,
}: {
  state: ExploreState;
  press: (change: Partial<ExploreState>) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="v2-row v2-gap-8">
      <Segmented
        label={t('v2r.ex.show')}
        options={MEASURES.map((key) => ({ key, label: t(`v2r.ex.measure.${key}`) }))}
        value={state.measure}
        onChange={(key) => press({ measure: key })}
      />
      <span className="v2-sub">{t('v2r.ex.by')}</span>
      <Segmented
        label={t('v2r.ex.by')}
        options={GROUPS.map((key) => ({ key, label: t(`v2r.ex.group.${key}`) }))}
        value={state.group}
        onChange={(key) => press({ group: key })}
      />
      <Segmented
        label={t('v2r.ex.viewLabel')}
        options={VIEWS.map((key) => ({ key, label: t(`v2r.ex.view.${key}`) }))}
        value={state.view}
        onChange={(key) => press({ view: key })}
      />
    </div>
  );
}

/**
 * Layer 3 (ADR 0069): one chart with a measure switch, a group switch and ranking or by month. The switches live in
 * the URL (`measure`, `by`, `view`) over the screen's preset, so an old route opens on its own view and a link keeps
 * what the reader chose. A press the pages cannot draw settles the other switch to the nearest one they can.
 */
export function ExploreChart({
  explore,
  lit,
  preset,
}: {
  explore: Explore;
  lit: readonly string[];
  preset: ExploreState;
}) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const navigate = useNavigate();
  const state = settle(explore, fromSearch(search, preset));
  if (!state) return null;
  const press = (change: Partial<ExploreState>) =>
    navigate({ search: searchFor(search, choose(explore, state, change)) }, { replace: true });
  const measure = t(`v2r.ex.measure.${state.measure}`);
  const group = t(`v2r.ex.group.${state.group}`);
  const words = {
    title: fill(t('v2r.ex.chart.title'), { measure, group: group.toLocaleLowerCase() }),
    measure,
    group,
    heatCell: t('v2s.heat.cell'),
    noValue: t('v2s.heat.none'),
  };
  const ranked = state.view === 'rank' ? rankSpec(explore, state, lit, words) : null;
  const heat = state.view === 'month' ? heatOf(explore, state, words) : null;
  const sub = ranked
    ? [
        t('v2r.ex.chart.worst'),
        ranked.plant ? fill(t('v2r.ex.chart.plant'), { plant: ranked.plant }) : '',
        ranked.total > TOP ? fill(t('v2r.ex.chart.top'), { n: TOP, total: ranked.total }) : '',
      ]
        .filter(Boolean)
        .join(' ')
    : fill(t('v2r.ex.chart.month'), { measure });
  return (
    <section className="v2-stack v2-gap-12" aria-label={words.title}>
      <Switches state={state} press={press} />
      {ranked ? (
        <ChartCard spec={ranked.spec} sub={sub} aria={`${words.title}. ${sub}`} numbers />
      ) : null}
      {heat ? (
        <>
          <p className="v2-sub">{sub}</p>
          <HeatMatrix matrix={heat} words={{ low: t('v2s.heat.low'), high: t('v2s.heat.high') }} />
        </>
      ) : null}
    </section>
  );
}
