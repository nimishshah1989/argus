import { fitOf, type Fit, type Part } from '@uptimo/domain/capacity';
import {
  modelKey,
  type CapacityMachine,
  type CapacityReply,
  type MachineModel,
  type Size,
  type SpecKey,
} from '@uptimo/shared/machine-specs';
import type { FigureData } from '../../../ui/v2/figure-tile.js';

/** The screen's own reading of the capacity reply (ADR 0280): pure, so the page draws and the tests read one answer. */

type T = (key: string, values?: Record<string, string | number>) => string;

const n = (value: number): string => Math.round(value).toLocaleString('en-IN');

/** A size in the reader's words: travel and load on a table, diameter and length turning. */
export function sizeLabel(size: Size, t: T): string {
  if (size.envelope === 'table')
    return size.height === null
      ? t('capacity.size.table', { x: n(size.x), y: n(size.y), load: n(size.load) })
      : t('capacity.size.tableHeight', {
          x: n(size.x),
          y: n(size.y),
          height: n(size.height),
          load: n(size.load),
        });
  return size.weight === null
    ? t('capacity.size.turning', { diameter: n(size.diameter), length: n(size.length) })
    : t('capacity.size.turningWeight', {
        diameter: n(size.diameter),
        length: n(size.length),
        weight: n(size.weight),
      });
}

/** A size is thin when one or two machines of its kind can take it. */
export const THIN = 2;

export interface Summary {
  withSpecs: number;
  all: number;
  thin: number;
  alone: number;
  lostHours: number;
  availableHours: number;
}

export function summaryOf(reply: CapacityReply): Summary {
  const sized = new Set(reply.steps.flatMap((s) => s.machineIds));
  const lost = reply.steps.reduce((sum, s) => sum + s.breakdownHours + s.pmHours, 0);
  return {
    withSpecs: sized.size,
    all: reply.machines.length,
    thin: reply.steps.filter((s) => s.ableIds.length <= THIN).length,
    alone: reply.stopped.filter((s) => s.backupIds !== null && s.backupIds.length === 0).length,
    lostHours: Math.round(lost * 10) / 10,
    availableHours: Math.round(reply.steps.reduce((sum, s) => sum + s.availableHours, 0)),
  };
}

/** The share of hours lost, one decimal, or null with no hours to lose. */
export function lostShare(lost: number, available: number): number | null {
  return available > 0 ? Math.round((lost / available) * 1000) / 10 : null;
}

/** The specs a model needs before it has a size. */
export function missingCore(model: MachineModel): SpecKey[] {
  const has = (key: SpecKey) => model.specs[key] !== undefined;
  if (model.envelope === 'table')
    return (['xTravel', 'yTravel', 'tableLoad'] as const).filter((key) => !has(key));
  const missing: SpecKey[] = [];
  if (!has('turningDiameter') && !has('swingDiameter')) missing.push('turningDiameter');
  if (!has('turningLength')) missing.push('turningLength');
  return missing;
}

export interface ModelLine {
  /** The model's key ('' for machines with no model on record). */
  key: string;
  name: string;
  machines: CapacityMachine[];
  state: 'ready' | 'partly' | 'none';
  missing: SpecKey[];
}

/** Every model the machine list names (and every saved model), with its machines and how far its specs are. */
export function modelLines(reply: CapacityReply): ModelLine[] {
  const byKey = new Map<string, ModelLine>();
  for (const model of reply.models) {
    const missing = missingCore(model);
    byKey.set(model.key, {
      key: model.key,
      name: model.name,
      machines: [],
      state: missing.length === 0 ? 'ready' : 'partly',
      missing,
    });
  }
  for (const machine of reply.machines) {
    const key = machine.modelKey ?? modelKey(machine.model);
    const line = byKey.get(key) ?? {
      key,
      name: machine.model?.trim() ?? '',
      machines: [],
      state: 'none' as const,
      missing: [],
    };
    line.machines.push(machine);
    byKey.set(key, line);
  }
  const rank = { none: 0, partly: 1, ready: 2 } as const;
  return [...byKey.values()].sort(
    (a, b) =>
      Number(a.key === '') - Number(b.key === '') ||
      rank[a.state] - rank[b.state] ||
      b.machines.length - a.machines.length ||
      a.name.localeCompare(b.name),
  );
}

