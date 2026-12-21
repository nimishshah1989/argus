import type { PmChecklistItem } from '@uptimo/shared';

/**
 * The rules of a PM checklist (ADR 0097): which list a job uses, which points a close may not leave out, which
 * readings are outside their limits, and the words of the follow-up task. Pure: the plant module finds the lists,
 * the tickets module refuses the close and raises the task.
 */

type Reading = Extract<PmChecklistItem, { kind: 'reading' }>;
type Readings = Readonly<Record<string, number>>;

/** The list a job uses: the plan's own when it has points, else its machine type's (ADR 0082). */
export function effectiveChecklist<T>(own: readonly T[], ofCategory: readonly T[]): T[] {
  return own.length > 0 ? [...own] : [...ofCategory];
}

export function hasMandatory(checklist: readonly PmChecklistItem[]): boolean {
  return checklist.some((item) => item.mandatory === true);
}

/** The mandatory points a report leaves out: a tick listed as not done, a reading with no value. */
export function mandatoryMissing(
  checklist: readonly PmChecklistItem[],
  report: { undone: readonly string[]; readings: Readings },
): PmChecklistItem[] {
  const undone = new Set(report.undone);
  return checklist.filter((item) => {
    if (item.mandatory !== true) return false;
    return item.kind === 'tick'
      ? undone.has(item.id)
      : typeof report.readings[item.id] !== 'number';
  });
}

/** The readings whose value is below `min` or above `max`; a reading without limits or a value is never one. */
export function outOfLimit(checklist: readonly PmChecklistItem[], readings: Readings): Reading[] {
  return checklist.filter((item): item is Reading => {
    if (item.kind !== 'reading') return false;
    const value = readings[item.id];
    if (typeof value !== 'number') return false;
    return (
      (item.min !== undefined && value < item.min) || (item.max !== undefined && value > item.max)
    );
  });
}

/** How a refusal or a task names a point: "Point 4: Backlash X", or "Point 4" for a tick without a text. */
export function pointName(item: PmChecklistItem): string {
  return item.label ? `Point ${item.point}: ${item.label}` : `Point ${item.point}`;
}

/** A reading's limits in plain words: "0.01 to 0.02 mm", "up to 0.02 mm", "at least 4 bar". */
export function limitText(item: Reading): string {
  if (item.min !== undefined && item.max !== undefined)
    return `${item.min} to ${item.max} ${item.unit}`;
  if (item.max !== undefined) return `up to ${item.max} ${item.unit}`;
  if (item.min !== undefined) return `at least ${item.min} ${item.unit}`;
  return 'no limit';
}

/** A ticket's problem holds 2,000 characters; the task's text stays well inside it. */
const TEXT_MAX = 1800;

/**
 * The problem text of the follow-up task: the job it came from, then each reading with its value and its limits.
 * A list too long for one ticket ends with how many more there are; the PM report keeps every one of them.
 */
export function followUpText(
  job: { ref: string; machineCode: string | null },
  items: readonly Reading[],
  readings: Readings,
): string {
  const where = job.machineCode ? ` on ${job.machineCode}` : '';
  const head = `PM ${job.ref}${where}: readings out of limit.`;
  const lines = items.map(
    (item) => `${item.label} ${readings[item.id]} ${item.unit} (limit ${limitText(item)})`,
  );
  const shown: string[] = [];
  for (const line of lines) {
    if (`${head} ${[...shown, line].join('; ')}`.length > TEXT_MAX) break;
    shown.push(line);
  }
  const more = lines.length - shown.length;
  return `${head} ${shown.join('; ')}${more > 0 ? `; and ${more} more` : ''}.`;
}
