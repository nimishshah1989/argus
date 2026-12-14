import {
  setupTemplateFile,
  type SetupApply,
  type SetupPreview,
  type SetupProgress,
  type SetupTemplateStep,
} from '@uptimo/shared/setup';
import { http } from '../../../data/index.js';
import { downloadPdf } from '../desk/pdf.js';

export const getSetup = (): Promise<SetupProgress> => http<SetupProgress>('/api/v1/setup');

/** The file goes up as it is; the server reads Excel and CSV alike and answers what each row would do. */
export const previewSetupFile = (step: SetupTemplateStep, file: File): Promise<SetupPreview> =>
  http<SetupPreview>(`/api/v1/setup/${step}/preview`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });

export const applySetupBatch = (batchId: string): Promise<SetupApply> =>
  http<SetupApply>(`/api/v1/setup/batches/${batchId}/apply`, { method: 'POST' });

/** The empty template, saved under its own name; false when it could not be fetched. */
export const downloadSetupTemplate = (step: SetupTemplateStep): Promise<boolean> =>
  downloadPdf(`/api/v1/setup/templates/${step}`, setupTemplateFile(step));
