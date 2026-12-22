/**
 * A cell's name without a leading "Cell", for the "Cell {{cell}}" wordings. Plants name cells "A", "6", "Cell A",
 * "Cell-6" or "cell1"; every page puts the word back once, so a row never reads "Cell Cell A". One rule for every
 * page (demo check 22 Dec). A name that is only the word itself is kept as it is.
 */
export function bareCell(cell: string): string {
  const name = cell.trim();
  return name.replace(/^cell(?![a-z])[\s\-_:.]*/i, '') || name;
}
