import {
  SETUP_TARGETS_SETTING,
  SETUP_WORKBOOK_FILE,
  type SetupTargets,
  type SetupWorkbookProgress,
  type SetupWorkbookResult,
} from '@uptimo/shared/setup-workbook';
import { downloadFile, http } from '../../../data/index.js';
import { downloadPdf } from '../desk/pdf.js';

/** Setup progress against the company's own totals (ADR 0361). */
export const getSetupProgress = (): Promise<SetupWorkbookProgress> =>
  http<SetupWorkbookProgress>('/api/v1/setup/progress');

const upload = (file: File) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/octet-stream',
    'x-file-name': encodeURIComponent(file.name),
  },
  body: file,
});

/** What loading the workbook would do; nothing is saved (ADR 0360). */
export const checkWorkbook = (file: File): Promise<SetupWorkbookResult> =>
  http<SetupWorkbookResult>('/api/v1/setup/workbook/check', upload(file));

/** Saves every row of the workbook that can be saved, and says what happened to each. */
export const loadWorkbook = (file: File): Promise<SetupWorkbookResult> =>
  http<SetupWorkbookResult>('/api/v1/setup/workbook/load', upload(file));

/** The whole-company workbook, filled with what the company has said about itself. */
export const downloadWorkbook = (): Promise<boolean> =>
  downloadPdf('/api/v1/setup/workbook', SETUP_WORKBOOK_FILE);

/** The person's own workbook back, with Uptimo's word on every row; false when it could not be made. */
export async function downloadCheckedCopy(file: File): Promise<boolean> {
  try {
    const name = file.name.replace(/\.xlsx$/i, '') + ' - checked.xlsx';
    await downloadFile('/api/v1/setup/workbook/checked-copy', name, upload(file));
    return true;
  } catch {
    return false;
  }
}

/** The "Your company" answers, saved as the plant setting the progress counts against. */
export const saveTargets = (targets: SetupTargets): Promise<unknown> =>
  http(`/api/v1/settings/${SETUP_TARGETS_SETTING}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ value: targets }),
  });
