import { useTranslation } from 'react-i18next';
import { workbookBytes, type Sheet } from '@uptimo/shared/xlsx';
import { Icon } from './icons.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * "Download Excel" for a table or page (ADR 0036 R6): builds the .xlsx in the browser from exact values
 * (the page rounds, the file never does) with the page's DOC. NO. on the first row of every sheet. A key action
 * (ADR 0150): secondary tier with the sheet icon, at the right of its table's title or in the page's action slot.
 */
export function DownloadExcel({
  file,
  sheets,
  docRef,
}: {
  /** File name without the extension. */
  file: string;
  /** The sheets, or a way to build them when the button is pressed (a long table builds them once, on demand). */
  sheets: Sheet[] | (() => Sheet[]);
  docRef?: string;
}) {
  const { t } = useTranslation();
  const save = () => {
    const url = URL.createObjectURL(
      new Blob([workbookBytes(typeof sheets === 'function' ? sheets() : sheets, docRef)], {
        type: XLSX_TYPE,
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${file}.xlsx`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <button type="button" className="v2-btn v2-btn-secondary v2-btn-small" onClick={save}>
      {/* eslint-disable-next-line i18next/no-literal-string -- an icon name */}
      <Icon name="sheet" size={16} />
      {t('insight.excel')}
    </button>
  );
}
