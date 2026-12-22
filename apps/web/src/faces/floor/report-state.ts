import { useQueryClient } from '@tanstack/react-query';
import { isBreakdownChannel } from '@uptimo/shared/channel';
import { useEffect, useState } from 'react';
import {
  ApiError,
  listTickets,
  raiseTicket,
  type Group,
  type Machine,
  type RaiseTicketBody,
  type Ticket,
} from '../../api.js';
import { currentWho, idempotencyKey, useCommand } from '../../data/index.js';
import {
  forgetKeptReport,
  keepReport,
  keptReportFor,
  keyFor,
  refusalEndsKeeping,
  type KeptReport,
} from './kept-report.js';
import type { SpokenText } from '../../ui/v2/speak-field.js';
import { machineByCode } from './machines.js';
import { rememberRecent, type FloorData } from './use-floor.js';

const OPEN: Ticket['status'][] = ['open', 'working', 'waiting'];

/** The open breakdown on a machine after a conflict: a planned PM job or a task is not what the raise collided with. */
async function openTicketOn(machineId: string): Promise<Ticket | undefined> {
  const items = (await listTickets({ machineId, status: OPEN, limit: 10 })).items;
  return items.find((ticket) => isBreakdownChannel(ticket.raisedChannel));
}

/** After a raise: the live state and the ticket lists are read again. */
function useRefresh(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['state'] }),
      queryClient.invalidateQueries({ queryKey: ['tickets'] }),
    ]);
  };
}

/** The problem box and, beside it, the person's own words when some of it was spoken in another language. */
function useProblemText(kept: KeptReport | null) {
  const [spoken, setSpoken] = useState(() => ({
    problem: kept?.body.problem ?? '',
    problemLang: kept?.body.problemLang ?? '',
  }));
  return {
    spoken,
    problem: spoken.problem,
    /** Typing keeps the spoken words (the person is correcting the text); a blank box drops them. */
    setProblem: (text: string) =>
      setSpoken((old) => ({
        problem: text,
        problemLang: text.trim() === '' ? '' : old.problemLang,
      })),
    /** A quick chip replaces the whole problem, so nothing spoken belongs to it any more. */
    pickChip: (label: string) => setSpoken({ problem: label, problemLang: '' }),
    addSpoken: (said: SpokenText) => setSpoken((old) => addSpokenText(old, said)),
  };
}

/**
 * The report in progress. A stopped report on a machine whose open ticket is `support` upgrades that
 * ticket; a send answered "already open" (409, also the race loser) opens the existing ticket.
 */
export function useReport(data: FloorData, deepLink: string | null) {
  const refresh = useRefresh();
  const command = useCommand();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<Group | null>(null);
  const kept = useKept(data, deepLink);
  const [machine, setMachine] = useState(() => firstMachine(data, kept, deepLink));
  const [kind, setKind] = useState<'stopped' | 'support'>(
    kept?.body.kind === 'support' ? 'support' : 'stopped',
  );
  const { spoken, problem, setProblem, pickChip, addSpoken } = useProblemText(kept);
  const [startNow, setStartNow] = useState(kept?.body.startNow ?? false);
  const [sheet, setSheet] = useState<Ticket | null>(null);
  const [sent, setSent] = useState<Ticket | null>(null);
  const existing = machine ? data.open.get(machine.id) : undefined;
  const supportTicket = existing?.kind === 'support' ? existing : undefined;
  const upgrade = Boolean(supportTicket) && kind === 'stopped';

  /** An open breakdown opens its ticket; a free machine or a support ticket goes on to Step 2. */
  function pick(m: Machine, next: () => void): void {
    const open = data.open.get(m.id);
    if (open && open.kind !== 'support') return setSheet(open);
    setMachine(m);
    setKind('stopped');
    next();
  }

  async function upgradeSupport(ticket: Ticket): Promise<void> {
    const ok = await command.run(ticket.id, 'upgrade-kind', {});
    if (!ok) throw new Error(command.error ?? 'upgrade-kind failed');
    setSent({ ...ticket, kind: 'stopped' });
  }

  async function send(): Promise<void | false> {
    if (!machine) return false;
    if (upgrade && supportTicket) return upgradeSupport(supportTicket);
    try {
      const fields = {
        kind,
        machineId: machine.id,
        problem,
        ...problemLangField(spoken.problemLang),
      };
      const body = raiseBody(fields, data.maintenance, startNow);
      const { ticket } = await raiseKept(body, kept);
      rememberRecent(machine.id);
      setSent(ticket);
      await refresh();
    } catch (error) {
      const open = error instanceof ApiError && error.code === 'conflict';
      const found = open ? await openTicketOn(machine.id) : undefined;
      if (!found) throw error;
      setSheet(found);
      return false;
    }
  }

  return {
    ...{ query, setQuery, group, setGroup, machine, setMachine, kind, setKind },
    ...{ problem, setProblem, pickChip, addSpoken, startNow, setStartNow, sheet, setSheet, sent },
    ...{ existing, supportTicket, upgrade, pick, send, keptAt: keptAtOf(kept) },
  };
}
export type ReportState = ReturnType<typeof useReport>;

