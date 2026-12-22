import type { TFunction } from 'i18next';
import type { Config, Machine, Ticket } from '../../../api.js';
import { onBoard, ticketFinder } from '../../board/data.js';

/**
 * Every machine on the Live screen, as the old phone app showed it (Bhaven's review row 80): one small tile per
 * machine, grouped by segment and then by type, plain while it runs and coloured with a status word while it doesn't.
 * Built from the same open tickets and machine list as the board's columns, so the counts agree. Pure.
 */

export type FleetStatus = 'running' | 'stopped' | 'progress' | 'waiting' | 'support';
export type FleetFilter = 'all' | 'stopped' | 'progress' | 'support';
export const FLEET_FILTERS: readonly FleetFilter[] = ['all', 'stopped', 'progress', 'support'];

export interface FleetTile {
  id: string;
  code: string;
  status: FleetStatus;
  /** The ticket a tap opens; null for a running machine, which opens its machine page. */
  ticketId: string | null;
  /** "STOPPED", "IN PROGRESS", "WAITING: SPARE PART", "SUPPORT"; empty while it runs. */
  word: string;
  /** Who is on it (row 88): "Ravi, Sunil"; empty while it runs or nobody is on it. */
  people: string;
}

export interface FleetType {
  name: string;
  tiles: FleetTile[];
}

export interface FleetSegment {
  id: string;
  name: string;
  count: number;
  types: FleetType[];
}

export interface Fleet {
  counts: Record<FleetFilter, number>;
  segments: FleetSegment[];
  /** Open work requests (tickets on no machine or of kind general): the line at the foot. */
  workRequests: number;
}

const BREAKDOWN: Partial<Record<Ticket['status'], FleetStatus>> = {
  open: 'stopped',
  working: 'progress',
  waiting: 'waiting',
};

/** A machine's state from its best open ticket: a breakdown stops it until it runs again; a support call marks it. */
export function statusOf(ticket: Ticket | undefined): FleetStatus {
  if (!ticket) return 'running';
  if (ticket.kind === 'stopped' && !ticket.machineRunningAt)
    return BREAKDOWN[ticket.status] ?? 'running';
  if (ticket.kind === 'support' && ticket.status !== 'closed') return 'support';
  return 'running';
}

/** Which filter shows a tile: waiting on a spare is still a stopped machine, as in the old app. */
export function inFilter(status: FleetStatus, filter: FleetFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'stopped') return status === 'stopped' || status === 'waiting';
  return status === filter;
}

/** "VC-17", "vc17" and "VC 17" find the same machine. */
export const machineKey = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '');

function wordOf(status: FleetStatus, ticket: Ticket | undefined, config: Config, t: TFunction) {
  if (status === 'running') return '';
  if (status !== 'waiting') return t(`live.fleet.word.${status}`);
  const code = ticket?.waitReason;
  const reason = (config.lists.wait_reason ?? []).find((item) => item.code === code)?.label;
  if (!reason) return t('live.fleet.word.waiting');
  // "Waiting for spare" says it already; "Sent to vendor" needs the word.
  return /^wait/i.test(reason) ? reason : t('live.fleet.word.waitingFor', { reason });
}

const byCode = (a: FleetTile, b: FleetTile) =>
  a.code.localeCompare(b.code, 'en', { numeric: true });

function typesOf(tiles: Map<string, FleetTile[]>): FleetType[] {
  return [...tiles.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, list]) => ({ name, tiles: list.sort(byCode) }));
}

function tileOf(machine: Machine, ticket: Ticket | undefined, config: Config, t: TFunction) {
  const status = statusOf(ticket);
  return {
    id: machine.id,
    code: machine.code,
    status,
    ticketId: status === 'running' ? null : (ticket?.id ?? null),
    word: wordOf(status, ticket, config, t),
  };
}

/** The segments in the plant's order, then machines with no segment; each with its types. */
function segmentsOf(
  bySegment: Map<string, Map<string, FleetTile[]>>,
  config: Config,
  t: TFunction,
): FleetSegment[] {
  const order = [...config.segments].sort((a, b) => a.sort - b.sort);
  const known = order.filter((s) => bySegment.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  const rest = bySegment.has('') ? [{ id: '', name: t('live.fleet.otherSegment') }] : [];
  return [...known, ...rest].map(({ id, name }) => {
    const types = typesOf(bySegment.get(id) ?? new Map());
    return { id, name, count: types.reduce((n, x) => n + x.tiles.length, 0), types };
  });
}

/** The fleet from the plant's machines and open tickets. */
export function fleetOf(
  config: Config,
  open: Ticket[],
  t: TFunction,
  attending: ReadonlyMap<string, string> = new Map(),
): Fleet {
  const find = ticketFinder(open);
  const counts: Record<FleetFilter, number> = { all: 0, stopped: 0, progress: 0, support: 0 };
  const bySegment = new Map<string, Map<string, FleetTile[]>>();
  for (const machine of onBoard(config)) {
    const base = tileOf(machine, find(machine), config, t);
    const tile = { ...base, people: (base.ticketId && attending.get(base.ticketId)) || '' };
    for (const filter of FLEET_FILTERS) if (inFilter(tile.status, filter)) counts[filter] += 1;
    const segment = machine.segment_id ?? '';
    const types = bySegment.get(segment) ?? new Map<string, FleetTile[]>();
    const type = machine.category?.trim() || t('live.fleet.otherType');
    types.set(type, [...(types.get(type) ?? []), tile]);
    bySegment.set(segment, types);
  }
  const workRequests = open.filter(
    (x) => x.status !== 'closed' && (x.kind === 'general' || x.machineId === null),
  ).length;
  return { counts, segments: segmentsOf(bySegment, config, t), workRequests };
}

/** The fleet as one filter and search show it: empty types and segments drop out. */
export function shownFleet(fleet: Fleet, filter: FleetFilter, search: string): FleetSegment[] {
  const key = machineKey(search);
  const keep = (tile: FleetTile) =>
    inFilter(tile.status, filter) && (key === '' || machineKey(tile.code).includes(key));
  return fleet.segments
    .map((segment) => {
      const types = segment.types
        .map((type) => ({ ...type, tiles: type.tiles.filter(keep) }))
        .filter((type) => type.tiles.length > 0);
      return { ...segment, count: types.reduce((n, x) => n + x.tiles.length, 0), types };
    })
    .filter((segment) => segment.count > 0);
}
