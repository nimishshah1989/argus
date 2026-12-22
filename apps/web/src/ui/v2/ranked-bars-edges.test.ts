// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Nimish, 22 Dec: bars and figures sat flush on the card's edges, and every figure took a line of its own. */
const css = readFileSync(new URL('./ranked-bars.css', import.meta.url), 'utf8');
const web = fileURLToPath(new URL('../../', import.meta.url));

const tsxUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxUnder(path);
    return name.endsWith('.tsx') && !name.includes('.test.') ? [path] : [];
  });

describe('ranked bars keep off the edges and keep their figures beside the bar', () => {
  it('never puts a bar list straight into a card that has no padding', () => {
    const bare = /className="v2-card"[^>]*>\s*<(Bars|RankedBars)\b/;
    const offenders = tsxUnder(web)
      .filter((path) => bare.test(readFileSync(path, 'utf8')))
      .map((path) => path.slice(web.length));
    expect(offenders).toEqual([]);
  });

  it('draws a wide row on one line: label, bar, figures, the rows sharing their columns', () => {
    const list = css.slice(
      css.indexOf('.v2-ranked {'),
      css.indexOf('}', css.indexOf('.v2-ranked {')),
    );
    expect(list).toContain('grid-template-columns: fit-content(33%) minmax(0, 1fr) max-content;');
    expect(list).toContain('container-type: inline-size;');
    const row = css.slice(
      css.indexOf('.v2-ranked-row {'),
      css.indexOf('}', css.indexOf('.v2-ranked-row {')),
    );
    expect(row).toContain('grid-template-columns: subgrid;');
    const text = css.slice(
      css.indexOf('.v2-ranked-text {'),
      css.indexOf('}', css.indexOf('.v2-ranked-text {')),
    );
    expect(text).not.toContain('grid-column');
  });

  it('puts the figures under the bar only on a narrow card or a phone', () => {
    expect(css).toMatch(
      /@container \(max-width: 560px\) \{[^@]*\.v2-ranked-text \{\s*grid-column: 2;/,
    );
    expect(css).toMatch(/@media \(max-width: 560px\) \{[^@]*\.v2-ranked-text \{\s*grid-column: 1;/);
  });
});
