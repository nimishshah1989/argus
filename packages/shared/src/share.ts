/**
 * WhatsApp share text (SPEC 1.8): one pure function produces the short and full ticket messages.
 * No DOM and no i18n here — callers pass the tenant config (time zone, machines, name).
 */
import { workedLine } from './work-clock.js';
import {
  cutHistory,
  historyLineText,
  shareDuration as duration,
  shareTimestamp as timestamp,
  type HistoryLine,
} from './ticket-history.js';

export type ShareMode = 'short' | 'full';

export interface ShareMachine {
  id?: string;
  code: string;
  category?: string | null;
  cell?: string | null;
}

export interface ShareFigures {
  responseMin: number | null;
  activeMin: number;
  waitMin: number;
  downAccMin?: number;
  downtimeMin: number | null;
  repairMin: number;
}

export interface ShareTicket {
  ref: string;
  kind: 'stopped' | 'support' | 'general';
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  problem: string;
  machineId?: string | null;
  machineSnapshot?: {
    code?: string | null;
    category?: string | null;
    cell?: string | null;
  } | null;
  location?: string | null;
  workType?: string | null;
  urgent?: boolean;
  handedOver?: boolean;
  reportedAt?: string | null;
  startedAt?: string | null;
  closedAt?: string | null;
  figures?: ShareFigures | null;
}

/** The whole story for the full message (Bhaven's note D1): what the ticket page shows, in the other app's shape. */
export interface ShareStory {
  history: HistoryLine[];
  /** Everyone who worked on it: name, role words and their minutes. */
  people?: { name: string; role?: string | null; minutes: number; ranOn?: boolean }[];
  /** The breakdown report once filed, as label and value. */
  report?: { label: string; value: string | null | undefined }[];
  /** The time the message is written. */
  now?: string;
}

export interface ShareConfig {
  tenantName?: string;
  timeZone?: string;
  machines?: ShareMachine[];
  story?: ShareStory;
}

/** WhatsApp cuts a very long message; the other app kept to this many characters. */
const MAX_FULL = 3500;

function machineFor(ticket: ShareTicket, config: ShareConfig): ShareMachine | null {
  const snapshot: NonNullable<ShareTicket['machineSnapshot']> = ticket.machineSnapshot ?? {};
  const fromConfig: ShareMachine = config.machines?.find(
    (machine) => machine.id === ticket.machineId,
  ) ?? { code: '' };
  const code = snapshot.code || fromConfig.code;
  if (!code) return null;
  return {
    code,
    category: snapshot.category ?? fromConfig.category ?? null,
    cell: snapshot.cell ?? fromConfig.cell ?? null,
  };
}

/** `VC-17 (VMC, Cell A)` for a machine, `Cell B (Housekeeping)` for a work request. */
function whereText(ticket: ShareTicket, config: ShareConfig): string | null {
  if (ticket.kind === 'general') {
    const location = ticket.location ?? '';
    const workType = ticket.workType ?? '';
    if (location && workType) return `${location} (${workType})`;
    return location || workType || null;
  }
  const machine = machineFor(ticket, config);
  if (!machine) return null;
  const details = [machine.category, machine.cell].filter(Boolean).join(', ');
  return details ? `${machine.code} (${details})` : machine.code;
}

function statusLabel(ticket: ShareTicket): string {
  if (ticket.status === 'cancelled') return 'CANCELLED';
  if (ticket.status === 'closed') return 'CLOSED';
  if (ticket.status === 'open' && ticket.handedOver) {
    return 'TRANSFERRED, WAITING TO BE PICKED UP';
  }
  if (ticket.status === 'working') return 'IN PROGRESS';
  if (ticket.status === 'waiting') return 'WAITING';
  if (ticket.kind === 'general') return ticket.urgent ? 'WORK REQUEST (URGENT)' : 'WORK REQUEST';
  if (ticket.kind === 'support') return 'NEEDS SUPPORT';
  return 'MACHINE STOPPED';
}

function shortText(ticket: ShareTicket, config: ShareConfig): string {
  const where = whereText(ticket, config);
  const head = `${ticket.ref || 'Ticket'} · ${statusLabel(ticket)}${where ? `: ${where}` : ''}`;
  return `${head}\n${ticket.problem?.trim() || '(no problem text)'}`;
}

function timeLines(ticket: ShareTicket, timeZone?: string): string[] {
  const rows: [string, string | null | undefined][] = [
    ['Reported', ticket.reportedAt],
    ['Started', ticket.startedAt],
    ['Closed', ticket.closedAt],
  ];
  return rows.flatMap(([label, iso]) => {
    const value = timestamp(iso, timeZone);
    return value ? [`${label}: ${value}`] : [];
  });
}

function figureLines(
  figures: ShareFigures | null | undefined,
  kind: ShareTicket['kind'],
): string[] {
  if (!figures) return [];
  const lines: string[] = [];
  if (figures.responseMin != null) lines.push(`Response: ${duration(figures.responseMin)}`);
  if (figures.activeMin > 0) lines.push(`Hands-on: ${duration(figures.activeMin)}`);
  if (figures.waitMin > 0) lines.push(`Waiting: ${duration(figures.waitMin)}`);
  const downtime = kind === 'stopped' ? (figures.downtimeMin ?? figures.downAccMin ?? null) : null;
  if (downtime != null) lines.push(`Downtime: ${duration(downtime)}`);
  if (figures.repairMin > 0) lines.push(`Repair: ${duration(figures.repairMin)}`);
  return lines;
}

/** The report, who worked and every step, each part after a blank line, as the other app wrote them. */
function storyLines(story: ShareStory, timeZone?: string): string[] {
  const lines: string[] = [];
  const report = (story.report ?? []).filter((row) => row.value && row.value.trim());
  if (report.length)
    lines.push('', '*Report*', ...report.map((row) => `${row.label}: ${row.value}`));
  const people = story.people ?? [];
  if (people.length) {
    // One person per line when a clock ran on: the note has a comma of its own.
    const who = people.map((p) => workedLine(p, duration));
    lines.push('', `Who worked: ${who.join(people.some((p) => p.ranOn) ? '; ' : ', ')}`);
  }
  if (story.history.length) {
    const steps = story.history.map((line) => `• ${historyLineText(line)}`);
    lines.push('', '*History*', ...cutHistory(steps));
  }
  const now = timestamp(story.now, timeZone);
  if (now) lines.push('', `As of ${now}`);
  return lines;
}

function fullText(ticket: ShareTicket, config: ShareConfig): string {
  const lines = [
    shortText(ticket, config),
    ...timeLines(ticket, config.timeZone),
    ...figureLines(ticket.figures, ticket.kind),
    ...(config.story ? storyLines(config.story, config.timeZone) : []),
  ];
  if (config.tenantName) lines.push(`— ${config.tenantName}`);
  const text = lines.join('\n');
  return text.length > MAX_FULL ? `${text.slice(0, MAX_FULL - 20)}\n…` : text;
}

/** The short or full WhatsApp text for a ticket. */
export function shareText(
  ticket: ShareTicket,
  config: ShareConfig = {},
  mode: ShareMode = 'short',
): string {
  return mode === 'full' ? fullText(ticket, config) : shortText(ticket, config);
}

/** The click-to-chat link with the text encoded for WhatsApp. */
export function waMeUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
