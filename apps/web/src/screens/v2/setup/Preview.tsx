import { useTranslation } from 'react-i18next';
import type { SetupPreview, SetupRow } from '@uptimo/shared/setup';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column, type FilterChip } from '../../../ui/v2/data-table.js';
import { KeyPill, type PillTone } from '../../../ui/v2/key-pill.js';
import { fromDocument, loadable, previewRows } from './model.js';

const TONE: Record<SetupRow['state'], PillTone> = {
  new: 'gain',
  change: 'plan',
  same: 'neutral',
  error: 'loss',
};
const STATES = ['error', 'new', 'change', 'same'] as const;

/** Why a row is left out, or which columns a changed row changes. */
function Why({ row }: { row: SetupRow }) {
  const { t } = useTranslation();
  if (row.problem) return <>{row.problem}</>;
  return row.changed.length > 0 ? (
    <>{t('setup.changed', { columns: row.changed.join(', ') })}</>
  ) : null;
}

function Rows({ preview }: { preview: SetupPreview }) {
  const { t } = useTranslation();
  const pageColumn: Column<SetupRow> = {
    key: 'page',
    label: t('setup.col.page'),
    numeric: true,
    look: 'plain',
    cell: (r) => r.page ?? '',
  };
  const columns: Column<SetupRow>[] = [
    { key: 'row', label: t('setup.col.row'), numeric: true, look: 'plain', cell: (r) => r.row },
    ...(fromDocument(preview) ? [pageColumn] : []),
    {
      key: 'name',
      label: t('setup.col.name'),
      cell: (r) => r.label || Object.values(r.cells)[0] || '',
    },
    {
      key: 'result',
      label: t('setup.col.result'),
      cell: (r) => <KeyPill text={t(`setup.state.${r.state}`)} tone={TONE[r.state]} />,
    },
    { key: 'why', label: t('setup.col.why'), cell: (r) => <Why row={r} /> },
  ];
  const filters: FilterChip<SetupRow>[] = [
    { key: 'all', label: `${t('setup.state.all')} ${preview.rows.length}` },
    ...STATES.filter((state) => preview.counts[state] > 0).map((state) => ({
      key: state,
      label: `${t(`setup.state.${state}`)} ${preview.counts[state]}`,
      test: (row: SetupRow) => row.state === state,
    })),
  ];
  return (
    <DataTable
      rows={previewRows(preview)}
      rowKey={(row) => String(row.row)}
      rowLabel={(row) => `${t('setup.col.row')} ${row.row}`}
      columns={columns}
      filters={filters}
      text={(row) => `${row.label} ${row.problem ?? ''} ${Object.values(row.cells).join(' ')}`}
      words={{
        title: t('setup.rows.title'),
        search: t('setup.rows.search'),
        showing: t('v2m.showing'),
        noResults: t('v2m.noResults'),
      }}
    />
  );
}

/** A checked file: what each row would do, then Load. Nothing is saved until Load is pressed. */
export function PreviewPanel(p: {
  preview: SetupPreview;
  /** Values a document's reader gave that were not on the page it named. */
  dropped?: number;
  busy: boolean;
  onLoad: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { preview } = p;
  const n = loadable(preview);
  return (
    <section aria-label={t('setup.preview.file')} className="v2-setup-step">
      <p role="status">
        {t('setup.preview.title', { file: preview.fileName ?? t('setup.preview.file') })}
      </p>
      {fromDocument(preview) ? <p className="v2-crud-hint">{t('setup.read.check')}</p> : null}
      {p.dropped ? (
        <p className="v2-crud-hint">{t('setup.read.dropped', { count: p.dropped })}</p>
      ) : null}
      <Rows preview={preview} />
      {preview.counts.error > 0 ? (
        <p className="v2-crud-hint">
          {t('setup.preview.leftOut', { count: preview.counts.error })}
        </p>
      ) : null}
      {n === 0 ? <p className="v2-crud-hint">{t('setup.preview.nothing')}</p> : null}
      <div className="v2-crud-actions">
        <Button primary disabled={p.busy || n === 0} onClick={p.onLoad}>
          {p.busy ? t('setup.loading') : t('setup.load', { count: n })}
        </Button>
        <Button disabled={p.busy} onClick={p.onCancel}>
          {t('setup.cancel')}
        </Button>
      </div>
    </section>
  );
}
