import {
  SETUP_STEPS,
  isSetupTemplateStep,
  type SetupPreview,
  type SetupProgress,
  type SetupRow,
  type SetupStep,
} from '@uptimo/shared/setup';

/** One card of the checklist. */
export interface StepCard {
  step: SetupStep;
  /** Its number on the page, from 1. */
  n: number;
  /** A step with a template shows its count; a step without one is a link to its own page. */
  template: boolean;
  count: number | null;
  lastLoadedAt: string | null;
  /** The settings page that lists what this step holds. */
  href: string;
}

/** Where each step's rows are listed and edited one by one. */
const PAGE: Record<SetupStep, string> = {
  company: '/settings/company',
  segments: '/settings/groups',
  groups: '/settings/groups',
  machines: '/settings/machines',
  shifts: '/settings/shifts',
  people: '/settings/people',
  access: '/settings/access',
  'pm-plans': '/settings/pm-plans',
  glossary: '/settings/glossary',
  'pm-checklists': '/settings/pm-types',
  services: '/settings/registers',
  lists: '/settings/lists',
  'pm-types': '/settings/pm-types',
  'service-types': '/settings/registers',
  'duty-roster': '/settings/roster',
  logins: '/settings/people',
  sla: '/desk/settings',
  'escalation-ladder': '/settings/ladder',
  figures: '/settings/analytics-profile',
};

/** The settings page that lists a step's rows. */
export const pageOf = (step: SetupStep): string => PAGE[step];

/** The checklist in its fixed order, with what the server counted; a step the reply does not name has nothing yet. */
export function stepCards(progress: Pick<SetupProgress, 'steps'> | undefined): StepCard[] {
  const byStep = new Map(progress?.steps.map((s) => [s.step, s]));
  return SETUP_STEPS.map((step, index) => ({
    step,
    n: index + 1,
    template: isSetupTemplateStep(step),
    count: byStep.get(step)?.count ?? null,
    lastLoadedAt: byStep.get(step)?.lastLoadedAt ?? null,
    href: PAGE[step],
  }));
}

/** How far the plant is: the lists that hold something, and the first one that holds nothing. */
export function setupLead(cards: readonly StepCard[]): {
  done: number;
  total: number;
  next: SetupStep | null;
} {
  const lists = cards.filter((card) => card.template);
  const empty = lists.filter((card) => !card.count);
  return { done: lists.length - empty.length, total: lists.length, next: empty[0]?.step ?? null };
}

/** The rows a person must act on come first; inside each kind the file's own order is kept. */
export function previewRows(preview: SetupPreview): SetupRow[] {
  const rank = (row: SetupRow): number => (row.state === 'error' ? 0 : 1);
  return [...preview.rows].sort((a, b) => rank(a) - rank(b) || a.row - b.row);
}

/** How many rows pressing Load would write. */
export const loadable = (preview: SetupPreview): number =>
  preview.counts.new + preview.counts.change;

/** A document's rows carry the page they were read from; a spreadsheet's rows carry none. */
export const fromDocument = (preview: SetupPreview): boolean =>
  preview.rows.some((row) => row.page !== null);

/** How often the screen asks whether a document has been read, and for how long before it stops asking. */
export const READ_POLL_MS = 2000;
export const READ_WAIT_MS = 11 * 60_000;
