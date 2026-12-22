import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parsePmToolkit } from '../apps/server/src/seed/pm-toolkit.js';

/**
 * `pnpm pm:forms <pm_report_tool.html>`
 *
 * Writes the plant's PM forms (CE-MTN-F-10), one per machine type, to `apps/server/src/seed/pm-forms.json` for the
 * demo company and its trials (ADR 0275). Only the forms are written: point texts, sections and the readings taken.
 * The tool's machines, staff and serial numbers are never read.
 */
export const FORMS_FILE = new URL('../apps/server/src/seed/pm-forms.json', import.meta.url);

export function main(argv = process.argv.slice(2)): void {
  const [file] = argv;
  if (!file || argv.length !== 1) throw new Error('usage: pm:forms <pm_report_tool.html>');
  if (statSync(file).size > 5_000_000) throw new Error('the tool page is over 5 MB');
  const { types } = parsePmToolkit(readFileSync(file, 'utf8'));
  const forms = Object.fromEntries(types.map(({ code, title, items }) => [code, { title, items }]));
  writeFileSync(FORMS_FILE, `${JSON.stringify(forms, null, 1)}\n`);
  console.log(`pm:forms: ${types.length} forms written`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
