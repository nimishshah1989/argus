/**
 * A cell's name as a report prints it. Plants name cells "A", "6", "Cell A", "Cell-6" or "cell1"; the engine puts the
 * word "Cell" in front once, so a row never reads "Cell Cell A". Same rule as the web's bareCell (PR 1133).
 */
export function bareCell(cell: string): string {
  const name = cell.trim();
  return name.replace(/^cell(?![a-z])[\s\-_:.]*/i, '') || name;
}

/** `Cell A` for a cell named "A" or "Cell A". */
export const cellTitle = (cell: string): string => `Cell ${bareCell(cell)}`;
