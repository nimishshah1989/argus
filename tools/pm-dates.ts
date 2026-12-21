import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readTable } from '../apps/server/src/seed/cutover-sheets.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { mapPmDates, type PastRule } from '../apps/server/src/seed/pm-dates.js';
import { loadPmDates, pmDatesLines } from '../apps/server/src/seed/pm-dates-load.js';
import { readWorkbook } from './answer-key/xlsx.js';

/**
 * `pnpm pm:dates <export.xlsx> --tenant <slug> --today <YYYY-MM-DD> [--past done|all] [--replace] [--apply] [--allow-remote]`
 *
 * Loads the "PM Plan" tab of Bhavin's export as dated PM visits (infra/STAGING.md part 4b). Dry run without `--apply`.
 * `--replace` (ADR 0249): from `--today` on, dates nobody has acted on are moved, added or removed to match the file,
 * and the dry run prints the diff per machine; without it the load is add-only.
 * `DATABASE_URL` is the app login; writing needs `APP_ENV=staging` or `--production-confirm`.
 */
const USAGE =
  'usage: pm:dates <export.xlsx> --tenant <slug> --today <YYYY-MM-DD> [--past done|all] [--replace] [--apply] [--allow-remote] [--production-confirm]';

export interface Args {
  file: string;
  tenant: string;
  today: string;
  past: PastRule;
  apply: boolean;
  replace: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

const VALUED = new Set(['--tenant', '--today', '--past']);
const FLAGS = new Set(['--apply', '--replace', '--allow-remote', '--production-confirm']);

/** The flags with a value, and the bare words (the file). */
function split(argv: readonly string[]): { values: Map<string, string>; files: string[] } {
  const values = new Map<string, string>();
  const files: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (VALUED.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value\n${USAGE}`);
      values.set(arg, value);
      i += 1;
    } else if (!arg.startsWith('--')) files.push(arg);
    else if (!FLAGS.has(arg)) throw new Error(`unknown flag ${arg}\n${USAGE}`);
  }
  return { values, files };
}

export function parseArgs(argv: readonly string[]): Args {
  const { values, files } = split(argv);
  const tenant = values.get('--tenant');
  const today = values.get('--today');
  const past = values.get('--past') ?? 'all';
  if (!tenant || !today || files.length !== 1) throw new Error(USAGE);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`--today must be YYYY-MM-DD\n${USAGE}`);
  if (past !== 'done' && past !== 'all') throw new Error(`--past is done or all\n${USAGE}`);
  return {
    file: files[0]!,
    tenant,
    today,
    past,
    apply: argv.includes('--apply'),
    replace: argv.includes('--replace'),
    allowRemote: argv.includes('--allow-remote'),
    productionConfirm: argv.includes('--production-confirm'),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  if (args.apply && process.env.APP_ENV !== 'staging' && !args.productionConfirm)
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  if (statSync(args.file).size > 50_000_000) throw new Error('the workbook is over 50 MB');
  const table = readTable(readWorkbook(args.file), 'pmPlan');
  if (!table)
    throw new Error('the workbook has no "PM Plan" tab with Machine ID, Plan date and Record ID');
  const mapped = mapPmDates(
    table.map((row) => ({
      machine: row['Machine ID'] ?? '',
      planDate: row['Plan date'] ?? '',
      source: row['Source'] ?? '',
      recordId: row['Record ID'] ?? '',
      doneDate: row['Done date'] ?? '',
      targetDate: row['Target date'] ?? '',
      machineShift: row['Machine shift'] ?? '',
      routine: row['Routine'] ?? '',
    })),
    { today: args.today, past: args.past },
  );
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await loadPmDates(pool, tenant.id, mapped, {
      apply: args.apply,
      replace: args.replace ? { today: args.today } : undefined,
    });
    for (const line of pmDatesLines(result, mapped)) console.log(line);
    if (result.unknownMachines.length > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