export interface FitLine {
  machine: CapacityMachine;
  model: MachineModel | null;
  fit: Fit;
}

const ORDER: Record<Fit['verdict'], number> = { fits: 0, check: 1, unknown: 2, no: 3 };

/** Every machine against a part, those that fit first; a machine whose model has no specs says so. */
export function fitLines(reply: CapacityReply, part: Part): FitLine[] {
  const models = new Map(reply.models.map((m) => [m.key, m]));
  return reply.machines
    .map((machine) => {
      const model = machine.modelKey ? (models.get(machine.modelKey) ?? null) : null;
      const fit: Fit = model
        ? fitOf(model, part)
        : { verdict: 'unknown', reasons: ['specsMissing'] };
      return { machine, model, fit };
    })
    .sort(
      (a, b) =>
        ORDER[a.fit.verdict] - ORDER[b.fit.verdict] ||
        a.machine.code.localeCompare(b.machine.code, undefined, { numeric: true }),
    );
}

/** A part from the form's text, or null until every size it needs is a positive number. */
export function partOf(shape: 'block' | 'round', fields: Record<string, string>): Part | null {
  const num = (key: string): number | null => {
    const value = Number(fields[key]);
    return fields[key] !== undefined && fields[key] !== '' && Number.isFinite(value) && value > 0
      ? value
      : null;
  };
  const weight = num('weight');
  if (shape === 'block') {
    const [length, width, height] = [num('length'), num('width'), num('height')];
    if (length === null || width === null || height === null || weight === null) return null;
    return { shape, length, width, height, weight };
  }
  const [diameter, length] = [num('diameter'), num('length')];
  if (diameter === null || length === null || weight === null) return null;
  return { shape, diameter, length, weight };
}

/** Where each part of the page starts, for the figures at the top to lead to. */
export const SECTION = {
  stopped: 'capacity-stopped',
  sizes: 'capacity-sizes',
  models: 'capacity-models',
} as const;

/**
 * "Stopped with no backup": a stop whose own specs are missing has backups not known, so the figure never reads a
 * green 0 while any stop is not known; with every stop unknown it reads a dash.
 */
export function aloneFigure(
  reply: CapacityReply,
  alone: number,
  t: T,
): Pick<FigureData, 'value' | 'sub' | 'status'> {
  const unknown = reply.stopped.filter((s) => s.backupIds === null).length;
  if (unknown === 0)
    return {
      value: String(alone),
      sub: t('capacity.kpi.alone.sub'),
      status: alone > 0 ? 'bad' : 'good',
    };
  const known = reply.stopped.length - unknown;
  return {
    value: known === 0 ? '–' : String(alone),
    sub: t('capacity.kpi.alone.unknown', { count: unknown }),
    status: alone > 0 ? 'bad' : 'neutral',
  };
}

/** The four figures at the top; each leads to the part of the page that holds its rows (ADR 0060). */
export function capacityTiles(reply: CapacityReply, t: T): FigureData[] {
  const s = summaryOf(reply);
  const share = lostShare(s.lostHours, s.availableHours);
  const go = (to: keyof typeof SECTION) => ({
    href: `#${SECTION[to]}`,
    label: t(`capacity.kpi.go.${to}`),
  });
  return [
    {
      id: 'capacity.specs',
      label: t('capacity.kpi.specs'),
      value: t('capacity.kpi.specs.value', { with: s.withSpecs, all: s.all }),
      sub: t('capacity.kpi.specs.sub'),
      link: go('models'),
    },
    {
      id: 'capacity.thin',
      label: t('capacity.kpi.thin'),
      value: String(s.thin),
      sub: t('capacity.kpi.thin.sub'),
      status: s.thin > 0 ? 'watch' : 'neutral',
      link: go('sizes'),
    },
    {
      id: 'capacity.alone',
      label: t('capacity.kpi.alone'),
      ...aloneFigure(reply, s.alone, t),
      link: go('stopped'),
    },
    {
      id: 'capacity.lost',
      label: t('capacity.kpi.lost'),
      value: share === null ? '–' : `${share}%`,
      sub: t('capacity.kpi.lost.sub', {
        hours: s.lostHours.toLocaleString('en-IN'),
        available: s.availableHours.toLocaleString('en-IN'),
      }),
      link: go('sizes'),
    },
  ];
}
