import { DEFAULT_PROFILE, type AnalyticsProfile } from '@uptimo/shared';
import type { ListSeed, MachineSeed, PersonSeed, SeedResult } from './cosmos-data.js';
import type { MappedPmPlan } from './pm-plans.js';
import { PM_FORMS, type PmFormCode } from './pm-forms.js';

/**
 * The demo company: an invented plant for showing Argus to a prospect. Nothing here comes from a customer.
 *
 * Everything is drawn from one fixed seed and the day it is built for, so the same day always gives the same plant,
 * the same people and the same twelve months of breakdowns. The breakdowns are log rows in the shape of the cutover
 * workbook's phone rows, so they load through the importer like a real plant's history, with response and repair
 * minutes on every ticket.
 */

export const DEMO_SLUG = 'demo';
export const DEMO_NAME = 'Demo Precision Works';
/**
 * A prospect's trial is a copy of the demo company beside it (infra/DEMO.md, "Prospect trials"). Its `tenant.plan` is this prefix and the last
 * plant day its logins work, `trial:2026-12-25`: the tenant row is the owner's alone, so nobody signed in can move it.
 */
export const TRIAL_PLAN = 'trial:';
export const DEMO_TIME_ZONE = 'Asia/Kolkata';
export const SEED = 20261214;
/**
 * The demo's analytics profile: the product defaults, with a lost machine hour valued at ₹1,000 (Bhaven, 30 Dec) so
 * the money screens, brochure and website show the same invented figures. Real companies keep the product default.
 */
export const DEMO_PROFILE: AnalyticsProfile = Object.freeze({
  ...DEFAULT_PROFILE,
  mmThroughput: 1000,
});
const DAY_MS = 86_400_000;

/** A small fixed-seed generator (mulberry32): the same numbers on every machine and every run. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Dice {
  next: () => number;
  whole: (from: number, to: number) => number;
  pick: <T>(items: readonly T[]) => T;
}

export function dice(seed: number): Dice {
  const next = generator(seed);
  const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1));
  return { next, whole, pick: (items) => items[whole(0, items.length - 1)] as (typeof items)[0] };
}

export const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
export const dayPlus = (isoDay: string, days: number): string =>
  new Date(Date.parse(`${isoDay}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

interface Fleet {
  prefix: string;
  count: number;
  segment: string;
  category: string;
  cell: string;
  location: string;
  pmDays: number;
  /** The plant's PM form for this type (pm-forms.json, ADR 0275); a type the plant has no form for has none. */
  form?: PmFormCode;
}

const FLEETS: readonly Fleet[] = [
  {
    prefix: 'TC',
    count: 14,
    segment: 'CNC',
    category: 'CNC turning centre',
    cell: 'Cell A',
    location: 'Bay 1',
    pmDays: 90,
    form: 'TC',
  },
  {
    prefix: 'VC',
    count: 10,
    segment: 'CNC',
    category: 'Vertical machining centre',
    cell: 'Cell B',
    location: 'Bay 1',
    pmDays: 90,
    form: 'VC',
  },
  {
    prefix: 'HC',
    count: 2,
    segment: 'CNC',
    category: 'Horizontal machining centre',
    cell: 'Cell B',
    location: 'Bay 1',
    pmDays: 90,
    form: 'HMC',
  },
  {
    prefix: 'LT',
    count: 2,
    segment: 'Conventional',
    category: 'Lathe',
    cell: 'Cell C',
    location: 'Bay 2',
    pmDays: 180,
  },
  {
    prefix: 'GR',
    count: 2,
    segment: 'Conventional',
    category: 'Grinder',
    cell: 'Cell C',
    location: 'Bay 2',
    pmDays: 180,
    form: 'GRD',
  },
  {
    prefix: 'WS',
    count: 2,
    segment: 'Process',
    category: 'Washing machine',
    cell: 'Cell D',
    location: 'Bay 2',
    pmDays: 60,
  },
  {
    prefix: 'CP',
    count: 3,
    segment: 'Utility',
    category: 'Air compressor',
    cell: 'Utilities',
    location: 'Utility yard',
    pmDays: 30,
  },
  {
    prefix: 'DG',
    count: 1,
    segment: 'DG',
    category: 'Diesel generator',
    cell: 'Utilities',
    location: 'Utility yard',
    pmDays: 30,
  },
];

/**
 * How big a plant to build: `1` is the demo (36 machines). A load-test plant passes a larger size (`pnpm load:plant`:
 * about Cosmos's 196 machines); every fleet grows by the same factor, so the mix of machine kinds stays the demo's.
 */
