import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { ServiceExpiryReply } from '@uptimo/shared';
import type { Sheet } from '@uptimo/shared/xlsx';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { DestinationContext } from '../../../ui/v2/drill.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Status } from '../../../ui/v2/status.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { getConfig } from '../../../api.js';
import { http } from '../../../data/index.js';
import { dayText, type Translate } from '../figures/read.js';
import { todayIn } from '../settings-upkeep/roster-spec.js';
import {
  expiryRows,
  expirySummary,
  monthCounts,
  nextMonths,
  type ExpiryRow,
  type ExpirySummary,
} from './contracts.js';

/**
 * Contracts and tests (S82b, ADR 0344), a view of the Machines register: the answer, four tiles, what ends or falls
 * due month by month and every line soonest first. Read only; a row opens the machine page on its Services card.
 */

type T = Translate;

function useT(): T {
  const { t: i18n } = useTranslation();
  return (key, values) => (values ? i18n(key, values) : i18n(key));
}
const DASH = '—';
const NOWHERE = () => ({});
const STATUS: Record<ExpiryRow['state'], Status> = {
  expired: 'bad',
  soon: 'watch',
  valid: 'good',
  none: 'neutral',
};
const DUE: ReadonlySet<string> = new Set(['legal', 'calibration']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;

/** A line's state in words: "4 days overdue", "Ends in 2 days", "Valid"; ", not renewing" when it says so. */
export function stateText(row: ExpiryRow, t: T): string {
  const due = DUE.has(row.kind);
  const left = row.left;
  const base =
    left === null
      ? t('services.expiry.state.none')
      : left < 0
        ? t(due ? 'services.expiry.state.overdue' : 'services.expiry.state.expiredEnd', {
            days: -left,
          })
        : left === 0
          ? t('services.expiry.state.today')
          : row.state === 'soon'
            ? t(due ? 'services.expiry.state.due' : 'services.expiry.state.ends', { days: left })
            : t('services.expiry.state.valid');
  return row.notRenewing ? t('services.expiry.state.notRenewing', { state: base }) : base;
}

const typeText = (row: ExpiryRow) => (row.form ? `${row.type} (${row.form})` : row.type);

function tiles(s: ExpirySummary, t: T) {
  const tile = (id: string, value: number, meaning: string, icon: KpiData['icon']) => ({
    kpi: {
      id,
      label: t(`services.expiry.tile.${id}`),
      icon,
      value: String(value),
      delta: { text: '', up: false, good: false },
      period: '',
      meaning,
      more: '',
    },
    n: value,
  });
  return [
    tile('expired', s.expired, t('services.expiry.tile.expiredMeaning'), 'alert'),
    tile('soon', s.soon, t('services.expiry.tile.soonMeaning'), 'clock'),
    tile(
      'noCover',
      s.noCover,
      t('services.expiry.tile.noCoverMeaning', { machines: s.machines }),
      'machines',
    ),
    tile('notRenewing', s.notRenewing, t('services.expiry.tile.notRenewingMeaning'), 'wrench'),
  ];
}

function chart(rows: readonly ExpiryRow[], today: string, t: T): ChartSpec {
  const months = nextMonths(today);
  const counts = monthCounts(rows, months);
  return {
    kind: 'bar',
    title: t('services.expiry.chart'),
    categoryLabel: t('services.expiry.month'),
    valueLabel: t('services.expiry.linesAxis'),
    categories: months.map(monthLabel),
    stacked: true,
    series: [
      { name: t('services.group.amc'), values: counts.amc },
      { name: t('services.group.legal'), values: counts.legal },
      { name: t('services.group.calibration'), values: counts.calibration },
    ],
  };
}

function columns(t: T): Column<ExpiryRow>[] {
  return [
    {
      key: 'machine',
      label: t('services.expiry.col.machine'),
      cell: (r) => r.machine || DASH,
      sortBy: (r) => r.machine,
    },
    {
      key: 'kind',
      label: t('services.expiry.col.kind'),
      cell: (r) => t(`services.expiry.kind.${r.kind}`),
      sortBy: (r) => r.kind,
    },
    { key: 'type', label: t('services.expiry.col.type'), cell: typeText, sortBy: typeText },
    {
      key: 'vendor',
      label: t('services.expiry.col.vendor'),
      cell: (r) => r.vendor ?? DASH,
      sortBy: (r) => r.vendor ?? '',
    },
    {
      key: 'ends',
      label: t('services.expiry.col.ends'),
      cell: (r) => (r.endsOn ? dayText(r.endsOn) : DASH),
      sortBy: (r) => r.left ?? Number.MAX_SAFE_INTEGER,
    },
    {
      key: 'state',
      label: t('services.expiry.col.state'),
      cell: (r) => stateText(r, t),
      status: (r) => STATUS[r.state],
      sortBy: (r) => r.left ?? Number.MAX_SAFE_INTEGER,
    },
  ];
}

function sheet(rows: readonly ExpiryRow[], t: T): Sheet[] {
  const cols = columns(t);
  return [
    {
      name: t('services.expiry.sheet'),
      rows: [
        cols.map((c) => c.label),
        ...rows.map((r) => [
          r.machine,
          t(`services.expiry.kind.${r.kind}`),
          typeText(r),
          r.vendor ?? '',
          r.endsOn ? dayText(r.endsOn) : '',
          stateText(r, t),
        ]),
      ],
    },
  ];
}

const ALL = 'all';
const EXPIRED: ExpiryRow['state'] = 'expired';
const SOON: ExpiryRow['state'] = 'soon';
const NEUTRAL: Status = 'neutral';

function LinesTable({
  rows,
  t,
  onOpen,
}: {
  rows: ExpiryRow[];
  t: T;
  onOpen?: (row: ExpiryRow) => void;
}) {
  const only = (state: ExpiryRow['state'], label: string) => ({
    key: state,
    label,
    test: (r: ExpiryRow) => r.state === state,
  });
  return (
    <DataTable<ExpiryRow>
      rows={rows}
      rowKey={(r) => r.id}
      rowLabel={(r) => `${r.machine || DASH} ${typeText(r)}`}
      columns={columns(t)}
      text={(r) => `${r.machine} ${r.vendor ?? ''} ${typeText(r)}`}
      filters={[
        { key: ALL, label: t('services.expiry.all') },
        only(EXPIRED, t('services.expiry.expired')),
        only(SOON, t('services.expiry.soon')),
      ]}
      words={{
        title: t('services.expiry.table'),
        sub: t('services.expiry.tableSub'),
        search: t('services.expiry.search'),
        showing: t('services.expiry.showing'),
        noResults: t('services.expiry.none'),
      }}
      {...(onOpen ? { onOpen } : {})}
    />
  );
}

function Answer({ s, today, t }: { s: ExpirySummary; today: string; t: T }) {
  const headline =
    s.expired + s.soon === 0
      ? t('services.expiry.allClear')
      : t('services.expiry.answer', { expired: s.expired, soon: s.soon });
  return (
    <Verdict
      whyLabel={t('services.expiry.tab')}
      verdict={{
        status: NEUTRAL,
        headline: [{ text: headline }],
        why: [],
        context: t('services.expiry.context', {
          lines: s.lines,
          machines: s.machinesWithLines,
          date: dayText(today),
        }),
      }}
    />
  );
}

export function ContractsView({
  reply,
  today,
  onOpen,
}: {
  reply: ServiceExpiryReply;
  today: string;
  onOpen?: (row: ExpiryRow) => void;
}) {
  const t = useT();
  const rows = useMemo(() => expiryRows(reply, today), [reply, today]);
  const s = expirySummary(reply, rows);
  // The register's destinations map would send these tiles and the chart to the machines' rows: they open nothing here,
  // the table below is every line.
  return (
    <DestinationContext.Provider value={NOWHERE}>
      <div className="v2-stack v2-gap-12">
        <div className="v2-row v2-gap-8">
          <DownloadExcel file={`contracts-and-tests-${today}`} sheets={() => sheet(rows, t)} />
        </div>
        <Answer s={s} today={today} t={t} />
        <TileSet items={tiles(s, t)} />
        <ChartCard
          spec={chart(rows, today, t)}
          sub={t('services.expiry.chartSub')}
          aria={t('services.expiry.chart')}
        />
        <LinesTable rows={rows} t={t} {...(onOpen ? { onOpen } : {})} />
      </div>
    </DestinationContext.Provider>
  );
}

/** The live view: the plant's lines and its today, in its own time zone. */
export function LiveContracts() {
  const t = useT();
  const navigate = useNavigate();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const read = useQuery({
    queryKey: ['services', 'expiry'],
    queryFn: () => http<ServiceExpiryReply>('/api/v1/services/expiry'),
  });
  if (read.isError) return <p className="v2-sub">{t('services.expiry.failed')}</p>;
  if (!read.data || !config.data) return <p className="v2-sub">{t('services.expiry.loading')}</p>;
  return (
    <ContractsView
      reply={read.data}
      today={todayIn(config.data.timeZone)}
      onOpen={(row) => {
        if (row.machineId) void navigate(`/analytics/machines/${row.machineId}?service=${row.id}`);
      }}
    />
  );
}
