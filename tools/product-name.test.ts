import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_NAME } from '../packages/shared/src/product.js';

/**
 * The product's name lives in one place (packages/shared/src/product.ts) and the repository's code name never reaches
 * a customer. A rename then means one line there, and this test names the static file that must follow it
 * (the installed apps are named by what they do: Maintenance, Report).
 */
const root = new URL('..', import.meta.url).pathname;

function files(dir: string, keep: (path: string) => boolean): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory())
      return name === 'node_modules' || name === 'holdout' ? [] : files(path, keep);
    return keep(path) ? [path] : [];
  });
}

/** Code with its comments taken out: what can be shown is in strings, not in `//` or `/* *\/` text. */
const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** Frozen copy (packages/shared/test/catalogue.test.ts): it changes only with that test, on a plan branch. */
const FROZEN = /^\s*'login\.title': 'Uptimo',$/gm;
/** Copy an existing test pins word for word; it moves to {{product}} with that test's plan-branch change. */
const PINNED = /^\s*'v2cmp\.source': '[^']*Argus[^']*',$/gm;

/** Files another thread owns, still to move to PRODUCT_NAME (infra/COMPANIES.md lists them). */
const PENDING = new Set(['apps/server/src/modules/imports/setup/template-file.ts']);

describe('the product name', () => {
  it('is never typed in a catalogue string: they say {{product}}', () => {
    const typed = files('packages/shared/src/i18n', (p) => p.endsWith('.ts'))
      .filter((p) => !p.includes('.test.'))
      .filter((p) =>
        /Uptimo|Argus/.test(
          withoutComments(readFileSync(join(root, p), 'utf8'))
            .replace(FROZEN, '')
            .replace(PINNED, '')
            // Keys are code, never shown: only the text people read must say {{product}}.
            .replace(/'[\w.]+'\s*:/g, ''),
        ),
      );
    expect(typed).toEqual([]);
  });

  it('never shows the code name Argus from server or app code', () => {
    const shown = ['apps/server/src', 'apps/web/src']
      .flatMap((dir) =>
        files(dir, (p) => /\.(ts|tsx)$/.test(p) && !/\.test\.|fixture|\.spec\./.test(p)),
      )
      .map((p) => relative(root, join(root, p)))
      .filter((p) => !PENDING.has(p))
      .filter((p) => /\bArgus\b/.test(withoutComments(readFileSync(join(root, p), 'utf8'))));
    expect(shown).toEqual([]);
  });

  it('is the page title the browser shows', () => {
    expect(readFileSync(join(root, 'apps/web/index.html'), 'utf8')).toContain(
      `<title>${PRODUCT_NAME}</title>`,
    );
  });
});