function machineOf(data: FloorData, id: string | undefined): Machine | undefined {
  return data.config.machines.find((m) => m.id === id);
}

/** When the kept report was typed, for its note. */
function keptAtOf(kept: KeptReport | null): string | null {
  return kept ? new Date(kept.at).toISOString() : null;
}

/** The machine the flow opens on: the kept report's, else the deep link's, else none (Step 1). */
function firstMachine(
  data: FloorData,
  kept: KeptReport | null,
  deepLink: string | null,
): Machine | null {
  const linked = deepLink ? machineByCode(data.config.machines, deepLink) : undefined;
  return machineOf(data, kept?.body.machineId) ?? linked ?? null;
}

/** The kept report this flow opens with; shown once, so leaving it unsent lets it go (a new send keeps it again). */
function useKept(data: FloorData, deepLink: string | null): KeptReport | null {
  const [kept] = useState(() => keptToShow(data, deepLink));
  useEffect(() => {
    if (kept) forgetKeptReport();
  }, [kept]);
  return kept;
}

/** The raise, kept on the phone until the server answers: a 401 leaves it for after sign-in, any other answer ends it. */
async function raiseKept(
  body: RaiseTicketBody,
  kept: KeptReport | null,
): Promise<{ ticket: Ticket }> {
  const key = keyFor(kept, body, idempotencyKey);
  const who = currentWho();
  if (who) keepReport({ who, body, key, at: Date.now() });
  try {
    const reply = await raiseTicket(body, key);
    forgetKeptReport();
    return reply;
  } catch (error) {
    if (refusalEndsKeeping(error)) forgetKeptReport();
    throw error;
  }
}

/** A report the sign-in ending cut off, for this same person, on a machine still in the plant; a deep link wins. */
function keptToShow(data: FloorData, deepLink: string | null): KeptReport | null {
  if (deepLink) return null;
  const kept = keptReportFor(currentWho(), Date.now());
  return kept && machineOf(data, kept.body.machineId) && kept.body.kind !== 'general' ? kept : null;
}

/** Only maintenance may start work while raising; everyone else always sends false. */
export function startsNow(maintenance: boolean, checked: boolean): boolean {
  return maintenance && checked;
}

/** The raise body: the problem trimmed, and start-now only ever true for maintenance. */
export function raiseBody<T extends { problem: string }>(
  fields: T,
  maintenance: boolean,
  checked: boolean,
) {
  return { ...fields, problem: fields.problem.trim(), startNow: startsNow(maintenance, checked) };
}

/** What "Use this" adds: the checked text after what is already in the box, and the person's own words beside it. */
export function addSpokenText(
  old: { problem: string; problemLang: string },
  said: SpokenText,
): { problem: string; problemLang: string } {
  const join = (a: string, b: string | null) =>
    [a.trim(), (b ?? '').trim()].filter(Boolean).join(' ');
  return {
    problem: join(old.problem, said.text),
    // The floor card shows these words, so what was typed before the first spoken phrase stays in front of it.
    problemLang:
      said.original === null
        ? old.problemLang && join(old.problemLang, said.text)
        : join(old.problemLang || old.problem, said.original),
  };
}

/** The raise body's `problemLang`: the person's own words, only when something was spoken in another language. */
export function problemLangField(problemLang: string): { problemLang?: string } {
  const words = problemLang.trim();
  return words === '' ? {} : { problemLang: words };
}
