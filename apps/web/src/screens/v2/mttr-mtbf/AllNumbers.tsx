import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fill } from '../../../i18n/fill.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import { DrillAction, Section } from '../../../ui/v2/drill-action.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Points } from '../../../ui/v2/points.js';
import { Row } from '../../../ui/v2/row.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import { Takeaway, type Takeaways } from '../../../ui/v2/takeaway.js';
import { sectionOf } from '../bd-pm/adapter.js';
import { Cards } from '../dashboard/Parts.js';
import { useEntityParam } from '../entity/url.js';
import type { PrintedPageModel } from '../printed-page/page-model.js';
import { SectionView } from '../shift-kpis/View.js';
import type { ExplorerModel } from './explorer.js';

/** A fold in All the numbers; on an old page drawn open, the same content without the fold. */
function Fold({ open, label, children }: { open: boolean; label: string; children: ReactNode }) {
  if (open) return <div className="v2-stack v2-gap-12">{children}</div>;
  return <ShowDetail label={label}>{children}</ShowDetail>;
}

/**
 * Layer 4 (ADR 0072): "All the numbers", closed. Each merged page is here whole, as its own adapter prints it: its
 * answer lines, figures, the rows behind it, every chart (with its numbers) and every table (search, sort, paging),
 * each table in its own closed fold so the four pages stay one short list until a reader opens one.
 */
export function PrintedPart({
  title,
  model,
  takeaways,
  open = false,
}: {
  title: string;
  model: PrintedPageModel;
  takeaways?: Takeaways;
  /** The old page itself (an explorer item, Bhaven's review row 59): charts and tables drawn open, not folded. */
  open?: boolean;
}) {
  const { t } = useTranslation();
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  return (
    // Drawn open on top, the page's own "See the rows" already opens these rows: no second button.
    <Section
      title={title}
      action={model.drill && !open ? <DrillAction drill={model.drill} /> : undefined}
    >
      <Points points={[model.verdict.headline, ...model.verdict.why]} />
      {model.figures.length > 0 ? (
        <Row cols={model.figures.length === 3 || model.figures.length === 6 ? 3 : 4}>
          {model.figures.map((figure) => (
            <FigureTile key={figure.id} figure={figure} />
          ))}
        </Row>
      ) : null}
      {model.charts.length > 0 ? (
        <Fold open={open} label={fill(t('v2r.ex.charts'), { n: model.charts.length })}>
          <Row cols={2}>
            {model.charts.map((chart) => (
              <ChartCard
                key={chart.id}
                spec={chart.spec}
                sub={chart.sub}
                aria={chart.aria}
                numbers
              />
            ))}
          </Row>
        </Fold>
      ) : null}
      {model.tables.map((table, at) => {
        const id = takeaways ? sectionOf(table.title) : undefined;
        const line = id === undefined ? null : (takeaways?.[id] ?? null);
        return (
          <Fold
            key={`${table.title}-${at}`}
            open={open}
            label={fill(t('v2r.ex.rows'), { title: table.title, n: table.rows.length })}
          >
            {line ? <Takeaway data={line} /> : null}
            <PrintedDataTable table={table} words={model.words.table} selected={selected} />
          </Fold>
        );
      })}
    </Section>
  );
}

/** Layer 4, whole: the four merged pages, then Where the time goes, which moved here from Today (ADR 0078). */
export function AllNumbers({
  numbers,
  time,
}: {
  numbers: ExplorerModel['numbers'];
  time?: ExplorerModel['time'];
}) {
  const { t } = useTranslation();
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  const { mttr, bd, cc, shift } = numbers;
  const parts: ReactNode[] = [
    mttr ? <PrintedPart key="mttr" title={t('v2r.mm.title')} model={mttr} /> : null,
    bd ? (
      <PrintedPart key="bd" title={t('v2r.bd.title')} model={bd} takeaways={bd.takeaways} />
    ) : null,
    cc ? <PrintedPart key="cc" title={t('v2r.cc.title')} model={cc} /> : null,
    shift ? <Points key="shift" points={[shift.verdict.headline, ...shift.verdict.why]} /> : null,
    ...(shift?.sections.map((section) => (
      <SectionView
        key={section.id}
        section={section}
        takeaway={shift.takeaways[section.id] ?? null}
        words={shift.words}
        selected={selected}
      />
    )) ?? []),
    time ? <Cards key="time" section={time} /> : null,
  ];
  return <ShowDetail label={t('v2r.ex.all')}>{parts}</ShowDetail>;
}
