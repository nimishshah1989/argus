import type { FormField } from '../../../ui/v2/crud-model.js';

type Translate = (key: string) => string;

/** The old platform's machine form, in its order (Bhaven's review rows 34 and 36): every column the register prints. */
const FIELDS: ReadonlyArray<{ name: string; kind?: FormField['kind']; required?: boolean }> = [
  { name: 'code', required: true },
  { name: 'segmentId', kind: 'choice' },
  { name: 'category' },
  { name: 'make' },
  { name: 'model' },
  { name: 'serial' },
  { name: 'controller' },
  { name: 'controllerModel' },
  { name: 'controllerSerial' },
  { name: 'year' },
  { name: 'purchasedOn', kind: 'date' },
  { name: 'powerKw' },
  { name: 'capacityKva' },
  { name: 'location' },
  { name: 'cell' },
  { name: 'assetCode' },
  { name: 'lengthMm' },
  { name: 'widthMm' },
  { name: 'conveyor' },
  { name: 'efficiency' },
];

/** The form's fields with their words; the segment is a choice of the plant's own segments. */
export function addMachineFields(
  t: Translate,
  segments: readonly { id: string; name: string }[],
): FormField[] {
  return FIELDS.map((f) => ({
    name: f.name,
    label: t(`review.addMachine.${f.name}`),
    ...(f.required ? { required: true } : {}),
    ...(f.kind ? { kind: f.kind } : {}),
    maxLength: 120,
    ...(f.name === 'segmentId'
      ? { choices: segments.map((s) => ({ value: s.id, label: s.name })) }
      : {}),
  }));
}

/** What the form sends: every field it holds, trimmed; a blank one is left out so its default applies. */
export function addMachineBody(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value !== ''),
  );
}
