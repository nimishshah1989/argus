import type { SetupTemplateStep } from './setup.js';

/** One of the plant's own lists a template column picks from (S83, ADR 0346). */
export type SetupListSource =
  'segments' | 'groups' | 'machines' | 'machineTypes' | 'shifts' | 'pmTypes';

/**
 * The template columns whose downloaded file offers a dropdown of the plant's own entries. A column with fixed
 * `choices` always gets its dropdown; these come from what the plant has saved when the file is downloaded. The list
 * guides; it never refuses a value: the upload's own check still says what does not fit.
 */
export const SETUP_LISTS: Partial<
  Record<SetupTemplateStep, Readonly<Record<string, SetupListSource>>>
> = {
  groups: { segmentCode: 'segments' },
  machines: { category: 'machineTypes', segmentCode: 'segments', groupCode: 'groups' },
  people: { defaultShift: 'shifts' },
  'pm-plans': { machineCode: 'machines', category: 'machineTypes', pmType: 'pmTypes' },
  'pm-checklists': { category: 'machineTypes', pmType: 'pmTypes' },
  services: { machineCode: 'machines' },
  'pm-types': { categories: 'machineTypes' },
  'duty-roster': { shiftCode: 'shifts' },
};

/**
 * Templates that come with one row per machine already listed, so nobody types machine codes. `locked` columns are
 * filled and cannot be changed in the file; `filled` ones are filled and can be. A row where the person filled
 * nothing else is left out when the file is checked.
 */
export const SETUP_PER_MACHINE: Partial<
  Record<SetupTemplateStep, { locked: readonly string[]; filled: readonly string[] }>
> = {
  'pm-plans': { locked: ['machineCode'], filled: ['category'] },
};

/** Whether a row carries only what the template filled in for the person (a machine row left as it came). */
export function setupRowUntouched(
  step: SetupTemplateStep,
  values: Record<string, string>,
): boolean {
  const given = SETUP_PER_MACHINE[step];
  if (!given) return false;
  const filled = new Set([...given.locked, ...given.filled]);
  return Object.entries(values).every(([key, value]) => value === '' || filled.has(key));
}
