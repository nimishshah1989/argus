/* eslint-disable i18next/no-literal-string -- keys, tones, tab ids and icon names only; every visible word goes through t() */
import type { Spare, SpareListReply } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { qty, stockState, stockTakeaway, when, worstFirst, type StockState } from './model.js';
import { useWords } from './words.js';

const TONE: Record<StockState, 'loss' | 'risk' | 'neutral' | 'plan' | null> = {
  below: 'loss',
  low: 'risk',
  pending: 'plan',
  unknown: 'neutral',
  ok: null,
};

/** A spare's state as a pill with its word; nothing when there is nothing to say. */
export function StatePill({ spare }: { spare: Spare }) {
  const t = useWords();
  const state = stockState(spare);
  const tone = TONE[state];
  return tone ? (
    <KeyPill
      tone={tone}
      text={t(`spares.state.${state}`)}
      icon={tone === 'loss' || tone === 'risk' ? 'alert' : undefined}
    />
  ) : null;
}

/** One fact of an opened row: its label over its value. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="v2-sub">{label}</dt>
      <dd className="v2-fact-value">{value}</dd>
    </div>
  );
}

/** A row opened in place: where its figure comes from, what jobs took since, and its other spellings. */
function Detail({ spare }: { spare: Spare }) {
  const t = useWords();
  const file =
    spare.fileQty === null
      ? t('spares.detail.noFile')
      : t('spares.detail.fileSays', {
          qty: qty(spare.fileQty, spare.unit),
          asOf: when(spare.fileAsOf),
        });
  const since =
    spare.fileQty !== null && spare.stockNow !== null
      ? qty(Math.max(0, spare.fileQty - spare.stockNow), spare.unit)
      : '—';
  return (
    <dl className="v2-facts">
      <Fact label={t('spares.detail.file')} value={file} />
      <Fact label={t('spares.detail.usedSince')} value={since} />
      <Fact label={t('spares.detail.aliases')} value={spare.aliases.join(', ') || '—'} />
      <Fact
        label={t('spares.detail.critical')}
        value={t(spare.critical ? 'spares.yes' : 'spares.no')}
      />
    </dl>
  );
}

/** No spare and no stock file yet (staging today): say where stock comes from and take the reader there. */
export function NoStock({ canManage, onFiles }: { canManage: boolean; onFiles: () => void }) {
  const t = useWords();
  return (
    <Panel title={t('spares.empty.title')} sub={t('spares.empty.sub')}>
      <p className="v2-sub">{t(canManage ? 'spares.empty.how' : 'spares.empty.ask')}</p>
      {canManage ? (
        <div className="v2-crud-actions">
          <Button primary onClick={onFiles}>
            {t('spares.empty.load')}
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}

/** The spare list's columns: code, name, stock now (marked when short), minimum, state. */
function stockColumns(t: ReturnType<typeof useWords>): Column<Spare>[] {
  return [
    { key: 'code', label: t('spares.col.code'), sortBy: (s) => s.code, cell: (s) => s.code },
    { key: 'name', label: t('spares.col.spare'), sortBy: (s) => s.name, cell: (s) => s.name },
    {
      key: 'stock',
      label: t('spares.col.stockNow'),
      numeric: true,
      sortBy: (s) => s.stockNow ?? Number.POSITIVE_INFINITY,
      status: (s) =>
        stockState(s) === 'below' ? 'bad' : stockState(s) === 'low' ? 'watch' : 'neutral',
      cell: (s) => qty(s.stockNow, s.unit),
    },
    {
      key: 'min',
      label: t('spares.col.minimum'),
      numeric: true,
      sortBy: (s) => s.minQty ?? -1,
      cell: (s) => qty(s.minQty, s.unit),
    },
    { key: 'state', label: t('spares.col.state'), cell: (s) => <StatePill spare={s} /> },
  ];
}

/** Stock: the spare list, short ones first, with the one line that says how many are short and by which file. */
export function StockTab({
  list,
  canManage,
  onFiles,
}: {
  list: SpareListReply;
  canManage: boolean;
  onFiles: () => void;
}) {
  const t = useWords();
  if (list.spares.length === 0) return <NoStock canManage={canManage} onFiles={onFiles} />;
  const rows = worstFirst(list.spares);
  const columns = stockColumns(t);
  const { counts } = list;
  return (
    <DataTable
      rows={rows}
      rowKey={(s) => s.id}
      rowLabel={(s) => s.name}
      columns={columns}
      takeaway={stockTakeaway(list, t) ?? undefined}
      filters={[
        { key: 'all', label: t('spares.chip.all', { n: counts.all }) },
        {
          key: 'low',
          label: t('spares.chip.low', { n: counts.low }),
          test: (s) => s.low || (s.stockNow ?? 0) < 0,
        },
        {
          key: 'critical',
          label: t('spares.chip.critical', { n: counts.critical }),
          test: (s) => s.critical,
        },
        {
          key: 'pending',
          label: t('spares.chip.pending', { n: counts.pending }),
          test: (s) => s.pending,
        },
      ]}
      text={(s) => [s.code, s.name, ...s.aliases].join(' ')}
      words={{
        title: t('spares.list.title'),
        search: t('spares.list.search', { n: counts.all }),
        showing: t('v2p.showing'),
        noResults: t('spares.list.none'),
      }}
      expand={(s) => <Detail spare={s} />}
    />
  );
}