export const fleetSize = (fleet: { count: number }, times = 1): number =>
  Math.max(1, Math.round(fleet.count * times));

function fleetMachines(fleet: Fleet, roll: Dice, times: number): MachineSeed[] {
  return Array.from({ length: fleetSize(fleet, times) }, (_, i) => {
    const year = roll.whole(2012, 2024);
    return {
      code: `${fleet.prefix}-${pad(i + 1)}`,
      segment: fleet.segment,
      category: fleet.category,
      make: `Maker ${roll.pick(['A', 'B', 'C', 'D'])}`,
      model: `${fleet.prefix}${roll.whole(2, 9)}00`,
      serial: `DM${year}${pad(roll.whole(1, 9999), 4)}`,
      controller: fleet.segment === 'CNC' ? `Control ${roll.pick(['X', 'Y'])}` : null,
      controllerModel: null,
      controllerSerial: null,
      year,
      purchasedOn: `${year}-${pad(roll.whole(1, 12))}-01`,
      powerKw: roll.whole(5, 40),
      location: fleet.location,
      cell: fleet.cell,
      assetCode: `DPW-${fleet.prefix}-${pad(i + 1)}`,
      capacityKva: fleet.segment === 'DG' ? 500 : null,
    };
  });
}

/** The demo's own fleet: the size every factor is taken from. */
export const DEMO_MACHINES = FLEETS.reduce((n, fleet) => n + fleet.count, 0);

export function demoMachines(times = 1): MachineSeed[] {
  const roll = dice(SEED);
  return FLEETS.flatMap((fleet) => fleetMachines(fleet, roll, times));
}

type Row = [
  name: string,
  username: string,
  role: string,
  team: string,
  title: string,
  shift: string | null,
];

/** Invented people. The first maintenance names are the crew the breakdowns are spread over. */
const PEOPLE: readonly Row[] = [
  ['Tarak P', 'tarak', 'head', 'maintenance', 'Maintenance head', '1'],
  ['Navya S', 'navya', 'supervisor', 'maintenance', 'Maintenance supervisor', '1'],
  ['Ojas M', 'ojas', 'technician', 'maintenance', 'Electrician', '1'],
  ['Zubin K', 'zubin', 'technician', 'maintenance', 'Fitter', '1'],
  ['Ivaan D', 'ivaan', 'technician', 'maintenance', 'Electrician', '1'],
  ['Kairav R', 'kairav', 'technician', 'maintenance', 'Fitter', '1'],
  ['Lakshit B', 'lakshit', 'technician', 'maintenance', 'Electrician', '2'],
  ['Reyansh G', 'reyansh', 'technician', 'maintenance', 'Fitter', '2'],
  ['Shaurya N', 'shaurya', 'technician', 'maintenance', 'Fitter', '2'],
  ['Vihaan T', 'vihaan', 'supervisor', 'production', 'Production supervisor', '1'],
  ['Aarush C', 'aarush', 'operator', 'production', 'Operator', '1'],
  ['Darsh V', 'darsh', 'operator', 'production', 'Operator', '1'],
  ['Eshan J', 'eshan', 'operator', 'production', 'Setter', '1'],
  ['Hridaan L', 'hridaan', 'operator', 'production', 'Operator', '2'],
  ['Kiaan F', 'kiaan', 'operator', 'production', 'Operator', '2'],
  ['Nirvaan H', 'nirvaan', 'operator', 'production', 'Setter', '2'],
  ['Saanvi W', 'saanvi', 'plant_head', 'production', 'Plant head', null],
  ['Demo Admin', 'admin', 'admin', 'maintenance', 'Administrator', null],
  ['Shop Floor Board', 'board', 'board', 'production', 'Live board', null],
];
/** The floor's one phone, used by every operator: it asks who is using it, as a plant's own shared phones do. */
export const DEMO_FLOOR_PHONE = { username: 'floor', role: 'operator' } as const;

/** The technicians rostered on a shift, by the roster itself. */
export const crewOn = (shift: string): string[] =>
  PEOPLE.filter(([, , role, , , on]) => role === 'technician' && on === shift).map(
    ([name]) => name,
  );

export function demoPeople(): { people: PersonSeed[]; teamShifts: Record<string, string> } {
  const people = PEOPLE.map(([name, username, role, team, title, shift]) => ({
    name,
    team,
    title,
    phone: null,
    defaultShift: shift,
    login: { username, role },
  }));
  const teamShifts = Object.fromEntries(
    PEOPLE.filter(([, , , team, , shift]) => team === 'maintenance' && shift !== null).map(
      ([name, , , , , shift]) => [name, shift as string],
    ),
  );
  return { people, teamShifts };
}

