/* eslint-disable i18next/no-literal-string -- the two forms of the card are typed ids, not copy; every visible word comes from the model */
import { Fragment, useState, type ReactElement, type ReactNode } from 'react';
import { PageActions } from '../../../ui/v2/button.js';
import { useLocation } from 'react-router-dom';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { FixFirst } from '../../../ui/v2/fix-first.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Row } from '../../../ui/v2/row.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useEntityParam } from '../entity/url.js';
import { cardsAt } from '../fix-signals.js';
import { sectionOf } from './adapter.js';
import type { TeamExplore } from './fix.js';
import type { ManpowerModel } from './model.js';

type Form = 'category' | 'code';

/**
 * The Specialization card, as v1 had it: the category matrix behind a category/code toggle. The engine's reply carries
 * only the category form, so the code form says "Not computed yet" rather than a made-up table or a dead pill.
 */
function SpecializationCard({
  words,
  drawn,
}: {
  words: ManpowerModel['specialization'];
  drawn: ReactElement;
}) {
  const [form, setForm] = useState<Form>('category');
  return (
    <div className="v2-stack">
      <Segmented
        label={words.toggle}
        options={[
          { key: 'category', label: words.category },
          { key: 'code', label: words.code },
        ]}
        value={form}
        onChange={setForm}
      />
      {form === 'category' ? (
        drawn
      ) : (
        <Panel title={words.table}>
          <p className="v2-sub">{words.notComputed}</p>
        </Panel>
      )}
    </div>
  );
}

/** Layer 3 (ADR 0072): one chart, its measure switched in place; the people past twice the team are lit, the rest grey. */
function ExploreChart({ explore }: { explore: TeamExplore }) {
  const [key, setKey] = useState(explore.measures[0]?.key ?? '');
  const measure = explore.measures.find((m) => m.key === key) ?? explore.measures[0];
  if (!measure) return null;
  return (
    <div className="v2-stack">
      <Segmented
        label={explore.label}
        options={explore.measures.map((m) => ({ key: m.key, label: m.label }))}
        value={measure.key}
        onChange={setKey}
      />
      <ChartCard
        key={measure.key}
        spec={measure.spec}
        sub={measure.sub}
        aria={measure.aria}
        numbers
      />
    </div>
  );
}

/** Layer 4: every figure, the engine's chart and every table the page printed, closed until asked for. */
function AllNumbers({ model }: { model: ManpowerModel }) {
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  return (
    <ShowDetail label={model.issues.allNumbers}>
      <div className="v2-stack">
        {model.figures.length > 0 ? (
          <Row cols={model.figures.length === 3 ? 3 : 4}>
            {model.figures.map((figure) => (
              <FigureTile key={figure.id} figure={figure} />
            ))}
          </Row>
        ) : null}
        {model.charts.map((chart) => (
          <ChartCard key={chart.id} spec={chart.spec} sub={chart.sub} aria={chart.aria} numbers />
        ))}
        {model.tables.map((table, at) => {
          const drawn = (
            <PrintedDataTable table={table} words={model.words.table} selected={selected} />
          );
          const id = sectionOf(table.title, model.words.pair.fallback);
          const takeaway = id === undefined ? null : (model.takeaways?.[id] ?? null);
          return (
            <Fragment key={`${table.title}-${at}`}>
              {takeaway ? <Takeaway data={takeaway} /> : null}
              {table.title === model.specialization.table ? (
                <SpecializationCard words={model.specialization} drawn={drawn} />
              ) : (
                drawn
              )}
            </Fragment>
          );
        })}
      </div>
    </ShowDetail>
  );
}

/**
 * Team (S10, ADR 0072): the verdict, Fix first (at most three cards, people past twice the team figure), one chart with
 * switches, and "All the numbers", closed, holding every figure, the engine's chart and every table the page printed
 * before, each table with its computed line and the Specialization table with v1's toggle.
 */
export function ManpowerView({
  model,
  nav,
  title,
  insights,
}: {
  model: ManpowerModel;
  nav: NavItem[];
  title: string;
  /** The insight blocks (ADR 0077): after the chart, before All the numbers. */
  insights?: ReactNode;
}) {
  const location = useLocation();
  const { issues } = model;
  return (
    <EntityShell nav={nav} title={title}>
      {model.drill ? (
        <PageActions>
          <DrillAction drill={model.drill} bare />
        </PageActions>
      ) : null}
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      {issues.people < 2 ? (
        <section className="v2-fix-first">
          <h2 className="v2-h2">{issues.title}</h2>
          <p className="v2-sub" role="status">
            {issues.notEnough}
          </p>
        </section>
      ) : (
        <FixFirst
          title={issues.title}
          sub={issues.sub}
          cards={cardsAt(issues.signals, location)}
          allNormal={issues.allNormal}
        />
      )}
      {issues.explore ? <ExploreChart explore={issues.explore} /> : null}
      {insights}
      <AllNumbers model={model} />
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
