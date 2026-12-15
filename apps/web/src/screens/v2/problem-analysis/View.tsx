/* eslint-disable i18next/no-literal-string -- the download's file name and switch keys are not visible words */
import { useState } from 'react';
import { PageActions } from '../../../ui/v2/button.js';
import { useTranslation } from 'react-i18next';
import { fill } from '../../../i18n/fill.js';
import { CHECKLIST_PATH } from '../../analytics/groups.js';
import { ChartNumbers } from '../../../ui/v2/chart-numbers.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { FixFirst } from '../../../ui/v2/fix-first.js';
import { Quadrant } from '../../../ui/v2/quadrant.js';
import { RankedBars, type RankedRow } from '../../../ui/v2/ranked-bars.js';
import { Row } from '../../../ui/v2/row.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import type { Translate } from '../figures/read.js';
import { costRows, meanSplit, problemSheets, quadNames, quadPoints } from './sweep.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useEntityParam } from '../entity/url.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import { Costliest } from '../dashboard/Parts.js';
import { countRows, type ExploreMode } from './explore.js';
import type { ProblemAnalysisModel, ProblemChart } from './model.js';

/**
 * Every table, whole, in the engine order. The three cleaning tables print on the Data checklist (ADR 0072 decision 7),
 * not here.
 */
function Tables({ model }: { model: ProblemAnalysisModel }) {
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  const show = (table: PrintedTable | null) =>
    table ? <PrintedDataTable table={table} words={model.words.table} selected={selected} /> : null;
  return (
    <>
      {show(model.groups)}
      {show(model.families)}
      {show(model.repeats)}
    </>
  );
}

/**
 * The Fix-first groups' bars lit, as the wireframe draws them; the rest stay quiet. Every row says lit or not, so with
 * no Fix-first card nothing is drawn in the alarm colour.
 */
const litRows = (rows: RankedRow[], model: ProblemAnalysisModel): RankedRow[] => {
  const carded = new Set(model.fixFirst.map((card) => card.title));
  return rows.map((row) => ({ ...row, lit: carded.has(String(row.label)) }));
};

/** The body of one engine chart: ranked bars for the bar, a quadrant for the scatter, each with its numbers. */
function ChartBody({ chart, model }: { chart: ProblemChart; model: ProblemAnalysisModel }) {
  const { t } = useTranslation();
  const say: Translate = (key, values) => t(key, { ...values }) as string;
  const { spec } = chart;
  const points = spec.kind === 'scatter' ? quadPoints(spec) : [];
  return (
    <>
      {spec.kind === 'bar' ? (
        <RankedBars
          rows={litRows(costRows(spec, model.groups, model.words.rest), model)}
          label={chart.aria}
        />
      ) : null}
      {spec.kind === 'scatter' ? (
        <Quadrant
          points={points}
          split={meanSplit(points)}
          names={quadNames(say)}
          axis={{ x: spec.xLabel, y: spec.yLabel }}
          aria={chart.aria}
        />
      ) : null}
      <ChartNumbers spec={spec} />
    </>
  );
}

function ChartHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <h2 className="v2-h2">{title}</h2>
      <p className="v2-sub">{sub}</p>
    </div>
  );
}

/** One engine chart as its own card; the card keeps the engine's title as its `aria-label`. */
function ChartPiece({ chart, model }: { chart: ProblemChart; model: ProblemAnalysisModel }) {
  return (
    <section className="v2-card v2-pad" aria-label={chart.spec.title}>
      <div className="v2-card-head">
        <ChartHead title={chart.spec.title} sub={chart.sub} />
      </div>
      <ChartBody chart={chart} model={model} />
    </section>
  );
}

/** The switches the model can feed, in the wireframe's order: Hours, Count, Often or long. */
function switchesOf(model: ProblemAnalysisModel) {
  const { explore } = model.words;
  const has = (kind: string) => model.charts.some((c) => c.spec.kind === kind);
  const all: { key: ExploreMode; label: string; ok: boolean }[] = [
    { key: 'hours', label: explore.hours, ok: has('bar') },
    { key: 'count', label: explore.count, ok: model.countChart !== null },
    { key: 'quadrant', label: explore.quadrant, ok: has('scatter') },
  ];
  return all.filter((o) => o.ok).map(({ key, label }) => ({ key, label }));
}

