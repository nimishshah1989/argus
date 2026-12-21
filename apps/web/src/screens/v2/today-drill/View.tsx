import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { MessageKey } from '@uptimo/shared/i18n';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { useAnalyticsFigures } from '../../../analytics-figures.js';
import { Button, PageActions } from '../../../ui/v2/button.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { PrintedDataTable } from '../../../ui/v2/domain/printed-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Row } from '../../../ui/v2/row.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { EntityShell } from '../entity/EntityShell.js';
import { pageWords } from '../printed-page/words.js';
import { baseOf, NO_FILTERS, optionsOf, type EntryFilters, type EntryKind } from './entries.js';
import { drillPageOf, filtersFrom, isEntryKind } from './model.js';
import { drillsOf, type DrillKind } from './read.js';
import { cellLabel, type DrillPage } from './shape.js';

/**
 * One of Today's drill-downs as a full page (Bhaven's review row 18): what the old tool's tile opened, with its
 * filters, figures, charts, tables and one Excel, laid out in the kit. Filters and the year live in the address, so
 * Back and a shared link keep them.
 */

type Options = ReturnType<typeof optionsOf>;

/** The four choices over an entry list: the address key, its words and which of the options it lists. */
const CHOICES: readonly {
  name: keyof EntryFilters;
  label: MessageKey;
  all: MessageKey;
  list: keyof Options;
}[] = [
  { name: 'month', label: 'todayDrill.month', all: 'todayDrill.allMonths', list: 'months' },
  { name: 'cell', label: 'todayDrill.col.cell', all: 'todayDrill.allCells', list: 'cells' },
  {
    name: 'category',
    label: 'todayDrill.col.category',
    all: 'todayDrill.allCategories',
    list: 'categories',
  },
  { name: 'code', label: 'todayDrill.col.code', all: 'todayDrill.allCodes', list: 'codes' },
];

const SORT = 'sort';
const YEAR = 'year';

/** The other way a list can be sorted than its own default: NO DT lists sort by hours first, the rest by date. */
const otherSort = (kind: EntryKind): { key: string; label: MessageKey; all: MessageKey } =>
  kind === 'nodt'
    ? { key: 'date', label: 'todayDrill.sortDate', all: 'todayDrill.sortHours' }
    : { key: 'hours', label: 'todayDrill.sortHours', all: 'todayDrill.sortDate' };

/** Sets one address parameter, or drops it for the default (''), keeping the rest. */
function useParam() {
  const [params, setParams] = useSearchParams();
  const set = (name: string) => (value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const clear = (names: readonly string[]) => {
    const next = new URLSearchParams(params);
    for (const name of names) next.delete(name);
    setParams(next, { replace: true });
  };
  return { params, set, clear };
}

/** The month, cell, category and code choices, and the sort, of an entry drill-down. */
function EntryFiltersBar({ kind, reply }: { kind: EntryKind; reply: FiguresReply }) {
  const { t } = useTranslation();
  const { params, set, clear } = useParam();
  const f = filtersFrom(params);
  const options = useMemo(() => {
    const drills = drillsOf(reply);
    return optionsOf(drills ? baseOf(drills.entries, kind) : []);
  }, [reply, kind]);
  const labelOf = (name: keyof EntryFilters) => (v: string) =>
    name === 'cell' ? cellLabel(v, t) : v;
  const sort = otherSort(kind);
  return (
    <div className="v2-bubble-filters" role="group" aria-label={t('todayDrill.filters')}>
      {CHOICES.map((c) => (
        <SelectField
          key={c.name}
          label={t(c.label)}
          all={t(c.all)}
          value={f[c.name]}
          options={options[c.list].map((v) => ({ key: v, label: labelOf(c.name)(v) }))}
          onChange={set(c.name)}
        />
      ))}
      {kind === 'downtime' ? null : (
        <SelectField
          label={t('todayDrill.sort')}
          all={t(sort.all)}
          value={f.sort}
          options={[{ key: sort.key, label: t(sort.label) }]}
          onChange={set(SORT)}
        />
      )}
      <Button onClick={() => clear(Object.keys(NO_FILTERS))}>{t('todayDrill.clear')}</Button>
    </div>
  );
}

/** The year whose months Plant BD % draws. */
function YearChoice({ reply }: { reply: FiguresReply }) {
  const { t } = useTranslation();
  const { params, set } = useParam();
  const years = (drillsOf(reply)?.months ?? []).map((y) => String(y.year));
  if (years.length < 2) return null;
  const value = params.get(YEAR) ?? '';
  return (
    <div className="v2-bubble-filters">
      <SelectField
        label={t('todayDrill.year')}
        all={t('todayDrill.latestYear', { year: years.at(-1) })}
        value={years.includes(value) && value !== years.at(-1) ? value : ''}
        options={years.slice(0, -1).map((y) => ({ key: y, label: y }))}
        onChange={set(YEAR)}
      />
    </div>
  );
}

function Body({ kind, reply, page }: { kind: DrillKind; reply: FiguresReply; page: DrillPage }) {
  const { t } = useTranslation();
  const words = pageWords(t, 'todayDrill.source').table;
  return (
    <>
      <p className="v2-sub">{page.desc}</p>
      <p className="v2-sub">
        <strong>{t('todayDrill.how')}</strong> {page.note}
      </p>
      {isEntryKind(kind) ? <EntryFiltersBar kind={kind} reply={reply} /> : null}
      {kind === 'bdpct' ? <YearChoice reply={reply} /> : null}
      <Row cols={page.kpis.length === 3 ? 3 : 4}>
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
          drill={chart.drill}
          numbers
        />
      ))}
      {page.tables.map((table) => (
        <PrintedDataTable key={table.title} table={table} words={words} />
      ))}
    </>
  );
}

export function TodayDrillPage({ kind, nav }: { kind: DrillKind; nav: NavItem[] }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const reply = useAnalyticsFigures().data;
  const page = useMemo(
    () => (reply ? drillPageOf(kind, reply, params, t) : null),
    [kind, reply, params, t],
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
      {reply && page ? <Body kind={kind} reply={reply} page={page} /> : null}
      {reply && !page ? <p>{t('todayDrill.none')}</p> : null}
      {reply ? null : <p>{t('common.loading')}</p>}
    </EntityShell>
  );
}
