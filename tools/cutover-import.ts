import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resultLines, runCutover, succeeded } from '../apps/server/src/seed/cutover-load.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { readWorkbook } from './answer-key/xlsx.js';

/**
 * `pnpm cutover:import <export.xlsx> --tenant <slug> [--apply] [--allow-remote]`
 *
 * Loads Bhavin's Excel export into a plant that already exists (infra/STAGING.md, part 4). Without `--apply` it is a
 * dry run: it reads the database, prints the reconciliation report and writes nothing. The workbook holds real names:
 * keep it outside the repository. `DATABASE_URL` is the app login; a host other than this machine needs
 * `--allow-remote`, and writing needs `APP_ENV=staging` or `--production-confirm`, like `import:bhavin`.
 */
const USAGE =
  'usage: cutover:import <export.xlsx> --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';
const MAX_BYTES = 50_000_000;

export interface Args {
  file: string;
  tenant: string;
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

export function parseArgs(argv: readonly string[]): Args {
  const flags = new Set(['--apply', '--allow-remote', '--production-confirm']);
  const at = argv.indexOf('--tenant');
  const tenant = at >= 0 ? argv[at + 1] : undefined;
  const rest = argv.filter((arg, index) => index !== at && index !== at + 1);
  const files = rest.filter((arg) => !arg.startsWith('--'));
  const unknown = rest.find((arg) => arg.startsWith('--') && !flags.has(arg));
  if (unknown) throw new Error(`unknown flag ${unknown}\n${USAGE}`);
  if (!tenant || tenant.startsWith('--') || files.length !== 1) throw new Error(USAGE);
  return {
    file: files[0] as string,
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
  if (statSync(args.file).size > MAX_BYTES) throw new Error('the workbook is over 50 MB');
  const grids = readWorkbook(args.file);
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await runCutover(pool, tenant, grids, { apply: args.apply });
    for (const line of resultLines(result)) console.log(line);
    if (!succeeded(result)) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    // A refused connection is an AggregateError with an empty message: its code and inner errors carry the reason.
    const inner = error instanceof AggregateError ? error.errors.map(String) : [];
    const code = (error as { code?: unknown } | null)?.code;
    const parts = [error instanceof Error ? error.message : String(error), code, ...inner];
    console.error(`cutover import failed: ${[...new Set(parts.filter(Boolean))].join('; ')}`);
    process.exitCode = 1;
  });
}
