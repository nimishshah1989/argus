import type { PageTable } from '../../analytics/page-content.js';

/**
 * The engine prints the scorecard and the health checkup the way the old workbook did: a part's name and its weight,
 * a score and its detail, a parameter and its note, each run together in one string ("Breakdown frequencyweight 30%",
 * "0.0341 breakdowns against 53.0 expected", "BD hoursNO DT entries count as 0 hours"). The answer key pins those
 * strings, so the page puts the space back here and the engine stays as it is.
 */
/** The page's own word lookup, as the adapter holds it. */
type Say = (key: string, values?: Record<string, unknown>) => string;

const SCORECARD = 'Health scorecard';
const CHECKUP = 'Health checkup';

/** "Breakdown frequencyweight 30%" as "Breakdown frequency · weight 30%". */
const partName = (cell: string): string => cell.replace(/(\S)weight (\d+%)$/, '$1 · weight $2');

/** "0.0341 breakdowns against 53.0 expected" as "0.0/10 · 341 breakdowns against 53.0 expected" (scores print one decimal). */
const scoreCell = (cell: string, t: Say): string => {
  const split = /^(\d+\.\d)(\S.*)$/.exec(cell);
  return split ? t('v2cmp.scoreCell', { score: split[1], detail: split[2] }) : cell;
};

/** "BD hoursNO DT entries count as 0 hours" as "BD hours · NO DT entries count as 0 hours": the note starts where a capital or a figure follows a small letter or a bracket. */
const parameter = (cell: string): string => {
  const split = /^(.*?[a-z)])([A-Z0-9].*)$/.exec(cell);
  return split ? `${split[1]} · ${split[2]}` : cell;
};

export function spacedPairTables(tables: readonly PageTable[], t: Say): PageTable[] {
  return tables.map((table) => {
    if (table.title.startsWith(SCORECARD))
      return {
        ...table,
        rows: table.rows.map(([part = '', ...scores]) => [
          partName(part),
          ...scores.map((cell) => scoreCell(cell, t)),
        ]),
      };
    if (table.title === CHECKUP)
      return {
        ...table,
        rows: table.rows.map(([name = '', ...rest]) => [parameter(name), ...rest]),
      };
    return table;
  });
}
