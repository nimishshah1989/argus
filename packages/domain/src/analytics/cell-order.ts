import { cellKey, NO_CELL } from './hours.js';
import type { MachineRow, MoveRow } from './types.js';

/** The categories in the order the plant lists its machines (blank categories left out). */
export function categoryOrder(machines: readonly MachineRow[]): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const machine of machines) {
    const category = machine.category?.trim();
    if (category && !seen.has(category)) {
      seen.add(category);
      categories.push(category);
    }
  }
  return categories;
}

/**
 * The cells the machines sit in and the cells their moves reach (moves of other machines are left out): numeric,
 * the platform's "No cell" bucket last. A1, A2 and A3 all order their cell rows this way.
 */
export function cellOrder(
  machines: readonly MachineRow[],
  moves: readonly MoveRow[],
  ids: ReadonlySet<string> = new Set(machines.map((machine) => machine.id)),
): string[] {
  const cells = new Set<string>();
  for (const machine of machines) cells.add(cellKey(machine.cell));
  for (const move of moves) {
    if (!ids.has(move.machineId)) continue;
    cells.add(cellKey(move.fromCell));
    cells.add(cellKey(move.toCell));
  }
  return [...cells].sort((left, right) =>
    left === NO_CELL
      ? 1
      : right === NO_CELL
        ? -1
        : Number(left) - Number(right) || left.localeCompare(right),
  );
}
