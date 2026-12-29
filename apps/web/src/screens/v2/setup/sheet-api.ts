import type { SetupSheet, SetupSheetSave, SetupSheetSaved } from '@uptimo/shared/setup-sheet';
import type { SetupTemplateStep } from '@uptimo/shared/setup';
import { http } from '../../../data/index.js';

/** One tab of the setup sheet: the rows kept on the company's server, and how many the list already has (ADR 0364). */
export const getSetupSheet = (step: SetupTemplateStep): Promise<SetupSheet> =>
  http<SetupSheet>(`/api/v1/setup/sheet/${step}`);

/** Saves rows as they stand; each comes back saved, a draft, or with the reason it was refused. */
export const saveSetupSheet = (
  step: SetupTemplateStep,
  save: SetupSheetSave,
): Promise<SetupSheetSaved> =>
  http<SetupSheetSaved>(`/api/v1/setup/sheet/${step}/rows`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(save),
  });
