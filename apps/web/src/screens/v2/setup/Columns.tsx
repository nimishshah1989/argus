import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SETUP_TEMPLATES, type SetupTemplateStep } from '@uptimo/shared/setup';
import { missingColumns } from '@uptimo/shared/setup-columns';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { Notice } from '../../../ui/v2/notice.js';
import { columnLetter, type FileColumn } from './column-match.js';

/** The table's three columns: their heading, a few values, and the reading to change. */
function useColumnTable(step: SetupTemplateStep, choose: (at: number, key: string) => void) {
  const { t } = useTranslation();
  const options = SETUP_TEMPLATES[step].map((c) => ({ key: c.key, label: c.header }));
  const name = (c: FileColumn): string =>
    c.heading || t('setup.columns.noHeading', { letter: columnLetter(c.at) });
  const table: Column<FileColumn>[] = [
    { key: 'theirs', label: t('setup.columns.theirs'), cell: name },
    {
      key: 'values',
      label: t('setup.columns.values'),
      prose: true,
      cell: (c) => c.values.join(', '),
    },
    {
      key: 'reads',
      label: t('setup.columns.reads'),
      cell: (c) => (
        // Always the plain list, even for a template of many columns: one choice a row, read at a glance.
        <label className="v2-select-field">
          <select
            aria-label={t('setup.columns.readsFor', { column: name(c) })}
            value={c.key ?? ''}
            onChange={(e) => choose(c.at, e.target.value)}
          >
            <option value="">{t('setup.columns.leaveOut')}</option>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ),
    },
  ];
  return { name, table };
}

/**
 * A company's own file (S83, ADR 0342): each of its columns, a few of its values, and what Uptimo reads it as. The
 * person changes any reading, or leaves a column out, then checks the rows in the usual preview. Nothing is saved here.
 */
export function ColumnsPanel(p: {
  step: SetupTemplateStep;
  fileName: string;
  rows: number;
  columns: FileColumn[];
  onCheck: (columns: FileColumn[]) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [columns, setColumns] = useState(p.columns);
  const missing = missingColumns(
    p.step,
    columns.map((c) => c.key),
  );
  const choose = (at: number, key: string): void =>
    setColumns((now) =>
      now.map((c) => {
        if (c.at === at) return { ...c, key: key || null };
        // One column per reading: taking a reading away from another column leaves that one out.
        return key && c.key === key ? { ...c, key: null } : c;
      }),
    );
  const { name, table } = useColumnTable(p.step, choose);
  const used = columns.filter((c) => c.key !== null).length;
  return (
    <section aria-label={t('setup.columns.title')} className="v2-setup-step">
      <p role="status">
        {t('setup.columns.found', { file: p.fileName, rows: p.rows, count: columns.length })}
      </p>
      <p className="v2-crud-hint">{t('setup.columns.how')}</p>
      <DataTable
        rows={columns}
        rowKey={(c) => String(c.at)}
        rowLabel={name}
        columns={table}
        filters={[]}
        text={(c) => `${c.heading} ${c.values.join(' ')}`}
        words={{
          // Not the section's own name: two regions called "Your columns" would be one too many (ADR 0342).
          title: t('setup.columns.table'),
          search: t('setup.columns.search'),
          showing: t('v2m.showing'),
          noResults: t('v2m.noResults'),
        }}
      />
      {missing.length > 0 ? (
        <Notice tone="loss" title={t('setup.columns.missing', { columns: missing.join(', ') })} />
      ) : null}
      <p className="v2-crud-hint">{t('setup.columns.next')}</p>
      <div className="v2-crud-actions">
        <Button
          primary
          disabled={missing.length > 0 || used === 0}
          onClick={() => p.onCheck(columns)}
        >
          {t('setup.columns.check', { count: p.rows })}
        </Button>
        <Button onClick={p.onCancel}>{t('setup.cancel')}</Button>
      </div>
    </section>
  );
}
