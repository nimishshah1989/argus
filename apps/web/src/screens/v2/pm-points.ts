import i18n from 'i18next';
import type { PmChecklistItem } from '@uptimo/shared/pm';

/**
 * How a PM checklist point reads on every page (ADR 0275): grouped under the form's section headings, in the form's
 * order, with the form's own words, and a reading with its unit. The close form and the PM date page use the same
 * words, so the list the planner checks is the list the technician ticks (demo check 22 Dec).
 */
export interface PmPointGroup {
  name: string | null;
  items: PmChecklistItem[];
}

/** The points grouped by the form's sections, in the form's order; a list without sections is one group. */
export function pmBySection(items: readonly PmChecklistItem[]): PmPointGroup[] {
  const groups: PmPointGroup[] = [];
  for (const item of items) {
    const name = item.section ?? null;
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(item);
    else groups.push({ name, items: [item] });
  }
  return groups;
}

/** A tick's words: "3. Check coolant level", or "Point 3" when the plan gives it none. */
export function pmTickText(item: PmChecklistItem): string {
  return item.label
    ? i18n.t('pm.pointText', { n: item.point, text: item.label })
    : i18n.t('pm.point', { n: item.point });
}

/** A reading's name with its unit: "Taper X (mm)". */
export function pmReadingText(item: PmChecklistItem): string {
  if (item.kind !== 'reading') return pmTickText(item);
  return i18n.t('pm.readingUnit', { what: item.label, unit: item.unit });
}
