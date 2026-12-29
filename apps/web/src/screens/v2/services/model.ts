import {
  groupOfKind,
  isDueKind,
  serviceEnd,
  type AssetKind,
  type AssetRegisterReply,
  type ServiceGroup,
  type ServiceTypeReply,
} from '@uptimo/shared';

/** The Services page and the machine page card, as pure rules (ADR 0343). */

const DAY_MS = 86_400_000;
const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

/** A plant day plus some days. */
export function plusDays(day: string, days: number): string {
  return new Date((dayNumber(day) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** The day a line is watched for: a test's next due day, else a contract's end. */
export const watchDay = (line: AssetRegisterReply): string | null => line.dueOn ?? line.endsOn;

/** Lines on machines that are still renewed: a not-renewing contract asks nothing more. */
const watched = (line: AssetRegisterReply): boolean =>
  line.active && line.notRenewing !== true && !(line.notes ?? '').endsWith(' · not renewing');

/** The strip at the top of the page: lines, machines, inside their reminder, expired. */
export function servicesLead(
  lines: readonly AssetRegisterReply[],
  today: string,
): { lines: number; machines: number; soon: number; late: number } {
  const live = lines.filter((line) => line.active);
  let soon = 0;
  let late = 0;
  for (const line of live.filter(watched)) {
    const day = watchDay(line);
    if (!day) continue;
    const left = dayNumber(day) - dayNumber(today);
    if (left < 0) late += 1;
    else if (left <= line.leadDays) soon += 1;
  }
  const machines = new Set(live.map((line) => line.machineId).filter(Boolean)).size;
  return { lines: live.length, machines, soon, late };
}

/** How many lines sit under each heading, and how many machines carry each type. */
export function serviceCounts(lines: readonly AssetRegisterReply[]): {
  groups: Record<ServiceGroup, number>;
  machinesOfType: Map<string, number>;
} {
  const groups: Record<ServiceGroup, number> = { amc: 0, legal: 0, calibration: 0 };
  const byType = new Map<string, Set<string>>();
  for (const line of lines.filter((l) => l.active)) {
    groups[groupOfKind(line.kind)] += 1;
    if (!line.serviceTypeId || !line.machineId) continue;
    const set = byType.get(line.serviceTypeId) ?? new Set<string>();
    set.add(line.machineId);
    byType.set(line.serviceTypeId, set);
  }
  return {
    groups,
    machinesOfType: new Map([...byType].map(([id, set]) => [id, set.size])),
  };
}

/** The company's types under one heading, switched-off ones last. */
export const typesOfGroup = (
  types: readonly ServiceTypeReply[],
  group: ServiceGroup,
): ServiceTypeReply[] =>
  types
    .filter((type) => groupOfKind(type.kind) === group)
    .sort((a, b) => Number(b.active) - Number(a.active));

/** What the line form holds while a person fills it in. */
export interface LineDraft {
  group: ServiceGroup;
  serviceTypeId: string;
  startsOn: string;
  months: string;
  vendor: string;
  reference: string;
  notRenewing: boolean;
  machineIds: string[];
}

/** The tenures the form offers as one press; anything else is "Other". */
export const MONTH_CHOICES = ['12', '24', '36'] as const;

/** A new line on one machine: AMC and warranty, today, 12 months. */
export const newDraft = (machineId: string, today: string): LineDraft => ({
  group: 'amc',
  serviceTypeId: '',
  startsOn: today,
  months: '12',
  vendor: '',
  reference: '',
  notRenewing: false,
  machineIds: [machineId],
});

/** Months a stored line runs: its own, else what its dates give, else the type's. */
function monthsOf(line: AssetRegisterReply, type: ServiceTypeReply | undefined): string {
  if (line.months) return String(line.months);
  return type?.months ? String(type.months) : '12';
}

/** The form opened on a line to change it. */
export const draftOfLine = (
  line: AssetRegisterReply,
  type: ServiceTypeReply | undefined,
  machineIds: string[],
): LineDraft => ({
  group: groupOfKind(line.kind),
  serviceTypeId: line.serviceTypeId ?? '',
  startsOn: line.startsOn ?? '',
  months: monthsOf(line, type),
  vendor: line.vendor ?? '',
  reference: line.reference ?? '',
  notRenewing: line.notRenewing === true,
  machineIds,
});

/**
 * Renewing a line moves its start on: a contract starts again the day after it ends, a test or a calibration is
 * recorded as done today. The line is changed in place, so its reminder clears; the audit keeps the old dates.
 */
export function renewDraft(draft: LineDraft, line: AssetRegisterReply, today: string): LineDraft {
  const due = isDueKind(line.kind);
  const start = due || !line.endsOn ? today : plusDays(line.endsOn, 1);
  return { ...draft, startsOn: start, notRenewing: false };
}

/** The day the draft ends or falls due, as the server will store it; null until start and months are filled. */
export function draftEnd(draft: LineDraft, kind: AssetKind | null): string | null {
  const months = Number(draft.months);
  if (!draft.startsOn || !Number.isInteger(months) || months < 1) return null;
  return serviceEnd(draft.startsOn, months, kind !== null && isDueKind(kind));
}

/** Whether the draft can be saved: a type, a start, whole months and a machine. */
export const draftReady = (draft: LineDraft): boolean =>
  draft.serviceTypeId !== '' &&
  draft.startsOn !== '' &&
  Number.isInteger(Number(draft.months)) &&
  Number(draft.months) >= 1 &&
  draft.machineIds.length > 0;

/** The lines saved with this one as one contract, this one first. */
export function contractOf(
  line: AssetRegisterReply,
  lines: readonly AssetRegisterReply[],
): AssetRegisterReply[] {
  if (!line.contractId) return [line];
  return [line, ...lines.filter((l) => l.id !== line.id && l.contractId === line.contractId)];
}

/** The body the server takes for the draft's fields (no machines, no scope). */
export const draftFields = (draft: LineDraft) => ({
  serviceTypeId: draft.serviceTypeId,
  startsOn: draft.startsOn,
  months: Number(draft.months),
  vendor: draft.vendor.trim() || null,
  reference: draft.reference.trim() || null,
  notRenewing: draft.notRenewing,
});
