import type { MachineModel, Size, SpecKey } from '@uptimo/shared/machine-specs';

/**
 * A model's size and whether a part fits it (ADR 0280). Every rule reads only confirmed specs: a value that is missing
 * leaves the size unknown or the check open, and is never filled in.
 */

/** A spec's number; a text value or a missing one is null. */
export function specNumber(model: Pick<MachineModel, 'specs'>, key: SpecKey): number | null {
  const value = model.specs[key]?.value;
  return typeof value === 'number' ? value : null;
}

/** The size a model takes, or null while a spec it needs is missing. Turning reads the swing when no turning diameter is given. */
export function sizeOf(model: Pick<MachineModel, 'specs' | 'envelope'>): Size | null {
  const n = (key: SpecKey) => specNumber(model, key);
  if (model.envelope === 'table') {
    const [x, y, load] = [n('xTravel'), n('yTravel'), n('tableLoad')];
    if (x === null || y === null || load === null) return null;
    return { envelope: 'table', x, y, load, height: n('spindleToTable') };
  }
  const diameter = n('turningDiameter') ?? n('swingDiameter');
  const length = n('turningLength');
  if (diameter === null || length === null) return null;
  return { envelope: 'turning', diameter, length, weight: n('partWeight') };
}

/** `a` and `b` both known and `a` at least `b`; an unknown on either side does not count against it. */
const atLeast = (a: number | null, b: number | null): boolean => a === null || b === null || a >= b;

/**
 * Whether a machine of size `big` can take every part a machine of size `small` can: as large or larger on every
 * dimension both sizes know. Sizes of different envelopes never cover each other.
 */
export function covers(big: Size, small: Size): boolean {
  if (big.envelope === 'table' && small.envelope === 'table')
    return (
      big.x >= small.x &&
      big.y >= small.y &&
      big.load >= small.load &&
      atLeast(big.height, small.height)
    );
  if (big.envelope === 'turning' && small.envelope === 'turning')
    return (
      big.diameter >= small.diameter &&
      big.length >= small.length &&
      atLeast(big.weight, small.weight)
    );
  return false;
}

/** Two sizes alike in every dimension: one step of the fleet. */
export function sameSize(a: Size, b: Size): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** How big a size is, to list the largest first: the travel's area, or the turned cylinder's. */
export function sizeArea(size: Size): number {
  return size.envelope === 'table' ? size.x * size.y : size.diameter * size.length;
}

/** A part to place: a block (length, width, height) or a round part (diameter, length), and its weight, in mm and kg. */
export type Part =
  | { shape: 'block'; length: number; width: number; height: number; weight: number }
  | { shape: 'round'; diameter: number; length: number; weight: number };

/**
 * Why a part does not plainly fit. `overTravel`: it sits on the table but is longer than the axes travel, so only
 * part of it can be machined in one setting. `heightUnchecked`/`weightUnchecked`: the sheet gives no such limit.
 */
export type FitReason =
  | 'tooLong'
  | 'tooWide'
  | 'tooTall'
  | 'tooHeavy'
  | 'tooBig'
  | 'notRound'
  | 'overTravel'
  | 'heightUnchecked'
  | 'weightUnchecked'
  | 'specsMissing';

export type Fit = { verdict: 'fits' | 'check' | 'no' | 'unknown'; reasons: FitReason[] };

const verdictOf = (no: FitReason[], check: FitReason[]): Fit =>
  no.length > 0
    ? { verdict: 'no', reasons: no }
    : check.length > 0
      ? { verdict: 'check', reasons: check }
      : { verdict: 'fits', reasons: [] };

/** Whether a footprint is inside the travel, on the table but past the travel, or off the table. */
function reachOf(
  n: (key: SpecKey) => number | null,
  long: number,
  short: number,
): FitReason | null {
  const [x, y] = [n('xTravel') as number, n('yTravel') as number];
  if (long <= x && short <= y) return null;
  const [tl, tw] = [n('tableLength'), n('tableWidth')];
  if (tl !== null && tw !== null && long <= tl && short <= tw) return 'overTravel';
  return long > x ? 'tooLong' : 'tooWide';
}

function tableFit(model: Pick<MachineModel, 'specs'>, part: Part): Fit {
  const n = (key: SpecKey) => specNumber(model, key);
  const load = n('tableLoad');
  if (n('xTravel') === null || n('yTravel') === null || load === null)
    return { verdict: 'unknown', reasons: ['specsMissing'] };
  // A round part stands on the table on its end: its footprint is its diameter both ways.
  const [a, b, height] =
    part.shape === 'block'
      ? [part.length, part.width, part.height]
      : [part.diameter, part.diameter, part.length];
  const no: FitReason[] = [];
  const check: FitReason[] = [];
  if (part.weight > load) no.push('tooHeavy');
  const reach = reachOf(n, Math.max(a, b), Math.min(a, b));
  if (reach === 'overTravel') check.push(reach);
  else if (reach !== null) no.push(reach);
  const room = n('spindleToTable');
  if (room === null) check.push('heightUnchecked');
  else if (height > room) no.push('tooTall');
  return verdictOf(no, check);
}

function turningFit(model: Pick<MachineModel, 'specs'>, part: Part): Fit {
  if (part.shape !== 'round') return { verdict: 'no', reasons: ['notRound'] };
  const n = (key: SpecKey) => specNumber(model, key);
  const diameter = n('turningDiameter') ?? n('swingDiameter');
  const length = n('turningLength');
  if (diameter === null || length === null)
    return { verdict: 'unknown', reasons: ['specsMissing'] };
  const no: FitReason[] = [];
  const check: FitReason[] = [];
  if (part.diameter > diameter) no.push('tooBig');
  if (part.length > length) no.push('tooLong');
  const weight = n('partWeight');
  if (weight === null) check.push('weightUnchecked');
  else if (part.weight > weight) no.push('tooHeavy');
  return verdictOf(no, check);
}

/** Whether a part fits a model, and why not. */
export function fitOf(model: Pick<MachineModel, 'specs' | 'envelope'>, part: Part): Fit {
  return model.envelope === 'table' ? tableFit(model, part) : turningFit(model, part);
}
