import { useTranslation } from 'react-i18next';
import type { SetupHandout } from '@uptimo/shared/setup';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { Notice } from '../../../ui/v2/notice.js';

/**
 * The one-time passwords a logins file made (ADR 0356), shown once after Load: the admin hands each person theirs,
 * and the person changes it at the first sign-in. The app never shows them again.
 */
export function Handout({ rows }: { rows: readonly SetupHandout[] }) {
  const { t } = useTranslation();
  const title = t('setup.handout.title');
  const heads = [
    t('setup.handout.person'),
    t('setup.handout.username'),
    t('setup.handout.password'),
  ];
  const columns: Column<SetupHandout>[] = [
    { key: 'person', label: heads[0]!, cell: (row) => row.person },
    { key: 'username', label: heads[1]!, cell: (row) => row.username },
    { key: 'password', label: heads[2]!, cell: (row) => row.password },
  ];
  return (
    <>
      <Notice tone="risk" title={title}>
        {t('setup.handout.once')}
      </Notice>
      <DataTable
        rows={[...rows]}
        rowKey={(row) => row.username}
        columns={columns}
        filters={[]}
        text={(row) => `${row.person} ${row.username}`}
        words={{ title, search: title, showing: '', noResults: '' }}
        headed
        aside={
          <DownloadExcel
            file={t('setup.handout.file')}
            sheets={() => [
              {
                name: title,
                rows: [heads, ...rows.map((r) => [r.person, r.username, r.password])],
              },
            ]}
          />
        }
      />
    </>
  );
}