// PM is the plant's code for preventive maintenance: a visit's report carries it, so no figure counts it as a breakdown.
const MAINT_CODES = ['E', 'M', 'AX', 'SP', 'ATC', 'LB', 'CON', 'HY', 'PNU', 'MIS', 'PM'];
const WAIT_REASONS = [
  'Waiting for spare',
  'Sent to vendor for repair',
  'Waiting for approval / PO',
  'Other',
];
const BY_LIST: Record<string, readonly string[]> = {
  work_type: ['Electrical', 'Plumbing / water', 'Air line', 'Fabrication / welding', 'Other'],
  quick_problem: [
    'Not starting',
    'Unusual noise',
    'Alarm on screen',
    'Coolant problem',
    'Oil leak',
    'Tool problem',
  ],
  breakdown_category: ['E', 'M', 'E/M', 'PM'],
  observed_by: ['Operator', 'Setter', 'Supervisor', 'Engineer'],
  location: [...new Set(FLEETS.map((fleet) => fleet.location))],
  cell: [...new Set(FLEETS.map((fleet) => fleet.cell))],
  task_reason: ['Waiting for spare', 'Waiting for vendor', 'Needs a planned stop', 'Other'],
  // The factory setup Add machine picks a DG set's capacity from (ADR 0227).
  machine_capacity: ['250 KVA', '500 KVA', '750 KVA'],
};

/** The factory setup's machine categories, each under its register (ADR 0227), so a prospect's Add machine has them. */
const CATEGORIES: ListSeed[] = [
  ...new Map(FLEETS.map((fleet) => [fleet.category, fleet.segment])).entries(),
].map(([category, segment]) => ({
  list: 'machine_category',
  code: category.toLowerCase().slice(0, 40),
  label: category,
  active: true,
  tag: segment,
}));

export function demoLists(): ListSeed[] {
  const plain = (list: string, code: string): ListSeed => ({
    list,
    code,
    label: code,
    active: true,
  });
  return [
    ...MAINT_CODES.map((code) => plain('maint_code', code)),
    ...WAIT_REASONS.map((label) => ({
      list: 'wait_reason',
      code: label.toLowerCase().slice(0, 40),
      label,
      active: true,
      isVendor: label === 'Sent to vendor for repair',
      pausesSla: label !== 'Other' && label !== 'Waiting for approval / PO',
    })),
    ...Object.entries(BY_LIST).flatMap(([list, codes]) => codes.map((code) => plain(list, code))),
    ...CATEGORIES,
  ];
}

export const DEMO_SHIFTS: SeedResult['shifts'] = [
  { code: '1', name: 'Shift 1', startsAt: '08:00', endsAt: '18:30', crossesMidnight: false },
  { code: '2', name: 'Shift 2', startsAt: '18:29', endsAt: '05:00', crossesMidnight: true },
];

/** The plant's own form for a type (ADR 0275); a type it has none for gets twelve numbered points to tick. */
function checklistOf(fleet: Fleet): MappedPmPlan['checklist'] {
  if (fleet.form) return PM_FORMS[fleet.form].items;
  return Array.from({ length: 12 }, (_unused, point) => ({
    id: String(point + 1),
    kind: 'tick' as const,
    point: point + 1,
  }));
}

/** One PM plan per machine. The last visit is spread so that a few plans are due and a few are late on any day. */
export function demoPmPlans(asOf: string, times = 1): MappedPmPlan[] {
  const roll = dice(SEED + 1);
  return FLEETS.flatMap((fleet) =>
    Array.from({ length: fleetSize(fleet, times) }, (_, i) => {
      const lastDoneOn = dayPlus(asOf, -roll.whole(1, fleet.pmDays + 12));
      return {
        machineId: `${fleet.prefix}-${pad(i + 1)}`,
        title: `${fleet.category} preventive maintenance`,
        intervalDays: fleet.pmDays,
        lastDoneOn,
        anchorOn: lastDoneOn,
        checklist: checklistOf(fleet),
      };
    }),
  );
}

export function demoPlant(asOf: string, times = 1): SeedResult {
  const { people, teamShifts } = demoPeople();
  const machines = demoMachines(times);
  const pmPlans = demoPmPlans(asOf, times);
  return {
    machines,
    pmPlans,
    assetRegisters: [],
    people,
    lists: demoLists(),
    shifts: DEMO_SHIFTS,
    teamShifts,
    glossaryTerms: [],
    counts: { machines: machines.length, people: people.length, pmPlans: pmPlans.length },
    conflicts: [],
  };
}
