import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createPool } from '../apps/server/src/kernel/index.js';
import { resolveTenant } from '../apps/server/src/modules/identity/index.js';
import type { Answers, HrRow } from '../apps/server/src/seed/people-hr.js';
import { loadPeople, resultLines } from '../apps/server/src/seed/people-hr-load.js';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { readWorkbook, type Sheets } from './answer-key/xlsx.js';

/**
 * `pnpm people:hr <onroll.xlsx> --tenant <slug> --operator <name> [--answers <answers.json>] [--switch-off-unlisted] [--cell-phones]
 *   [--former-staff] [--apply] [--allow-remote] [--production-confirm]`
 *
 * Loads the plant's on-roll list (ADR 0250): each maintenance employee gets the login `CEPL<id>`, the plant's code
 * names and duplicates fold into them. Without `--apply` it is a dry run: every write happens and is rolled back.
 * The roll holds real names: keep it and the answers file outside the repository. `DATABASE_URL` must be the owner
 * (moving history needs it); `--apply` needs `PEOPLE_DEFAULT_PASSWORD` and `APP_ENV=staging` or
 * `--production-confirm`. Take a database snapshot first.
 */
const USAGE =
  'usage: people:hr <onroll.xlsx> --tenant <slug> --operator <name> [--answers <file>] [--switch-off-unlisted] [--cell-phones] [--former-staff] [--apply] [--allow-remote] [--production-confirm]';
const FLAGS = [
  '--apply',
  '--allow-remote',
  '--production-confirm',
  '--switch-off-unlisted',
  '--cell-phones',
  '--former-staff',
];

export interface Args {
  file: string;
  tenant: string;
  operator: string;
  answers: string | null;
  flags: Set<string>;
}

export function parseArgs(argv: readonly string[]): Args {
  const valueOf = (flag: string): string | null => {
    const at = argv.indexOf(flag);
    const v = at >= 0 ? argv[at + 1] : undefined;
    if (at >= 0 && (!v || v.startsWith('--'))) throw new Error(USAGE);
    return v ?? null;
  };
  const tenant = valueOf('--tenant');
  const answers = valueOf('--answers');
  const operator = valueOf('--operator');
  const skip = new Set(
    ['--tenant', '--answers', '--operator'].flatMap((f) => {
      const at = argv.indexOf(f);
      return at >= 0 ? [at, at + 1] : [];
    }),
  );
  const rest = argv.filter((_, i) => !skip.has(i));
  const unknown = rest.find((a) => a.startsWith('--') && !FLAGS.includes(a));
  if (unknown) throw new Error(`unknown flag ${unknown}\n${USAGE}`);
  const files = rest.filter((a) => !a.startsWith('--'));
  if (!tenant || !operator || files.length !== 1) throw new Error(USAGE);
  return {
    file: files[0] as string,
    tenant,
    operator,
    answers,
    flags: new Set(rest.filter((a) => a.startsWith('--'))),
  };
}

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

/** The roll's rows: the sheet whose header row has "Emp ID" and "Name"; "Department" and "Designation" are read too. */
export function rollRows(sheets: Sheets): HrRow[] {
  for (const grid of Object.values(sheets)) {
    const at = grid.findIndex((row) => row.some((c) => /^emp\.?\s*id$/i.test(text(c))));
    if (at < 0) continue;
    const head = (grid[at] ?? []).map((c) => text(c).toLowerCase());
    const col = (re: RegExp): number => head.findIndex((h) => re.test(h));
    const [id, name, dept, desig] = [
      col(/^emp\.?\s*id$/),
      col(/^name$/),
      col(/^department$/),
      col(/^designation$/),
    ];
    if (name < 0 || dept < 0) throw new Error('the roll needs Name and Department columns');
    return grid
      .slice(at + 1)
      .map((row) => ({
        empId: text(row[id]).replace(/\.0$/, ''),
        name: text(row[name]),
        department: text(row[dept]),
        designation: desig >= 0 ? text(row[desig]) : '',
      }))
      .filter((r) => r.name !== '');
  }
  throw new Error('no sheet has an "Emp ID" column');
}

/** The answers file plus `name`: how the plant writes an employee's name where the roll has it another way. */
export type AnswersFile = Answers & { name: Record<string, string> };

const byId = <T>(raw: unknown, each: (value: unknown) => T): Record<string, T> =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' ? raw : {}).map(([id, v]) => [id, each(v)]),
  );

/** `{"accept": [ids], "reject": [ids], "link": {id: [names]}, "name": {id: "Name as written"}}`, every part optional. */
export function parseAnswers(text: string): AnswersFile {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return {
    accept: ids(raw.accept),
    reject: ids(raw.reject),
    link: byId(raw.link, ids),
    name: byId(raw.name, String),
  };
}

/** The roll with the plant's own spelling of a name put in place of the roll's. */
export function renamedRows(roll: readonly HrRow[], name: Record<string, string>): HrRow[] {
  return roll.map((row) => (name[row.empId] ? { ...row, name: name[row.empId]! } : row));
}

function readAnswers(path: string | null): AnswersFile {
  return path ? parseAnswers(readFileSync(path, 'utf8')) : parseAnswers('{}');
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const apply = args.flags.has('--apply');
  if (apply && process.env.APP_ENV !== 'staging' && !args.flags.has('--production-confirm'))
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  if (statSync(args.file).size > 20_000_000) throw new Error('the roll is over 20 MB');
  assertLocalUrl(url, args.flags.has('--allow-remote'));
  const answers = readAnswers(args.answers);
  const roll = renamedRows(rollRows(readWorkbook(args.file)), answers.name);
  const pool = createPool(url);
  try {
    const tenant = await resolveTenant(pool, args.tenant);
    if (!tenant) throw new Error(`Unknown tenant: ${args.tenant}`);
    const result = await loadPeople(pool, tenant.id, roll, {
      apply,
      operator: args.operator,
      answers,
      defaultPassword: process.env.PEOPLE_DEFAULT_PASSWORD,
      switchOffUnlisted: args.flags.has('--switch-off-unlisted'),
      cellPhones: args.flags.has('--cell-phones'),
      formerStaff: args.flags.has('--former-staff'),
    });
    for (const line of resultLines(result)) console.log(line);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(`people:hr failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
