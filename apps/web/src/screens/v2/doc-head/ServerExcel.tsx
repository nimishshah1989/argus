import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../../data/index.js';
import { Icon } from '../../../ui/v2/icons.js';

/**
 * "Download Excel" for a file the server makes (the Machines register's five sheets as the old export, Bhaven's
 * review row 34): the same look as the kit's `DownloadExcel`, a line under it when the file could not be made.
 */
export function ServerExcel({ path, file }: { path: string; file: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await downloadFile(path, `${file}.xlsx`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="v2-btn v2-btn-secondary v2-btn-small"
        disabled={busy}
        onClick={() => void save()}
      >
        {/* eslint-disable-next-line i18next/no-literal-string -- an icon name */}
        <Icon name="sheet" size={16} />
        {t('insight.excel')}
      </button>
      {failed ? (
        <p role="alert" className="v2-crud-hint">
          {t('review.doc.excelFailed')}
        </p>
      ) : null}
    </>
  );
}
