/* eslint-disable i18next/no-literal-string -- sort keys, entity kinds and typed unions only; every visible word comes from the model */
import { tidyCell } from '../../../ui/v2/table-look.js';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useContext, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import type { Sheet } from '@uptimo/shared/xlsx';
import { fill } from '../../../i18n/fill.js';
import type { Column } from '../../../ui/v2/data-table.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { EntityChip, EntityOpenContext } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { PagedTable, type SelectFilter } from '../../../ui/v2/paged-table.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { shortDate } from '../printed-page/printed.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useEntityParam } from '../entity/url.js';
import { AddBreakdownLink } from '../breakdown-add/AddLink.js';
import { GroupChoice } from './GroupChoice.js';
import { LogPulseBand } from './PulseBand.js';
import { hoursText } from './pulse-cards.js';
import type { LogPulse } from './pulse.js';
import {
  type LogKind,
  type LogFilterId,
  type LogModel,
  type LogQuery,
  type LogRow,
  type LogSortKey,
} from './model.js';

const FILTERS: LogFilterId[] = ['date', 'month', 'shift', 'machine', 'code', 'person'];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** `2026-11` as `Nov 2026`: a month option reads the way the date column prints its month. */
const monthLabel = (value: string): string => {
  const [year, month] = value.split('-');
  return `${MONTH_NAMES[Number(month) - 1] ?? ''} ${year ?? ''}`.trim();
};

/** The platform's eye: the ticket number opens the row's own ticket, the one the engine printed beside it. */
function TicketLink({ row, label }: { row: LogRow; label: string }) {
  if (row.ticketId === null) return <span className="v2-num">{row.ticket}</span>;
  return (
    <Link
      className="v2-ref v2-num"
      to={`/desk/${encodeURIComponent(row.ticketId)}`}
      // The name must contain the visible text (WCAG 2.5.3): the ticket number first, then what the link does.
      aria-label={`${row.ticket}: ${fill(label, { srNo: row.srNo })}`}
      onClick={(e) => e.stopPropagation()}
    >
      {row.ticket}
    </Link>
  );
}

const chips = (people: LogRow['doneBy']) => (
  <div className="v2-row v2-gap-6">
    {people.map((p) => (
      <EntityChip key={p.id} {...p} />
    ))}
  </div>
);

