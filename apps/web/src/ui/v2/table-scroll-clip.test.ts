// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./table.css', import.meta.url), 'utf8');

/** The first `.v2-table-scroll { … }` block: the rule every screen size gets, not the phone override. */
function baseRule(): string {
  const match = /^\.v2-table-scroll \{([^}]*)\}/m.exec(css);
  return match?.[1] ?? '';
}

describe('a table that scrolls inside its card', () => {
  it('is the containing block of its screen-reader spans on every screen, so rows below the fold never stretch the page', () => {
    expect(baseRule()).toMatch(/overflow: auto;/);
    expect(baseRule()).toMatch(/position: relative;/);
  });
});
