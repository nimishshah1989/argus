import { SETUP_COLUMNS_HEADER, columnsHeader } from '@uptimo/shared/setup-columns';
import {
  setupTemplateFile,
  type SetupApply,
  type SetupDocument,
  type SetupDocumentResult,
  type SetupPreview,
  type SetupProgress,
  type SetupTemplateStep,
} from '@uptimo/shared/setup';
import { http } from '../../../data/index.js';
import { downloadPdf } from '../desk/pdf.js';

export const getSetup = (): Promise<SetupProgress> => http<SetupProgress>('/api/v1/setup');

/**
 * The file goes up as it is; the server reads Excel and CSV alike and answers what each row would do. `columns` is the
 * person's reading of a company's own file (ADR 0342), one template key per column; without it the headings must be
 * the template's.
 */
export const previewSetupFile = (
  step: SetupTemplateStep,
  file: File,
  columns?: readonly (string | null)[],
): Promise<SetupPreview> =>
  http<SetupPreview>(`/api/v1/setup/${step}/preview`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
      ...(columns ? { [SETUP_COLUMNS_HEADER]: columnsHeader(columns) } : {}),
    },
    body: file,
  });

/** A PDF goes up to be read in the background; its rows are asked for with `getSetupDocument`. */
export const readSetupDocument = (step: SetupTemplateStep, file: File): Promise<SetupDocument> =>
  http<SetupDocument>(`/api/v1/setup/${step}/document`, {
    method: 'POST',
    headers: { 'content-type': 'application/pdf', 'x-file-name': encodeURIComponent(file.name) },
    body: file,
  });

export const getSetupDocument = (id: string): Promise<SetupDocumentResult> =>
  http<SetupDocumentResult>(`/api/v1/setup/documents/${id}`);

export const applySetupBatch = (batchId: string): Promise<SetupApply> =>
  http<SetupApply>(`/api/v1/setup/batches/${batchId}/apply`, { method: 'POST' });

/** The empty template, saved under its own name; false when it could not be fetched. */
export const downloadSetupTemplate = (step: SetupTemplateStep): Promise<boolean> =>
  downloadPdf(`/api/v1/setup/templates/${step}`, setupTemplateFile(step));