/** Who did the job; under them, when anyone did, who supported it (Bhavin's 11 Nov detail view). */
function DoneBy({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  return (
    <>
      {row.doneBy.length === 0 ? <span className="v2-sub">{words.nobody}</span> : chips(row.doneBy)}
      {row.supportedBy.length === 0 ? null : (
        <div className="v2-row v2-gap-6">
          <span className="v2-sub">{words.supportedBy}</span>
          {chips(row.supportedBy)}
        </div>
      )}
    </>
  );
}

/** The hours as printed; only the exceptions carry a tag, with an icon and a word (never colour alone). */
function Hours({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  if (row.severity === null) return <>{tidyCell(row.hours, 'hours')}</>;
  return (
    <span className="v2-num-tag" data-severity={row.severity}>
      <KeyPill
        text={row.severity === 'long' ? words.long : words.watch}
        tone={row.severity === 'long' ? 'loss' : 'risk'}
        icon={row.severity === 'long' ? 'alert' : 'clock'}
      />
      {tidyCell(row.hours, 'hours')}
    </span>
  );
}

/** The code as a badge that says what it means; PM is its own planned-work tag. Its type (E, M, E/M) sits under it. */
function CodeBadge({ row, words }: { row: LogRow; words: LogModel['words'] }) {
  if (row.code === '—') return <>—</>;
  const meaning = row.codeLabel ?? '';
  const named = meaning === '' ? row.code : `${row.code}: ${meaning}`;
  const cat = row.code === 'PM' ? undefined : FAMILY_CAT[row.family ?? ''];
  return (
    <div title={named} className="v2-log-code" data-meaning={meaning === '' ? undefined : meaning}>
      <KeyPill
        text={row.code}
        tone={row.code === 'PM' ? 'plan' : 'neutral'}
        icon={row.code === 'PM' ? 'wrench' : undefined}
        cat={cat}
      />
      {meaning === '' ? null : <span className="v2-sr">{`: ${meaning}`}</span>}
      {row.type === '' ? null : <div className="v2-sub">{`${words.type} ${row.type}`}</div>}
    </div>
  );
}

/** A code's colour is its family, from the row's own type: electrical, mechanical, or both. Never good or bad. */
const FAMILY_CAT: Record<string, number | undefined> = { E: 1, M: 2, EM: 3 };

/** What the table needs beside the model to draw its day lines and planned rows. */
type Marks = {
  /** The rows that open a new day on this page (only while the log is in date order). */
  firstOfDay: ReadonlySet<string>;
  /** A day's line: its breakdowns and hours, from the whole log. */
  daySum: (day: number) => string | undefined;
  plannedLabel: string;
};

/** The day line printed beside a new day's date: its breakdowns and hours on the whole log, not just this page. */
function daySumOf(pulse: LogPulse | null | undefined, t: TFunction) {
  return (day: number): string | undefined => {
    if (!pulse) return undefined;
    const d = pulse.byDay.get(day);
    if (!d) return t('logPulse.dayPlanned');
    const hours = hoursText(d.hours);
    return d.count === 1
      ? t('logPulse.daySumOne', { hours })
      : t('logPulse.daySum', { count: d.count, hours });
  };
}

function firstOfDay(model: LogModel): Set<string> {
  const sort = model.query.sort;
  if (sort !== null && sort.key !== 'date' && sort.key !== 'srNo') return new Set();
  const out = new Set<string>();
  let last: number | undefined;
  for (const row of model.rows) {
    if (row.day !== undefined && row.day !== last) out.add(row.id);
    last = row.day;
  }
  return out;
}

/** The date, with its day's line when the row opens a new day (drawn from attributes, so the cell text stays the date). */
function DateCell({ row, marks }: { row: LogRow; marks: Marks }) {
  const first = marks.firstOfDay.has(row.id);
  const sum = first && row.day !== undefined ? marks.daySum(row.day) : undefined;
  return (
    <span className="v2-log-date" data-day-first={first || undefined} data-day-sum={sum}>
      {row.date}
    </span>
  );
}

/** Planned work's problem, with its word before it (drawn from an attribute, so the cell text stays the problem). */
function ProblemCell({ row, marks }: { row: LogRow; marks: Marks }) {
  return (
    <span className="v2-log-problem" data-planned={marks.plannedLabel}>
      {row.problem}
    </span>
  );
}

function columns(model: LogModel, marks: Marks): Column<LogRow>[] {
  const c = model.words.columns;
  const sortable = (key: LogSortKey) => ({ key, label: c[key], sortBy: () => 0 });
  return [
    { ...sortable('srNo'), numeric: true, look: 'plain', cell: (r) => r.srNo },
    { ...sortable('ticket'), cell: (r) => <TicketLink row={r} label={model.words.openTicket} /> },
    { ...sortable('date'), group: (r) => r.date, cell: (r) => <DateCell row={r} marks={marks} /> },
    { ...sortable('shift'), look: 'category', cell: (r) => r.shift },
    { ...sortable('machine'), cell: (r) => <EntityChip {...r.machine} /> },
    {
      ...sortable('problem'),
      prose: true,
      // A breakdown's problem stays a string, so the kit's long-text cell still folds it behind "Details".
      cell: (r) => (r.planned ? <ProblemCell row={r} marks={marks} /> : r.problem),
    },
    { ...sortable('doneBy'), cell: (r) => <DoneBy row={r} words={model.words} /> },
    {
      ...sortable('hours'),
      numeric: true,
      look: 'loss',
      unit: 'hours',
      // The value scales the hours bar; the server still does the sorting.
      sortBy: (r) => Number(r.hours),
      cell: (r) => (r.severity === null ? r.hours : <Hours row={r} words={model.words} />),
    },
    { ...sortable('code'), cell: (r) => <CodeBadge row={r} words={model.words} /> },
  ];
}

const codeOption = (model: LogModel, code: string): string => {
  const label = model.codeLabels[code];
  return label === undefined ? code : fill(model.words.codeOption, { code, label });
};

/** The six exact filters, each offering only the values the engine printed. */
function selectsOf(model: LogModel, change: (q: Partial<LogQuery>) => void): SelectFilter[] {
  return FILTERS.map((id) => ({
    key: id,
    label: model.words.filters[id],
    all: model.words.all,
    value: model.query.filters[id],
    options: model.options[id],
    // A date is filtered by the day the engine printed and read the way the column prints it; a month with its year
    // (Bhavin's filter had none); a code with what it means.
    ...(id === 'date' ? { labelOf: shortDate } : {}),
    ...(id === 'month' ? { labelOf: monthLabel } : {}),
    ...(id === 'code' ? { labelOf: (code: string) => codeOption(model, code), compact: true } : {}),
    onChange: (value: string) => change({ filters: { ...model.query.filters, [id]: value } }),
  }));
}

/** The export of the whole narrowed log, with its refusal said in place. */
function ExportBar({
  model,
  sheets,
  docRef,
}: {
  model: LogModel;
  sheets: Sheet[] | (() => Sheet[]);
  docRef: string;
}) {
  return (
    <div className="v2-table-selects">
      <AddBreakdownLink />
      {model.matching === 0 ? null : (
        <DownloadExcel
          file={`breakdown-log-${new Date().toISOString().slice(0, 10)}`}
          sheets={sheets}
          docRef={docRef}
        />
      )}
    </div>
  );
}

const KINDS: LogKind[] = ['all', 'stops', 'planned'];

/**
 * Bhaven's review row 53 (ADR 0216): a row opens its breakdown, as the old log's row did; a row with no ticket behind
 * it (an old workbook line) opens its machine.
 */
function useOpenRow() {
  const open = useContext(EntityOpenContext);
  const navigate = useNavigate();
  return (r: LogRow) =>
    r.ticketId === null
      ? open({ kind: 'machine', id: r.machine.id })
      : navigate(`/desk/${encodeURIComponent(r.ticketId)}`);
}

const narrowed = (q: LogQuery): boolean =>
  q.query.trim() !== '' ||
  (q.kind ?? 'all') === 'planned' ||
  Object.values(q.filters).some((value) => value !== '');

function LogTable({
  model,
  loading,
  onQuery,
  actions,
  pulse,
}: {
  model: LogModel;
  loading: boolean;
  onQuery: (query: LogQuery) => void;
  /** Beside the table's title: + Add breakdown and the Excel. */
  actions: ReactNode;
  pulse?: LogPulse | null;
}) {
  const { t } = useTranslation();
  const marks: Marks = {
    firstOfDay: firstOfDay(model),
    // The day line is the plant's whole day: once a search or a filter narrows the rows, it would not add up to them.
    daySum: narrowed(model.query) ? () => undefined : daySumOf(pulse, t),
    plannedLabel: t('logPulse.planned'),
  };
  const openRow = useOpenRow();
  const { current } = useEntityParam();
  const q = model.query;
  const change = (next: Partial<LogQuery>) => onQuery({ ...q, page: 1, ...next });
  return (
    <PagedTable
      rows={model.rows}
      rowKey={(r) => r.id}
      columns={columns(model, marks)}
      filters={KINDS.map((key) => ({ key, label: t(`logPulse.chip.${key}`) }))}
      chip={q.kind ?? 'all'}
      onChip={(key) => change({ kind: key as LogKind })}
      query={q.query}
      onQuery={(query) => change({ query })}
      sort={q.sort ? { key: q.sort.key, dir: q.sort.dir } : undefined}
      onSort={(s) => change({ sort: { key: s.key as LogSortKey, dir: s.dir } })}
      selects={selectsOf(model, change)}
      page={q.page}
      total={model.matching}
      onPage={(page) => onQuery({ ...q, page })}
      loading={loading}
      words={model.words.table}
      selected={current?.kind === 'machine' ? current.id : undefined}
      onOpen={openRow}
      extra={actions}
      foot={
        model.matching === model.count && model.truncated === null ? null : (
          <>
            {model.matching === model.count ? null : (
              <p className="v2-sub v2-pad">
                {fill(model.words.whole, { count: model.countShown })}
              </p>
            )}
            {model.truncated === null ? null : <p className="v2-sub v2-pad">{model.truncated}</p>}
          </>
        )
      }
    />
  );
}

/**
 * The Breakdown Log: the answer first, then the log ten entries at a time. Every search, sort, filter and page is
 * asked of the server (`onQuery`), which sends that page and the counts; the screen never holds more than ten rows.
 * A machine or a person is a chip, a ticket number opens its ticket, and the export writes the whole narrowed log.
 */
export function BreakdownLogView({
  model,
  loading = false,
  nav,
  title,
  onQuery,
  sheets,
  pulse,
  doc,
}: {
  model: LogModel;
  loading?: boolean;
  nav: NavItem[];
  title: string;
  onQuery: (query: LogQuery) => void;
  sheets: Sheet[] | (() => Sheet[]);
  /** The last day and week against normal, from the whole log (absent: the table alone, as before). */
  pulse?: LogPulse | null;
  /**
   * The log as a controlled document (Bhaven's review row 51, ADR 0217): its number and title bar at the top, and the
   * number its Excel carries. Absent where nothing is read (the gallery): no bar, the default number.
   */
  doc?: { bar: ReactNode; formNo: string };
}) {
  const q = model.query;
  // A machine that hurt this week is shown with all of its entries: the chip goes back to All.
  const onMachine = (machine: string) =>
    onQuery({ ...q, page: 1, kind: 'all', filters: { ...q.filters, machine } });
  return (
    <EntityShell nav={nav} title={title}>
      {doc?.bar}
      <GroupChoice groups={model.groups ?? []} value={model.query.group} onQuery={onQuery} />
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      {pulse ? <LogPulseBand pulse={pulse} onMachine={onMachine} /> : null}
      <div className="v2-log">
        <LogTable
          model={model}
          loading={loading}
          onQuery={onQuery}
          actions={
            <ExportBar model={model} sheets={sheets} docRef={doc?.formNo ?? DOC_REF.breakdowns} />
          }
          pulse={pulse}
        />
      </div>
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
