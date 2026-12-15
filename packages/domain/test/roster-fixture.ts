import { readFileSync } from 'node:fs';
import type { Placement, RosterBoard } from '../src/roster/index.js';

/**
 * Bhavin's Manpower Planner v0.9.0 with its own dummy data, run offline on 14 Dec 2026: the board as his file loads
 * it, and the figures his screens show for it. People are renamed "Person 001".. in the order his lists sort them.
 */
interface Expected {
  counts: { slots: number; active: number; people: number; machines: number };
  metrics: Record<string, ExpectedMetrics>;
  plans: Record<string, { placements: string[]; surplus: string[] }>;
  checks: Record<string, number>;
  rotation: Record<'forward' | 'backwardWithStaff', Record<string, number>>;
  rotationForwardPlacements: string[];
  gaps: Record<string, number | string>[];
  unplaced: string[];
}
export interface ExpectedMetrics {
  need: number;
  planned: number;
  vacant: number;
  covered: number;
  percent: number;
  people: number;
  peopleLastShift: number;
  stretches: number;
  beyondAgreed: number;
  twoMachineShifts: number;
  otherGroup: number;
  available: number;
  hoursPerPerson: number;
  vacantPositions: number[];
  byCell: Record<string, { need: number; planned: number; vacant: number; people: number }>;
}

const raw = JSON.parse(
  readFileSync(new URL('./fixtures/roster-planner-v090.json', import.meta.url), 'utf8'),
) as Omit<RosterBoard, 'placements'> & { placements: string[]; expected: Expected };

/** `position|shift|person|hours` lines, as the fixture stores placements. */
export function placementsOf(lines: readonly string[]): Placement[] {
  return lines.map((line) => {
    const [positionId, shiftCode, personId, hours] = line.split('|') as [
      string,
      string,
      string,
      string,
    ];
    return { positionId, shiftCode, personId, hours: hours ? Number(hours) : null };
  });
}
export const linesOf = (placements: readonly Placement[]): string[] =>
  placements.map((p) => `${p.positionId}|${p.shiftCode}|${p.personId}|${p.hours ?? ''}`);

export const EXPECTED = raw.expected;
export const BOARD: RosterBoard = { ...raw, placements: placementsOf(raw.placements) };
