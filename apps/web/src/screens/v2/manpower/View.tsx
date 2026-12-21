/* eslint-disable i18next/no-literal-string -- the two forms of the card are typed ids, not copy; every visible word comes from the model */
import { Fragment, useState, type ReactElement, type ReactNode } from 'react';
import { PageActions } from '../../../ui/v2/button.js';
import { useTranslation } from 'react-i18next';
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
import type { NavItem } from '../../../ui/v2/shell.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useEntityParam } from '../entity/url.js';
import { cardsAt } from '../fix-signals.js';
import { sectionOf, SPECIALIZATION_BY_CODE } from './adapter.js';
import type { TeamExplore } from './fix.js';
import type { ManpowerModel } from './model.js';

type Form = 'category' | 'code';

/**
 * The Specialization card, as v1 had it: the category matrix behind a category/code toggle. The code form is the
 * engine's "By Fault Code" table (Bhaven's review row 72, ADR 0218); a reply from before it says "Not computed yet"
 * rather than a made-up table or a dead pill.
 */
function SpecializationCard({
  words,
  drawn,
  byCode,
}: {
  words: ManpowerModel['specialization'];
  drawn: ReactElement;
  byCode: ReactElement | null;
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
      ) : byCode ? (
        byCode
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

/**
 * The old Manpower page (Bhaven's review row 72), open and in its order: the three figures, Breakdowns handled (done
 * by), the Manpower table, PM month on month, Specialization, and the two month-on-month tables.
 */
function OldPage({ model }: { model: ManpowerModel }) {
  const { t } = useTranslation();
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  const byCode = model.tables.find((table) => table.title === SPECIALIZATION_BY_CODE);
  return (
    <section className="v2-stack" aria-label={t('teamReview.manpower.sections')}>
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
          // The code form is drawn inside the Specialization card, not as a table of its own.
          if (table.title === SPECIALIZATION_BY_CODE) return null;
          const drawn = (
            <PrintedDataTable table={table} words={model.words.table} selected={selected} />
          );
          const id = sectionOf(table.title, model.words.pair.fallback);
          const takeaway = id === undefined ? null : (model.takeaways?.[id] ?? null);
          return (
            <Fragment key={`${table.title}-${at}`}>
              {takeaway ? <Takeaway data={takeaway} /> : null}
              {table.title === model.specialization.table ? (
                <SpecializationCard
                  words={model.specialization}
                  drawn={drawn}
                  byCode={
                    byCode ? (
                      <PrintedDataTable
                        table={byCode}
                        words={model.words.table}
                        selected={selected}
                      />
                    ) : null
                  }
                />
              ) : (
                drawn
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Team > Manpower (S10, ADR 0072, Bhaven's review row 72): the verdict, then the old page open in its own order (every
 * figure, the engine's chart and every table, each with its computed line, Specialization with v1's toggle), then Fix
 * first (at most three cards, people past twice the team figure) and one chart with switches.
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
      <OldPage model={model} />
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
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
