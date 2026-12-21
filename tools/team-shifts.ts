import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import {
  loadTeamShifts,
  readTeamShifts,
  teamShiftsLines,
} from '../apps/server/src/seed/team-shifts.js';
import { readWorkbook } from './answer-key/xlsx.js';

/**
 * `pnpm team:shifts <export.xlsx> --tenant <slug> [--apply] [--allow-remote] [--production-confirm]`
 *
 * Loads the usual shift of each Settings team member in Bhavin's export onto the plant's people, by name (infra/STAGING.md
 * part 4). Dry run without `--apply`. `DATABASE_URL` is the app login; writing needs `APP_ENV=staging` or
 * `--production-confirm`. The workbook holds real names: keep it outside the repository. The report prints counts only.
 */
const USAGE =
  'usage: team:shifts <export.xlsx> --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';
const FLAGS = new Set(['--apply', '--allow-remote', '--production-confirm']);

export interface Args {
  file: string;
  tenant: string;
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

export function parseArgs(argv: readonly string[]): Args {
  const at = argv.indexOf('--tenant');
  const tenant = at >= 0 ? argv[at + 1] : undefined;
  const rest = argv.filter((_, index) => index !== at && index !== at + 1);
  const unknown = rest.find((arg) => arg.startsWith('--') && !FLAGS.has(arg));
  if (unknown) throw new Error(`unknown flag ${unknown}\n${USAGE}`);
  const files = rest.filter((arg) => !arg.startsWith('--'));
  if (!tenant || tenant.startsWith('--') || files.length !== 1) throw new Error(USAGE);
  return {
    file: files[0]!,
    tenant,
    apply: rest.includes('--apply'),
    allowRemote: rest.includes('--allow-remote'),
    productionConfirm: rest.includes('--production-confirm'),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  if (args.apply && process.env.APP_ENV !== 'staging' && !args.productionConfirm)
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  if (statSync(args.file).size > 50_000_000) throw new Error('the workbook is over 50 MB');
  const rows = readTeamShifts(readWorkbook(args.file));
  if (!rows)
    throw new Error('the workbook has no Settings tab with a "Team Members ... Usual shift" table');
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await loadTeamShifts(pool, tenant.id, rows, { apply: args.apply });
    for (const line of teamShiftsLines(result)) console.log(line);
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