/** The engine chart each switch draws; Count draws none of them (it reads the groups table). */
const KIND_OF: Record<ExploreMode, string | null> = {
  hours: 'bar',
  count: null,
  quadrant: 'scatter',
};

/** The count view: breakdowns per group as ranked bars, with its numbers. */
function CountBody({ model }: { model: ProblemAnalysisModel }) {
  const count = model.countChart;
  if (!count) return null;
  const rows = countRows(count, model.words.rest);
  return (
    <>
      <RankedBars
        rows={litRows(rows, model)}
        label={fill(model.words.explore.countAria, { n: rows.length })}
      />
      <ChartNumbers spec={count} />
    </>
  );
}

/**
 * Layer 3 (ADR 0072): one chart with switches. Hours is the engine's bar; Count is breakdowns per group from the groups
 * table; Often or long is the engine's quadrant. Only the chosen view is drawn.
 */
function Explore({ model }: { model: ProblemAnalysisModel }) {
  const { words } = model;
  const options = switchesOf(model);
  const [mode, setMode] = useState<ExploreMode>(options[0]?.key ?? 'hours');
  if (options.length === 0) return null;
  const chosen = model.charts.find((c) => c.spec.kind === KIND_OF[mode]);
  const title = chosen?.spec.title ?? words.explore.countTitle;
  return (
    <section className="v2-card v2-pad" aria-label={title}>
      <div className="v2-card-head">
        <ChartHead title={title} sub={chosen?.sub ?? words.explore.countSub} />
        {options.length > 1 ? (
          <Segmented
            label={words.explore.label}
            options={options}
            value={mode}
            onChange={setMode}
          />
        ) : null}
      </div>
      {chosen ? <ChartBody chart={chosen} model={model} /> : <CountBody model={model} />}
    </section>
  );
}

/**
 * Layer 4: every figure, chart and table of the old page, closed, with the costliest problems that moved here from
 * Today (ADR 0078) after the figures.
 */
function AllNumbers({ model }: { model: ProblemAnalysisModel }) {
  const { words } = model;
  const scatter = model.charts.find((c) => c.spec.kind === 'scatter');
  return (
    <ShowDetail label={words.allNumbers}>
      <Row cols={4}>
        {model.studied.map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </Row>
      {model.whatIf.length > 0 ? (
        <ShowDetail label={words.whatIf}>
          <Row cols={4}>
            {model.whatIf.map((figure) => (
              <FigureTile key={figure.id} figure={figure} />
            ))}
          </Row>
        </ShowDetail>
      ) : null}
      {model.costliest ? <Costliest costliest={model.costliest} /> : null}
      {scatter ? <ChartPiece chart={scatter} model={model} /> : null}
      <Tables model={model} />
    </ShowDetail>
  );
}

/** Where the cleaning tables belong (ADR 0072 decision 7), with their counts and a link. */
function Moved({ model }: { model: ProblemAnalysisModel }) {
  if (!model.unplaced && !model.unrecognised && !model.editor) return null;
  const { words } = model;
  return (
    <p className="v2-sub">
      {fill(words.moved, {
        unplaced: model.unplaced?.rows.length ?? 0,
        words: model.unrecognised?.rows.length ?? 0,
      })}{' '}
      <a className="v2-link" href={CHECKLIST_PATH}>
        {words.movedLink}
      </a>
    </p>
  );
}

/**
 * Problem Analysis, issues-first (ADR 0072): the verdict line; Fix first, at most three problem groups that breach;
 * one chart with switches; "All the numbers", closed, holding every figure, chart and table of the old page. The
 * cleaning tables are the Data checklist's job now; a note says so and links there. A machine or a person in a table is a chip that opens its drawer.
 */
export function ProblemAnalysisView({
  model,
  nav,
  title,
}: {
  model: ProblemAnalysisModel;
  nav: NavItem[];
  title: string;
}) {
  const { fix } = model.words;
  return (
    <EntityShell nav={nav} title={title}>
      <PageActions>
        <DownloadExcel file="problem-analysis" sheets={problemSheets(model)} />
      </PageActions>
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      <FixFirst title={fix.title} sub={fix.sub} cards={model.fixFirst} allNormal={fix.allNormal} />
      <Explore model={model} />
      {model.notFirst ? <p className="v2-sub">{model.notFirst}</p> : null}
      <AllNumbers model={model} />
      <Moved model={model} />
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
