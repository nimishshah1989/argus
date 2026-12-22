import { pmChecklistSchema, type PmChecklistItem } from '@uptimo/shared/pm';
import forms from './pm-forms.json' with { type: 'json' };

/**
 * The plant's PM forms (CE-MTN-F-10), one per machine type, as the demo company and its trials use them (ADR 0275):
 * each point's text in its section, then the readings in millimetres. `pm-forms.json` is written by `pnpm pm:forms`
 * from the plant's PM report tool and holds only the forms: no machine, person or serial number. No point is
 * mandatory and no reading has limits, because the form states neither.
 */
export type PmFormCode = keyof typeof forms;

export interface PmForm {
  /** The machine type as the form names it (`Turning Center`). */
  title: string;
  items: PmChecklistItem[];
}

export const PM_FORMS: Readonly<Record<PmFormCode, PmForm>> = Object.fromEntries(
  Object.entries(forms).map(([code, form]) => [
    code,
    { title: form.title, items: pmChecklistSchema.parse(form.items) },
  ]),
) as Record<PmFormCode, PmForm>;
