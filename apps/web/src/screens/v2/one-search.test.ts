import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { figureEntries } from './nav.js';
import { DRILL_KINDS, DRILL_OF_TILE, drillPath } from './today-drill/read.js';

/**
 * One search (Nimish, 22 Dec): the header's box, on every page, opened by Ctrl K or Cmd K. A page draws no second box
 * that opens it, and the header's search finds what Today's old box promised: Today's figures as well as pages.
 */
const SCREENS = join(__dirname);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const t = (key: string) => (en as Record<string, string>)[key] ?? key;

describe('one search', () => {
  it('no screen draws its own box that opens the header search', () => {
    const using = files(SCREENS).filter((path) =>
      readFileSync(path, 'utf8').includes('OpenSearchContext'),
    );
    expect(using).toEqual([]);
  });

  it("the header search lists each of Today's figures, opening its drill-down", () => {
    const rows = figureEntries((key) => t(key));
    expect(rows).toHaveLength(Object.keys(DRILL_OF_TILE).length);
    for (const row of rows) {
      expect(row.group).toBe('Figures');
      expect(DRILL_KINDS.map(drillPath)).toContain(row.to);
      expect(row.text).not.toMatch(/^analytics\./);
    }
  });
});
