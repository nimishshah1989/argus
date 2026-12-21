import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { PageActions } from '../../../ui/v2/button.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Row } from '../../../ui/v2/row.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { useResponseRepair } from '../dashboard/today-reads.js';
import { EntityShell } from '../entity/EntityShell.js';
import { pageWords } from '../printed-page/words.js';
import { timePage } from './response.js';
import type { DrillPage } from './shape.js';
import type { TimeKind } from './time-read.js';

/**
 * The drill-down of Today's average response or hands-on repair card as a full page (Bhaven's review row 19), laid
 * out like the other drill-downs. It reads the same years as Today, so its figure matches the card.
 */

function Body({ page }: { page: DrillPage }) {
  const { t } = useTranslation();
  const words = pageWords(t, 'todayDrill.source').table;
  return (
    <>
      <p className="v2-sub">{page.desc}</p>
      <p className="v2-sub">
        <strong>{t('todayDrill.how')}</strong> {page.note}
      </p>
      <Row cols={4}>
        {page.kpis.map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </Row>
      {page.charts.map((chart) => (
        <ChartCard
          key={chart.spec.title}
          spec={chart.spec}
          sub={chart.sub}
          aria={chart.aria}
          numbers
        />
      ))}
      {page.tables.map((table) => (
        <PrintedDataTable key={table.title} table={table} words={words} />
      ))}
    </>
  );
}

export function TimeDrillPage({ kind, nav }: { kind: TimeKind; nav: NavItem[] }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const read = useResponseRepair();
  const page = useMemo(
    () => (read.data ? timePage(read.data, kind, t) : null),
    [read.data, kind, t],
  );
  const years = new URLSearchParams(search).get('years');
  const back = years ? `/analytics/today?years=${encodeURIComponent(years)}` : '/analytics/today';
  return (
    <EntityShell nav={nav} title={page?.title ?? t('todayDrill.loading')}>
      <PageActions>
        <Link to={back} className="v2-btn v2-btn-secondary v2-btn-small">
          {t('todayDrill.back')}
        </Link>
        {page ? <DownloadExcel file={page.file} sheets={[page.sheet]} /> : null}
      </PageActions>
      {page ? <Body page={page} /> : null}
      {read.isError ? <p role="status">{t('review.today.response.error')}</p> : null}
      {read.isPending ? <p>{t('common.loading')}</p> : null}
    </EntityShell>
  );
}
